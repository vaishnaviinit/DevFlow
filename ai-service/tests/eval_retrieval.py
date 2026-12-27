"""Measures how often search finds the right text.

Run it after changing chunk sizes, models or ranking:
    python -m tests.eval_retrieval
"""

import os
import tempfile

os.environ.setdefault("AI_MODEL_DIR", os.path.join("data", "models"))
os.environ.setdefault("AI_DATA_DIR", tempfile.mkdtemp())

from app.ingest import indexer  # noqa: E402
from app.ingest.chunker import Section  # noqa: E402
from app.ingest.sources import Source  # noqa: E402
from app.rag import vectors  # noqa: E402

DOCS = {
    "deploy": "We deploy the backend to Render and the website to Vercel.",
    "lunch": "The team lunch is on Friday at the noodle place.",
    "bug": "Login fails with error ERR_4471 when the refresh token has expired.",
    "budget": "Marketing gets 900 dollars for the launch campaign.",
    "leave": "Asha is on holiday from 3 to 10 January.",
    "db": "We picked PostgreSQL with Prisma over MongoDB because the data is relational.",
    "design": "The new colour palette uses forest green and warm paper tones.",
    "upload": "Users can share files up to 10 MB in the chat.",
    "meeting": "Standup moved to 11 am on weekdays.",
    "security": "Passwords are hashed with bcrypt before they are stored.",
    "mobile": "The mobile app is postponed until after the first release.",
    "review": "Every pull request needs one approval before merging.",
}

QUESTIONS = {
    "where is our server hosted?": "deploy",
    "when do we eat together": "lunch",
    "ERR_4471": "bug",
    "why can't people sign in": "bug",
    "how much money for advertising": "budget",
    "who is away next month": "leave",
    "why not mongo": "db",
    "what does the app look like": "design",
    "maximum attachment size": "upload",
    "what time is the daily sync": "meeting",
    "how do we protect credentials": "security",
    "are we building a phone version": "mobile",
    "rules before code is merged": "review",
}


def main():
    indexer.load_sources = lambda _: [
        Source(name, "chat", name, "/", text, lambda text=text: [Section(text)])
        for name, text in DOCS.items()
    ]
    indexer.sync("eval")

    first = top3 = 0
    for question, expected in QUESTIONS.items():
        found = [r["source_id"] for r in vectors.search("eval", question)]
        first += found[:1] == [expected]
        top3 += expected in found[:3]
        if found[:1] != [expected]:
            print(f"not first: {question!r} expected {expected}, got {found[:3]}")
    print(f"right answer first: {first}/{len(QUESTIONS)}, in the top 3: {top3}/{len(QUESTIONS)}")


if __name__ == "__main__":
    main()
