"""Talking to Groq."""

from functools import lru_cache
from typing import Iterator

from groq import Groq

from .. import config
from ..tokens import llm_cut


CITATION_BRACKETS = str.maketrans("【】", "[]")


@lru_cache(maxsize=1)
def _client() -> Groq:
    return Groq(api_key=config.GROQ_API_KEY, timeout=60, max_retries=1)


def rewrite(question: str, history: list[dict]) -> str:
    """Turns "and when is it due?" into a question that works on its own."""
    if not history:
        return question
    talk = "\n".join(f"{m['role']}: {llm_cut(m['content'], 150)}" for m in history[-4:])
    try:
        reply = _client().chat.completions.create(
            model=config.GROQ_SMALL_MODEL,
            messages=[
                {
                    "role": "system",
                    "content": "Rewrite the last question as one search query that makes sense "
                    "without the conversation. Replace words like it, that or they with the "
                    "real names. Reply with the query only. Do not answer it.",
                },
                {"role": "user", "content": f"Conversation:\n{talk}\n\nLast question: {question}"},
            ],
            temperature=0,
            reasoning_effort="low",
            include_reasoning=False,
            max_completion_tokens=400,
        )
        return (reply.choices[0].message.content or "").strip() or question
    except Exception:  # search with the original question instead
        return question


def stream(messages: list[dict]) -> Iterator[str]:
    reply = _client().chat.completions.create(
        model=config.GROQ_MODEL,
        messages=messages,
        temperature=0.2,
        reasoning_effort=config.REASONING_EFFORT,
        include_reasoning=False,
        max_completion_tokens=config.MAX_OUTPUT_TOKENS,
        stream=True,
    )
    finish = None
    for part in reply:
        if not part.choices:
            continue
        finish = part.choices[0].finish_reason or finish
        if part.choices[0].delta.content:
            # gpt-oss sometimes cites as 【1】, but the page looks for [1]
            yield part.choices[0].delta.content.translate(CITATION_BRACKETS)
    if finish == "length":
        yield "\n\n(The answer was cut off because it reached the length limit.)"
