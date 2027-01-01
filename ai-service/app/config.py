"""All settings in one place."""

import os
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from dotenv import load_dotenv

SERVICE_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = SERVICE_DIR.parent / "backend"

# Our own .env wins. The backend's .env only fills in what is still missing.
load_dotenv(SERVICE_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env")


def _database_url() -> str:
    # Prisma adds "?schema=public", which the Python driver does not accept.
    parts = urlsplit(os.getenv("DATABASE_URL", ""))
    return urlunsplit(parts._replace(query=""))


DATABASE_URL = _database_url()
JWT_SECRET = os.getenv("JWT_SECRET", "")
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGIN", "http://localhost:3000").split(",")]

# A relative upload folder is relative to the backend, not to us.
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "uploads"))
if not UPLOAD_DIR.is_absolute():
    UPLOAD_DIR = BACKEND_DIR / UPLOAD_DIR

# Cloud storage for shared files. Same values as the backend uses.
S3_BUCKET = os.getenv("S3_BUCKET", "")
S3_ENDPOINT = os.getenv("S3_ENDPOINT", "")
S3_REGION = os.getenv("S3_REGION", "us-east-1")
S3_ACCESS_KEY_ID = os.getenv("S3_ACCESS_KEY_ID", "")
S3_SECRET_ACCESS_KEY = os.getenv("S3_SECRET_ACCESS_KEY", "")

DATA_DIR = Path(os.getenv("AI_DATA_DIR", SERVICE_DIR / "data"))
MODEL_DIR = Path(os.getenv("AI_MODEL_DIR", SERVICE_DIR / "data" / "models"))

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
GROQ_SMALL_MODEL = os.getenv("GROQ_SMALL_MODEL", "openai/gpt-oss-20b")
REASONING_EFFORT = os.getenv("REASONING_EFFORT", "low")

# These models run on your own machine. They are downloaded once.
EMBED_MODEL = "BAAI/bge-small-en-v1.5"
EMBED_SIZE = 384
KEYWORD_MODEL = "Qdrant/bm25"
RERANK_MODEL = "Xenova/ms-marco-MiniLM-L-6-v2"

# Chunk sizes, counted with the embedding model's own tokenizer (limit 512).
CHUNK_TOKENS = 320
OVERLAP_TOKENS = 60
HEADER_TOKENS = 80

# Token budget for one answer.
MAX_INPUT_TOKENS = int(os.getenv("MAX_INPUT_TOKENS", "5000"))
MAX_OUTPUT_TOKENS = int(os.getenv("MAX_OUTPUT_TOKENS", "1500"))
SNAPSHOT_TOKENS = 1200
HISTORY_TOKENS = 900

SEARCH_CANDIDATES = 30
MAX_SOURCES = 8
MAX_CHUNKS_PER_SOURCE = 3

# Reading scanned files (OCR)
OCR_THREADS = int(os.getenv("OCR_THREADS", "2"))
OCR_MAX_PAGES = int(os.getenv("OCR_MAX_PAGES", "30"))  # per PDF
OCR_WAIT_SECONDS = 15  # how long a question waits for files still being read

MAX_QUESTION_CHARS = 2000
MAX_DOCUMENT_CHARS = 600_000
QUESTIONS_PER_MINUTE = 10
