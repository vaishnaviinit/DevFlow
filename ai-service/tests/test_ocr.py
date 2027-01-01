"""Scanned files. The OCR models and the search models are real."""

import io
import threading
import time

import jwt
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter

from app import config, db, main, store
from app.ingest import indexer, ocr, sources
from app.ingest.extract import NeedsOCR, Unreadable, extract
from app.rag import documents, llm, snapshot, vectors


def picture(text: str, kind="PNG", mode="RGB") -> bytes:
    image = Image.new(mode, (900, 200), "white" if mode == "RGB" else (0, 0, 0, 0))
    font = ImageFont.load_default(size=40)
    ImageDraw.Draw(image).text((30, 70), text, fill="black", font=font)
    out = io.BytesIO()
    image.save(out, kind)
    return out.getvalue()


def scan(*texts: str) -> bytes:
    """A PDF whose pages are only pictures, like from a scanner."""
    pages = [Image.open(io.BytesIO(picture(t))) for t in texts]
    out = io.BytesIO()
    pages[0].save(out, "PDF", save_all=True, append_images=pages[1:])
    return out.getvalue()


@pytest.mark.parametrize("name, kind, mode", [
    ("a.png", "PNG", "RGB"), ("a.jpg", "JPEG", "RGB"), ("a.png", "PNG", "RGBA"),
])
def test_reads_a_picture(name, kind, mode):
    data = picture("The deploy is on Friday", kind, mode)
    with pytest.raises(NeedsOCR):
        extract(data, name)
    assert "Friday" in extract(data, name, ocr=True)[0].text


def test_reads_a_scanned_pdf_page_by_page(monkeypatch):
    data = scan("Budget is 4000 rupees", "Ravi owns the checklist")
    assert not (PdfReader(io.BytesIO(data)).pages[0].extract_text() or "").strip()
    with pytest.raises(NeedsOCR) as needed:
        extract(data, "scan.pdf")
    assert needed.value.sections == []
    found = extract(data, "scan.pdf", ocr=True)
    assert [s.location for s in found] == ["page 1", "page 2"]
    assert "4000" in found[0].text and "Ravi" in found[1].text

    monkeypatch.setattr(config, "OCR_MAX_PAGES", 1)
    assert [s.location for s in extract(data, "scan.pdf", ocr=True)] == ["page 1"]


def test_blank_broken_and_huge_pictures(monkeypatch):
    with pytest.raises(Unreadable, match="no text"):
        extract(picture(""), "blank.png", ocr=True)
    with pytest.raises(Unreadable, match="could not be read"):
        extract(b"not a picture", "x.png", ocr=True)
    monkeypatch.setattr(ocr, "MAX_PIXELS", 1000)
    with pytest.raises(Unreadable, match="too large"):
        extract(picture("hi"), "big.png", ocr=True)


def file_source(data: bytes, gate: threading.Event | None = None, reads=None):
    def load(ocr=False):
        if ocr and gate:
            gate.wait(30)
        if ocr and reads is not None:
            reads.append(1)
        return extract(data, "shot.png", ocr)

    return sources.Source("file:s", "image", "shot.png", "/x", "1", load)


def test_indexing_reads_in_the_background(monkeypatch):
    gate, reads = threading.Event(), []
    source = file_source(picture("The wifi password is mango"), gate, reads)
    monkeypatch.setattr(indexer, "load_sources", lambda _: [source])

    indexer.sync("o1")  # returns at once, the reading goes on behind
    assert indexer.pending("o1") == {"file:s": "shot.png"}
    indexer.sync("o1")  # asking again does not queue it twice
    indexer.wait("o1", 0.1)
    assert indexer.pending("o1")

    gate.set()
    indexer.wait("o1", 60)
    assert not indexer.pending("o1")
    assert "mango" in vectors.search("o1", "wifi password")[0]["text"]
    indexer.sync("o1")
    assert reads == [1] and store.indexed("o1")["file:s"]["problem"] is None


def test_the_answer_says_what_is_still_being_read(monkeypatch):
    gate = threading.Event()
    source = file_source(picture("later"), gate)
    who = dict(workspace="W", role="OWNER", name="Asha", username="asha")
    monkeypatch.setattr(indexer, "load_sources", lambda _: [source])
    monkeypatch.setattr(db, "membership", lambda w, u: who)
    monkeypatch.setattr(snapshot, "build_snapshot", lambda *_: "Today: Monday")
    monkeypatch.setattr(documents, "shared_documents", lambda _: [])
    monkeypatch.setattr(llm, "stream", lambda *_: iter(["I do not know."]))
    monkeypatch.setattr(config, "GROQ_API_KEY", "fake")
    monkeypatch.setattr(config, "OCR_WAIT_SECONDS", 0.1)
    claims = {"sub": "u1", "exp": int(time.time()) + 60}
    headers = {"Authorization": f"Bearer {jwt.encode(claims, config.JWT_SECRET, 'HS256')}"}
    client = TestClient(main.app)
    try:
        reply = client.post("/workspaces/o3/chat", json={"question": "what is it?"}, headers=headers)
        assert "Still reading shot.png" in reply.text
    finally:
        gate.set()
        indexer.wait("o3", 60)


def test_a_file_deleted_while_being_read_stays_gone(monkeypatch):
    gate = threading.Event()
    found = [file_source(picture("secret plan"), gate)]
    monkeypatch.setattr(indexer, "load_sources", lambda _: list(found))
    indexer.sync("o2")
    done = indexer._reading[("o2", "file:s")][1]
    found.clear()
    indexer.sync("o2")  # the file was deleted in the app
    gate.set()
    assert done.wait(60)
    assert vectors.search("o2", "secret plan") == [] and store.indexed("o2") == {}
