"""Questions about a whole document, like "summarise the pdf".

Search cannot answer these: the words "summarise the pdf" are not in the pdf.
Instead we give the model excerpts from the start to the end of the file.
"""

import re

from .. import db
from ..tokens import llm_cut
from . import vectors

EXCERPTS = 10
EXCERPT_TOKENS = 220

_WANTS_OVERVIEW = re.compile(
    r"summar|overview|describe|outline|gist|tl;?dr|main (points|topics)|\babout\b|contain|cover"
)
_DOCUMENT_WORD = re.compile(r"\b(pdf|document|doc|file|slides|presentation|spreadsheet|report)\b")
# words that do not name a topic inside the document
_FILLER = set(
    """a an the this that these those it its is are was of in on for from to me my our we i you
    your and or with can could please give tell get show want need have has had what whats does do
    all whole entire short brief quick detail detailed summary summarise summarize summarising
    summarizing overview describe description outline gist tldr main points topics about contain
    contains content contents cover covers latest last recent newest new shared uploaded sent chat
    share pdf document doc file slides presentation spreadsheet report s""".split()
)


def shared_documents(workspace_id: str) -> list[dict]:
    """Documents every member can see, newest first."""
    return db.query(
        """
        SELECT a.id, a."fileName" AS name, a."createdAt" AS at
        FROM "Attachment" a
        LEFT JOIN "Message" m ON m.id = a."messageId"
        LEFT JOIN "Channel" c ON c.id = m."channelId"
        LEFT JOIN "Whiteboard" w ON w.id = a."boardId"
        WHERE a."workspaceId" = %s AND a.kind = 'DOCUMENT'
          AND ((a."messageId" IS NOT NULL AND m."deletedAt" IS NULL AND c."isPrivate" IS NOT TRUE)
               OR (a."boardId" IS NOT NULL AND w."deletedAt" IS NULL))
        ORDER BY a."createdAt" DESC
        """,
        workspace_id,
    )


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def wanted_document(question: str, documents: list[dict]) -> dict | None:
    """The document to summarise, or None if this is a normal question."""
    text = question.lower()
    if not documents or not _WANTS_OVERVIEW.search(text):
        return None

    named = None
    name_words: set[str] = set()
    for document in documents:  # newest first
        words = [w for w in _words(document["name"].rsplit(".", 1)[0]) if not w.isdigit()]
        if words and all(w in _words(text) for w in words):
            named, name_words = document, set(words)
            break
    if not named and not _DOCUMENT_WORD.search(text):
        return None

    # "describe the decoders in the pdf" asks about a topic, so search is better
    topic = [w for w in _words(text) if w not in _FILLER and w not in name_words and not w.isdigit()]
    if topic:
        return None
    return named or documents[0]


def spread(items: list, count: int) -> list:
    """The first two, then others at equal distances up to the very end."""
    if len(items) <= count:
        return items
    step = (len(items) - 3) / (count - 3)
    return items[:2] + [items[2 + round(i * step)] for i in range(count - 2)]


def excerpts(workspace_id: str, document: dict, reading: bool = False) -> tuple[list[dict], str]:
    """Returns the pieces for the model and a note that explains them."""
    chunks = vectors.document_chunks(workspace_id, f"file:{document['id']}")
    if not chunks:
        why = (
            "is still being read. Say this and ask the user to try again in a few minutes"
            if reading
            else "has no readable text. Say this"
        )
        return [], f'The document "{document["name"]}" {why}.'
    chosen = [
        {**c, "text": llm_cut(c["text"], EXCERPT_TOKENS)} for c in spread(chunks, EXCERPTS)
    ]
    note = (
        f'The SOURCES are {len(chosen)} excerpts taken from start to end of "{document["name"]}" '
        f"({len(chunks)} parts in total). Summarise what the whole document is about and its main "
        "topics. Say that the summary is based on excerpts."
    )
    if reading:
        note += " The file is still being read, so say that parts of it are missing."
    return chosen, note
