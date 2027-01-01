"""Reads the text in pictures and scanned PDF pages (OCR).

It runs on this machine with RapidOCR. A full page can take half a minute, so
only the background worker in indexer.py calls it.
"""

import io
from functools import lru_cache

import numpy as np
import pypdfium2
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

from .. import config

MAX_SIDE = 2000  # larger pictures are shrunk, which is faster and reads the same
MAX_PIXELS = 40_000_000  # a tiny file can unpack into a huge picture
PDF_SCALE = 150 / 72  # render pages at 150 dots per inch
SURE_ENOUGH = 0.5  # lines the reader is less sure of are usually noise


class TooLarge(Exception):
    pass


@lru_cache(maxsize=1)
def _reader() -> RapidOCR:
    # few threads, so the rest of the app stays quick while this runs
    return RapidOCR(intra_op_num_threads=config.OCR_THREADS)


def _read(picture: Image.Image) -> str:
    picture.thumbnail((MAX_SIDE, MAX_SIDE))
    # see-through parts become white, not black
    if picture.mode in ("RGBA", "LA", "P"):
        picture = picture.convert("RGBA")
        picture = Image.alpha_composite(Image.new("RGBA", picture.size, "white"), picture)
    # use_cls checks for upside down text, rare here and not free
    found, _ = _reader()(np.array(picture.convert("RGB")), use_cls=False)
    return "\n".join(text for _, text, score in found or [] if float(score) >= SURE_ENOUGH)


def read_image(data: bytes) -> str:
    with Image.open(io.BytesIO(data)) as picture:
        if picture.width * picture.height > MAX_PIXELS:
            raise TooLarge
        picture.load()  # for an animation this is the first frame
        return _read(picture.copy())


def read_pdf_pages(data: bytes, numbers: list[int]) -> dict[int, str]:
    """The text of the given pages. Page numbers start at 1."""
    document = pypdfium2.PdfDocument(data, password="")
    try:
        texts = {}
        for number in numbers:
            page = document[number - 1]
            longest = max(page.get_size())
            scale = min(PDF_SCALE, MAX_SIDE / longest)
            texts[number] = _read(page.render(scale=scale).to_pil())
        return texts
    finally:
        document.close()
