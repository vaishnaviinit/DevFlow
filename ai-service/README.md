# DevFlow AI service

The workspace assistant. Full explanation: [docs/ai-assistant.md](../docs/ai-assistant.md).

## Run it (Windows)

Needs Python 3.11 and the backend already set up (`backend/.env`).

```
cd ai-service
py -3.11 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env        (then put your GROQ_API_KEY in .env)
uvicorn app.main:app --port 8000
```

Run one process only (no `--workers`), because the local vector database
can be opened by one process at a time.

The first question downloads the search models and takes longer.

## Test it

```
pip install -r requirements-dev.txt
pytest
python -m tests.eval_retrieval
```
