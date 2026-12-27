"""Splits text into chunks that are good for search.

We keep natural pieces together as long as possible: paragraph first, then
line, then sentence, and only as a last resort a hard cut. Neighbouring chunks
share a few sentences so an idea on the border is not lost.
"""

import re
from dataclasses import dataclass

from .. import config
from ..tokens import embed_count, embed_windows


@dataclass
class Section:
    text: str
    location: str = ""  # like "page 3" or "Setup > Database"


@dataclass
class Chunk:
    text: str
    location: str


# from the biggest natural break to the smallest
_SPLITTERS = [r"\n\s*\n", r"\n", r"(?<=[.!?])\s+"]


def _units(text: str, level: int = 0) -> list[tuple[str, str]]:
    """Returns (piece, separator before it), each piece small enough."""
    text = text.strip()
    if not text:
        return []
    if embed_count(text) <= config.CHUNK_TOKENS:
        return [(text, "\n")]
    if level == len(_SPLITTERS):
        return [(part, " ") for part in embed_windows(text, config.CHUNK_TOKENS)]

    units = []
    for part in re.split(_SPLITTERS[level], text):
        small = _units(part, level + 1)
        if small:
            separator = ["\n\n", "\n", " "][level]
            units.append((small[0][0], separator))
            units.extend(small[1:])
    return units


def _join(units: list[tuple[str, str]]) -> str:
    text = units[0][0]
    for piece, separator in units[1:]:
        text += separator + piece
    return text


def chunk_section(section: Section) -> list[Chunk]:
    chunks: list[Chunk] = []
    current: list[tuple[str, str]] = []
    size = 0

    for unit in _units(section.text):
        tokens = embed_count(unit[0])
        if current and size + tokens > config.CHUNK_TOKENS:
            chunks.append(Chunk(_join(current), section.location))
            # start the next chunk with the last few pieces of this one
            overlap: list[tuple[str, str]] = []
            overlap_size = 0
            for previous in reversed(current):
                previous_size = embed_count(previous[0])
                if overlap_size + previous_size > config.OVERLAP_TOKENS:
                    break
                if overlap_size + previous_size + tokens > config.CHUNK_TOKENS:
                    break
                overlap.insert(0, previous)
                overlap_size += previous_size
            current, size = overlap, overlap_size
        current.append(unit)
        size += tokens

    if current:
        chunks.append(Chunk(_join(current), section.location))
    return chunks


def chunk_sections(sections: list[Section]) -> list[Chunk]:
    return [chunk for section in sections for chunk in chunk_section(section)]
