# AI Assistant

> How the workspace assistant works, how to run it, and what it cannot do.
> Related: [architecture.md](architecture.md) · [files.md](files.md) · [ai-service/README.md](../ai-service/README.md)

---

## What It Does

A member opens **AI assistant** on the dashboard and asks questions about the
workspace, such as "Which tasks are overdue?" or "What did we decide about
hosting?". The answer streams in and links to the items it came from. A member
can also ask it to add or change tasks. It only suggests the change; nothing is
saved until the member confirms it.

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

The AI service reads the same PostgreSQL database
in read-only mode, reads uploaded files from the upload folder or the storage bucket ([files.md](files.md)), and accepts the
same login token.

## One Question, Step by Step

1. **Check access.** The token is verified and the user must be a member of the workspace.
2. **Update the index.** New and changed items are indexed, deleted items are removed.
3. **Rewrite.** A follow-up such as "and who owns it?" becomes a full question.
4. **Search.** Meaning search and keyword search each return candidates, which are merged and then reranked.
5. **Add live data.** Today's date, the user's name and role, task counts, and open tasks are read from the database.
6. **Answer.** The model receives the rules, recent conversation, live data, numbered sources, and the question.

## Task Actions

Examples: "Create a task in Website to add dark mode, assign it to me, due
Friday", "Mark the login bug as done", "Add three tasks to the mobile app".

1. The model calls `create_tasks` or `update_tasks` with names in plain words.
2. The AI service matches the project, task, and member names to real records and checks every value. It does not write anything.
3. The page shows one card for each change, with the old and new values, and **Confirm** and **Dismiss** buttons.
4. **Confirm** sends the change to the normal task API with the member's own login, so permissions, notifications, activity, and GitHub write-back work as they do on the board.

| Situation | Result |
|-----------|--------|
| No task, or more than one task, matches the name | A question is shown instead of a card |
| Two members share the first name that was typed | It asks which one |
| The project is not named and there are several | It asks which project |
| A change to a suggestion that is not yet confirmed | A new card replaces the old one |

It can set the title, description, status, priority, assignee, and due date, up
to ten changes at a time. It cannot delete tasks or change anything other than
tasks. Always read a card before confirming it, because the model can
misunderstand a request.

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
| Images and scans | PNG, JPG, GIF, WEBP, and scanned PDF pages, read with OCR |

Files that were uploaded but never sent, and deleted messages, tasks, projects,
and boards, are not indexed.

## Images and Scanned Files

Text in pictures is read with OCR (RapidOCR), on your own server. A PDF page is
treated as scanned when it holds fewer than 30 characters of text; the page is
turned into a picture and read.

OCR is slow (a full page of text can take 15 to 35 seconds on a four-core
laptop), so a background thread does it:

- A question waits up to 15 seconds, which is usually enough for a screenshot.
- Anything slower is answered without the file, and the answer says it is still being read.
- Pictures are read before long scans. Each file is read once.
- At most 30 scanned pages are read per PDF (`OCR_MAX_PAGES`). `OCR_THREADS` (default 2) sets how much of the processor it uses.

It reads printed English well. Handwriting, small or blurred text, and complex
layouts can be wrong. Anything readable in a shared image, including a password
in a screenshot, can now appear in an answer to any member and is sent to Groq.
Images in private groups and direct messages are not read.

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
- Text written by users could try to give the model instructions. The model is told to ignore them, which lowers the risk but cannot remove it. The assistant cannot change data by itself: a suggested task change does nothing until the member confirms the card, and answers are shown as plain text.
- The folder `ai-service/data/` contains copies of workspace text. Protect and back it up like the database. It is not committed to git.

## Limitations

- Search models are English. Other languages will work poorly.
- Voice notes are not transcribed. Pictures inside Word, Excel, and PowerPoint files are not read.
- `.zip`, `.doc`, `.xls`, and `.ppt` files are not read.
- The index is checked on every question. This suits small and medium workspaces; a large one needs background indexing.
- The vector database allows only one server process.
- Groq limits how many tokens you can use per minute. A free plan allows only a few questions per minute.

## Checking Quality

`python -m tests.eval_retrieval` asks a fixed set of questions against sample
text and reports how often the right text is found. At the time of writing, the
right text was first for 11 of 13 questions and in the top three for all 13.
This is a small set, so add real questions from your team to it.
