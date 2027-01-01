"""Keeps the search index the same as the workspace.

It runs before every question. Only new or changed items are processed, and
deleted items are removed, so the assistant never answers from old data.

Files that need OCR are too slow for that, so a background thread reads them.
"""

import itertools
import logging
import queue
import threading
import time
from collections import defaultdict

from .. import store
from ..rag import vectors
from .chunker import chunk_sections
from .extract import NeedsOCR, Unreadable
from .sources import load_sources
from .storage import StorageUnavailable

# change this when chunking or the models change, to rebuild everything
INDEX_VERSION = "3"

_locks: dict[str, threading.Lock] = defaultdict(threading.Lock)
log = logging.getLogger("assistant")

READING = "still being read"
_jobs: queue.PriorityQueue = queue.PriorityQueue()
_order = itertools.count()
# files in the queue or being read: (workspace, source) -> (title, finished)
_reading: dict[tuple[str, str], tuple[str, threading.Event]] = {}
_worker: threading.Thread | None = None


def _add(workspace_id: str, source, sections) -> int:
    """Puts the pieces of one source in the search index."""
    chunks = chunk_sections(sections)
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
    return len(chunks)


def _read_in_background(workspace_id: str, source, version: str):
    global _worker
    _reading[(workspace_id, source.id)] = (source.title, threading.Event())
    # pictures go first: they are quick, long scans are not
    priority = 0 if source.kind == "image" else 1
    _jobs.put((priority, next(_order), workspace_id, source, version))
    if _worker is None or not _worker.is_alive():
        _worker = threading.Thread(target=_work, daemon=True, name="ocr")
        _worker.start()


def _finish(workspace_id: str, source, version: str):
    problem, sections = None, None
    try:
        sections = source.load(ocr=True)
    except Unreadable as error:
        sections, problem = [], str(error)
    except StorageUnavailable:
        problem, version = "file storage could not be reached", ""
    except Exception:
        log.exception("could not read %s", source.title)
        problem = "the file could not be read"

    with _locks[workspace_id]:
        entry = store.indexed(workspace_id).get(source.id)
        if not entry:
            return  # deleted while we were reading it
        count = entry["chunks"]  # keep what we had if reading failed
        if sections is not None:
            vectors.delete_source(workspace_id, source.id)
            count = _add(workspace_id, source, sections)
        store.save_indexed(workspace_id, source.id, version, source.title, count, problem)


def _work():
    while True:
        _, _, workspace_id, source, version = _jobs.get()
        try:
            _finish(workspace_id, source, version)
        except Exception:  # one bad file must not stop the worker
            log.exception("could not index %s", source.title)
        finally:
            _, done = _reading.pop((workspace_id, source.id))
            done.set()


def pending(workspace_id: str) -> dict[str, str]:
    """Files that are still being read: source id -> title."""
    return {s: title for (w, s), (title, _) in list(_reading.items()) if w == workspace_id}


def wait(workspace_id: str, seconds: float):
    """Gives quick files, like a screenshot, the chance to finish."""
    end = time.monotonic() + seconds
    for (w, _), (_, done) in list(_reading.items()):
        if w == workspace_id:
            done.wait(max(0, end - time.monotonic()))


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
            if (workspace_id, source.id) in _reading:
                continue

            vectors.delete_source(workspace_id, source.id)
            problem, slow = None, False
            try:
                sections = source.load()
            except NeedsOCR as needs:
                # use what we can now. The empty version never matches, so a
                # restart in the middle just reads the file again
                sections, problem, slow = needs.sections, READING, True
            except Unreadable as error:
                sections, problem = [], str(error)
            except StorageUnavailable:
                # an empty version never matches, so the next question retries
                sections, problem, version = [], "file storage could not be reached", ""

            count = _add(workspace_id, source, sections)
            # saved last: if something failed above, we try again next time
            saved_version = "" if slow else version
            store.save_indexed(workspace_id, source.id, saved_version, source.title, count, problem)
            if slow:
                _read_in_background(workspace_id, source, version)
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
