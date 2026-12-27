"""Token counting.

Two different tokenizers are needed:
- the embedding model (BGE) decides how big a chunk may be,
- the language model (gpt-oss) decides how much fits in one question.
"""

from functools import lru_cache

import tiktoken
from tokenizers import Tokenizer

from . import config


@lru_cache(maxsize=1)
def embed_tokenizer() -> Tokenizer:
    tokenizer = Tokenizer.from_pretrained(config.EMBED_MODEL)
    # we want real lengths, never a silently shortened text
    tokenizer.no_truncation()
    tokenizer.no_padding()
    return tokenizer


@lru_cache(maxsize=1)
def _llm_encoding():
    # gpt-oss uses the o200k vocabulary
    return tiktoken.get_encoding("o200k_base")


def embed_count(text: str) -> int:
    return len(embed_tokenizer().encode(text, add_special_tokens=False).ids)


def llm_count(text: str) -> int:
    return len(_llm_encoding().encode(text, disallowed_special=()))


def llm_cut(text: str, limit: int) -> str:
    ids = _llm_encoding().encode(text, disallowed_special=())
    if len(ids) <= limit:
        return text
    return _llm_encoding().decode(ids[: max(limit, 0)])


def embed_windows(text: str, limit: int) -> list[str]:
    """Cuts a very long piece into parts of at most `limit` tokens.

    We cut the original string at token positions. Decoding the token ids
    instead would lose capital letters and spacing with this model.
    """
    offsets = embed_tokenizer().encode(text, add_special_tokens=False).offsets
    parts = []
    for start in range(0, len(offsets), limit):
        window = offsets[start : start + limit]
        parts.append(text[window[0][0] : window[-1][1]])
    return parts


def embed_cut(text: str, limit: int) -> str:
    if embed_count(text) <= limit:
        return text
    return embed_windows(text, limit)[0]
