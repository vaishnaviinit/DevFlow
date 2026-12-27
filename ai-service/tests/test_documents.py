import pytest
from docx import Document
from openpyxl import Workbook
from pptx import Presentation

from app import config
from app.ingest.chunker import Section, chunk_section
from app.ingest.extract import Unreadable, extract
from app.tokens import embed_count


def test_chunks_stay_small_and_lose_nothing():
    words = [f"Item{n}" for n in range(1500)]
    paragraphs = [" ".join(words[i : i + 50]) + "." for i in range(0, 1500, 50)]
    chunks = chunk_section(Section("\n\n".join(paragraphs), "page 1"))

    assert len(chunks) > 1
    assert all(embed_count(c.text) <= config.CHUNK_TOKENS for c in chunks)
    joined = " ".join(c.text for c in chunks)
    assert all(word in joined for word in words)  # capitals kept too


def test_one_huge_sentence_is_still_cut():
    chunks = chunk_section(Section("word " * 2000))
    assert all(embed_count(c.text) <= config.CHUNK_TOKENS for c in chunks)


def test_word_headings_and_tables(tmp_path):
    doc = Document()
    doc.add_heading("Deploy", level=1)
    doc.add_paragraph("We use Render.")
    table = doc.add_table(rows=2, cols=2)
    for row, values in zip(table.rows, [["Name", "Port"], ["api", "5000"]]):
        for cell, value in zip(row.cells, values):
            cell.text = value
    doc.save(tmp_path / "a.docx")

    sections = extract(tmp_path / "a.docx", "a.docx")
    assert sections[0].location == "Deploy"
    assert "We use Render." in sections[0].text
    assert "Name: api; Port: 5000" in sections[0].text


def test_sheets_slides_and_csv(tmp_path):
    book = Workbook()
    book.active.append(["Owner", "Budget"])
    book.active.append(["Asha", 900])
    book.save(tmp_path / "b.xlsx")
    assert "Owner: Asha; Budget: 900" in extract(tmp_path / "b.xlsx", "b.xlsx")[0].text

    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[0])
    slide.shapes.title.text = "Launch plan"
    deck.save(tmp_path / "c.pptx")
    assert extract(tmp_path / "c.pptx", "c.pptx")[0].location == "slide 1"

    (tmp_path / "key").write_text("city,code\nPune,411", encoding="utf-8")
    assert "city: Pune; code: 411" in extract(tmp_path / "key", "d.csv")[0].text


@pytest.mark.parametrize("name", ["x.zip", "x.doc", "x.pdf"])
def test_unreadable_files_say_why(tmp_path, name):
    (tmp_path / name).write_bytes(b"not really a document")
    with pytest.raises(Unreadable):
        extract(tmp_path / name, name)
