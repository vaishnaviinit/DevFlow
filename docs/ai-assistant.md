# AI Assistant

> How the workspace assistant works, how to run it, and what it cannot do.
> Related: [architecture.md](architecture.md) · [files.md](files.md) · [ai-service/README.md](../ai-service/README.md)

---

## What It Does

A member opens **AI assistant** on the dashboard and asks questions about the
workspace, such as "Which tasks are overdue?" or "What did we decide about
hosting?". The answer streams in and links to the items it came from. The
assistant only reads. It cannot create or change anything.

The technique is retrieval-augmented generation (RAG): the system first finds
the relevant text in the workspace, then asks a language model to answer using
that text.

## Parts

| Part | Choice | Where it runs |
|------|--------|---------------|
| API | Python, FastAPI (`ai-service/`) | Your server, port 8000 |
| Answer model | `openai/gpt-oss-120b` | Groq |
| Question rewriting | `openai/gpt-oss-20b` | Groq |
| Embeddings | `BAAI/bge-small-en-v1.5` (384 dimensions) | Your server |
| Keyword search | BM25 | Your server |
| Reranker | `ms-marco-MiniLM-L-6-v2` | Your server |
| Vector database | Qdrant, in a local folder | Your server |
| Conversations | SQLite | Your server |

The backend was not changed. The AI service reads the same PostgreSQL database
in read-only mode, reads uploaded files from the upload folder or the storage bucket ([files.md](files.md)), and accepts the
same login token.

## One Question, Step by Step

1. **Check access.** The token is verified and the user must be a member of the workspace.
2. **Update the index.** New and changed items are indexed, deleted items are removed.
3. **Rewrite.** A follow-up such as "and who owns it?" becomes a full question.
4. **Search.** Meaning search and keyword search each return candidates, which are merged and then reranked.
5. **Add live data.** Today's date, the user's name and role, task counts, and open tasks are read from the database.
6. **Answer.** The model receives the rules, recent conversation, live data, numbered sources, and the question.

## Whole-Document Questions

A question such as "summarise the latest document" cannot be answered by search,
because those words are not in the document. For these, the assistant takes ten
excerpts spread from the start to the end of the file and summarises them. The
result is a summary of samples, so details of a long document can be missed.
Ask about a specific topic to search inside it.

## What Is Indexed

| Source | Notes |
|--------|-------|
| Projects and tasks | Including status, priority, assignee, and due date |
| Chat | Grouped into conversations (a new one after one hour of silence) |
| Whiteboards | Text on the board |
| Members | Names, usernames, and roles |
| Documents | PDF, DOCX, XLSX, PPTX, TXT, MD, CSV shared in chat or on a board |

Files that were uploaded but never sent, and deleted messages, tasks, projects,
and boards, are not indexed.

## Chunking and Tokens

Search works on small pieces of text called chunks.

- A chunk holds at most 320 tokens, counted with the embedding model's own tokenizer (its limit is 512).
- Text is split at paragraphs first, then lines, then sentences. It is cut inside a sentence only when there is no other way.
- Neighbouring chunks share up to 60 tokens.
- Each chunk is embedded with its title and location (page, slide, sheet, or heading).
- Table rows are written as `column: value`, so a single row keeps its meaning.

The request to the answer model has a fixed budget (5000 input tokens and 1500
output tokens by default): about 1200 for live data, 900 for conversation
history, and the rest for sources. Token counts use the `o200k_base` encoding
and are close estimates, not the exact count Groq reports.

## Setup

Follow [ai-service/README.md](../ai-service/README.md), then start the backend
and the frontend as usual. The frontend calls `http://localhost:8000` unless
`NEXT_PUBLIC_AI_URL` says otherwise.

## Privacy and Security

- The question, recent conversation, task data, and the retrieved text are **sent to Groq** to produce the answer. Embeddings and search stay on your server.
- Each workspace has its own vector collection.
- A conversation can be read only by the person who started it.
- Text written by users could try to give the model instructions. The model is told to ignore them, which lowers the risk but cannot remove it. The assistant has no ability to change data, and answers are shown as plain text.
- The folder `ai-service/data/` contains copies of workspace text. Protect and back it up like the database. It is not committed to git.

## Limitations

- Search models are English. Other languages will work poorly.
- Scanned PDFs and images are not read (no OCR). Voice notes are not transcribed.
- `.zip`, `.doc`, `.xls`, and `.ppt` files are not read.
- The index is checked on every question. This suits small and medium workspaces; a large one needs background indexing.
- The vector database allows only one server process.
- Groq limits how many tokens you can use per minute. A free plan allows only a few questions per minute.

## Checking Quality

`python -m tests.eval_retrieval` asks a fixed set of questions against sample
text and reports how often the right text is found. At the time of writing, the
right text was first for 11 of 13 questions and in the top three for all 13.
This is a small set, so add real questions from your team to it.
