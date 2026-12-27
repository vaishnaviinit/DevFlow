"""Embeddings and the vector database (Qdrant, stored in a local folder).

Each workspace has its own collection, so a search can never return another
workspace's text. Every chunk is stored twice:
- "dense": an embedding, finds text with a similar meaning
- "keyword": BM25, finds exact words such as names and error codes
"""

import threading
import uuid
from functools import lru_cache

from fastembed import SparseTextEmbedding, TextEmbedding
from fastembed.rerank.cross_encoder import TextCrossEncoder
from qdrant_client import QdrantClient, models

from .. import config
from ..tokens import embed_cut

# BGE works better when a question starts with this
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "

# the local database must not be used by two threads at once
_lock = threading.RLock()


@lru_cache(maxsize=1)
def _client() -> QdrantClient:
    return QdrantClient(path=str(config.DATA_DIR / "qdrant"))


@lru_cache(maxsize=1)
def _dense() -> TextEmbedding:
    return TextEmbedding(config.EMBED_MODEL, cache_dir=str(config.MODEL_DIR))


@lru_cache(maxsize=1)
def _keyword() -> SparseTextEmbedding:
    return SparseTextEmbedding(config.KEYWORD_MODEL, cache_dir=str(config.MODEL_DIR))


@lru_cache(maxsize=1)
def _reranker() -> TextCrossEncoder:
    return TextCrossEncoder(config.RERANK_MODEL, cache_dir=str(config.MODEL_DIR))


def _collection(workspace_id: str) -> str:
    name = f"ws_{workspace_id}"
    if not _client().collection_exists(name):
        _client().create_collection(
            name,
            vectors_config={
                "dense": models.VectorParams(
                    size=config.EMBED_SIZE, distance=models.Distance.COSINE
                )
            },
            sparse_vectors_config={
                "keyword": models.SparseVectorParams(modifier=models.Modifier.IDF)
            },
        )
    return name


def _sparse(vector) -> models.SparseVector:
    return models.SparseVector(indices=vector.indices.tolist(), values=vector.values.tolist())


def delete_source(workspace_id: str, source_id: str):
    with _lock:
        _client().delete(
            _collection(workspace_id),
            points_selector=models.Filter(
                must=[
                    models.FieldCondition(
                        key="source_id", match=models.MatchValue(value=source_id)
                    )
                ]
            ),
        )


def add_chunks(workspace_id: str, payloads: list[dict]):
    # the title is embedded too, so a chunk knows what it belongs to
    texts = []
    for p in payloads:
        header = embed_cut(f"{p['title']} {p['location']}".strip(), config.HEADER_TOKENS)
        texts.append(f"{header}\n{p['text']}")

    dense = list(_dense().embed(texts, batch_size=32))
    keyword = list(_keyword().embed(texts, batch_size=32))
    points = [
        models.PointStruct(
            id=str(uuid.uuid4()),
            vector={"dense": d.tolist(), "keyword": _sparse(k)},
            payload=p,
        )
        for p, d, k in zip(payloads, dense, keyword)
    ]
    with _lock:
        _client().upsert(_collection(workspace_id), points=points)


def document_chunks(workspace_id: str, source_id: str) -> list[dict]:
    """All pieces of one source, in reading order."""
    only = models.Filter(
        must=[models.FieldCondition(key="source_id", match=models.MatchValue(value=source_id))]
    )
    with _lock:
        points, _ = _client().scroll(
            _collection(workspace_id), scroll_filter=only, limit=10_000, with_payload=True
        )
    return sorted((p.payload for p in points), key=lambda p: p["order"])


def search(workspace_id: str, question: str) -> list[dict]:
    """Hybrid search, then a second model reorders the results."""
    dense = next(iter(_dense().embed([QUERY_PREFIX + question]))).tolist()
    keyword = _sparse(next(iter(_keyword().query_embed(question))))
    limit = config.SEARCH_CANDIDATES

    with _lock:
        found = _client().query_points(
            _collection(workspace_id),
            prefetch=[
                models.Prefetch(query=dense, using="dense", limit=limit),
                models.Prefetch(query=keyword, using="keyword", limit=limit),
            ],
            # merges both lists by rank
            query=models.FusionQuery(fusion=models.Fusion.RRF),
            limit=limit,
            with_payload=True,
        ).points

    payloads = [point.payload for point in found]
    if not payloads:
        return []
    scores = _reranker().rerank(question, [f"{p['title']}\n{p['text']}" for p in payloads])
    scores = list(scores)
    by_score = sorted(range(len(payloads)), key=lambda i: scores[i], reverse=True)
    rerank_rank = {index: rank for rank, index in enumerate(by_score)}
    # Both rankings count. The reranker is sharp on close matches but gives
    # noise for loosely worded questions, so it must not decide alone.
    order = sorted(
        range(len(payloads)), key=lambda i: 1 / (10 + i) + 1 / (10 + rerank_rank[i]), reverse=True
    )

    results: list[dict] = []
    extra: list[dict] = []
    per_source: dict[str, int] = {}
    for index in order:
        payload = payloads[index]
        source = payload["source_id"]
        per_source[source] = per_source.get(source, 0) + 1
        (results if per_source[source] <= config.MAX_CHUNKS_PER_SOURCE else extra).append(payload)
    # Variety first. If there is room left, take more from the same source,
    # which matters when the answer is all inside one long document.
    return (results + extra)[: config.MAX_SOURCES]
