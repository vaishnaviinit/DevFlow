"""Keeps the search index the same as the workspace.

It runs before every question. Only new or changed items are processed, and
deleted items are removed, so the assistant never answers from old data.
"""

import threading
from collections import defaultdict

from .. import store
from ..rag import vectors
from .chunker import chunk_sections
from .extract import Unreadable
from .sources import load_sources
from .storage import StorageUnavailable

# change this when chunking or the models change, to rebuild everything
INDEX_VERSION = "2"

_locks: dict[str, threading.Lock] = defaultdict(threading.Lock)


def sync(workspace_id: str) -> dict:
    with _locks[workspace_id]:
        known = store.indexed(workspace_id)
        sources = load_sources(workspace_id)
        changed = 0

        for source in sources:
            version = f"{INDEX_VERSION}:{source.version}"
            old = known.pop(source.id, None)
            if old and old["version"] == version:
                continue

            vectors.delete_source(workspace_id, source.id)
            problem = None
            try:
                chunks = chunk_sections(source.load())
            except Unreadable as error:
                chunks, problem = [], str(error)
            except StorageUnavailable:
                # an empty version never matches, so the next question retries
                chunks, problem, version = [], "file storage could not be reached", ""

            if chunks:
                vectors.add_chunks(
                    workspace_id,
                    [
                        {
                            "source_id": source.id,
                            "kind": source.kind,
                            "title": source.title,
                            "link": source.link,
                            "location": c.location,
                            "text": c.text,
                            "order": order,  # position inside the source
                        }
                        for order, c in enumerate(chunks)
                    ],
                )
            # saved last: if something failed above, we try again next time
            store.save_indexed(workspace_id, source.id, version, source.title, len(chunks), problem)
            changed += 1

        # whatever is left was deleted in the app
        for source_id in known:
            vectors.delete_source(workspace_id, source_id)
            store.forget_indexed(workspace_id, source_id)

        state = store.indexed(workspace_id)
        return {
            "sources": len(state),
            "chunks": sum(s["chunks"] for s in state.values()),
            "updated": changed,
            "removed": len(known),
            "unreadable": [
                {"title": s["title"], "reason": s["problem"]} for s in state.values() if s["problem"]
            ],
        }
