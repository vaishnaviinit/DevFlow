"""Gets the text out of shared documents."""

import csv
import io
from pathlib import Path

from docx import Document
from docx.table import Table
from openpyxl import load_workbook
from pptx import Presentation
from pypdf import PdfReader

from .. import config
from .chunker import Section


class Unreadable(Exception):
    """The file has no text we can read. The message says why."""


def _table_rows(rows) -> str:
    """Writes every row as "column: value" so a row makes sense on its own."""
    header: list[str] = []
    lines = []
    size = 0
    for row in rows:
        cells = ["" if c is None else str(c).strip() for c in row]
        if not any(cells):
            continue
        if not header:
            header = cells
            continue
        pairs = [
            f"{header[i] if i < len(header) and header[i] else f'column {i + 1}'}: {cell}"
            for i, cell in enumerate(cells)
            if cell
        ]
        lines.append("; ".join(pairs))
        size += len(lines[-1])
        if size > config.MAX_DOCUMENT_CHARS:
            break
    # a table with only one row is still worth keeping
    return "\n".join(lines) if lines else "; ".join(header)


def _decode(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def _pdf(path: Path) -> list[Section]:
    reader = PdfReader(path)
    if reader.is_encrypted and not reader.decrypt(""):
        raise Unreadable("the PDF is password protected")
    sections = []
    size = 0
    for number, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        sections.append(Section(text, f"page {number}"))
        size += len(text)
        if size > config.MAX_DOCUMENT_CHARS:
            break
    return sections


def _markdown(text: str) -> list[Section]:
    """One section per heading, remembering the headings above it."""
    sections: list[Section] = []
    path: list[tuple[int, str]] = []
    lines: list[str] = []
    in_code = False

    def flush():
        location = " > ".join(title for _, title in path)
        sections.append(Section("\n".join(lines), location))
        lines.clear()

    for line in text.splitlines():
        if line.lstrip().startswith("```"):
            in_code = not in_code
        level = len(line) - len(line.lstrip("#"))
        if not in_code and 0 < level <= 6 and line[level : level + 1] == " ":
            flush()
            while path and path[-1][0] >= level:
                path.pop()
            path.append((level, line[level:].strip()))
        else:
            lines.append(line)
    flush()
    return sections


def _docx(path: Path) -> list[Section]:
    text = []
    for block in Document(str(path)).iter_inner_content():
        if isinstance(block, Table):
            text.append(_table_rows([[c.text for c in row.cells] for row in block.rows]))
        elif block.style is not None and block.style.name.startswith("Heading"):
            level = block.style.name.split()[-1]
            text.append("#" * (int(level) if level.isdigit() else 1) + " " + block.text)
        else:
            text.append(block.text)
    # headings are now markdown, so we can reuse that splitter
    return _markdown("\n\n".join(text))


def _xlsx(path: Path) -> list[Section]:
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        return [
            Section(_table_rows(sheet.iter_rows(values_only=True)), f"sheet {sheet.title}")
            for sheet in book.worksheets
        ]
    finally:
        book.close()


def _pptx(path: Path) -> list[Section]:
    sections = []
    for number, slide in enumerate(Presentation(str(path)).slides, start=1):
        text = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                text.append(shape.text_frame.text)
            elif shape.has_table:
                text.append(_table_rows([[c.text for c in r.cells] for r in shape.table.rows]))
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            text.append(slide.notes_slide.notes_text_frame.text)
        sections.append(Section("\n".join(text), f"slide {number}"))
    return sections


def extract(path: Path, file_name: str) -> list[Section]:
    kind = Path(file_name).suffix.lower()
    if not path.is_file():
        raise Unreadable("the file is missing on disk")
    try:
        if kind == ".pdf":
            sections = _pdf(path)
        elif kind == ".docx":
            sections = _docx(path)
        elif kind == ".xlsx":
            sections = _xlsx(path)
        elif kind == ".pptx":
            sections = _pptx(path)
        elif kind == ".md":
            sections = _markdown(_decode(path.read_bytes()))
        elif kind == ".txt":
            sections = [Section(_decode(path.read_bytes()))]
        elif kind == ".csv":
            rows = csv.reader(io.StringIO(_decode(path.read_bytes())))
            sections = [Section(_table_rows(rows))]
        else:
            raise Unreadable(f"{kind or 'this'} files are not supported")
    except Unreadable:
        raise
    except Exception as error:  # a broken file must not stop the others
        raise Unreadable(f"the file could not be read ({type(error).__name__})") from error

    # keep a very large document from filling the whole index
    kept, size = [], 0
    for section in sections:
        text = section.text.replace("\x00", "").strip()
        if not text:
            continue
        text = text[: config.MAX_DOCUMENT_CHARS - size]
        kept.append(Section(text, section.location))
        size += len(text)
        if size >= config.MAX_DOCUMENT_CHARS:
            break
    if not kept:
        raise Unreadable("no text found (a scanned document needs OCR, which is not supported)")
    return kept
