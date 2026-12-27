import os
import sys
import tempfile
from pathlib import Path

# tests use their own folder and never the real index
data = Path(tempfile.mkdtemp())
os.environ["AI_DATA_DIR"] = str(data)
# but share the downloaded models
os.environ["AI_MODEL_DIR"] = str(Path(__file__).resolve().parent.parent / "data" / "models")
os.environ["JWT_SECRET"] = "test-secret-that-is-long-enough-for-hs256"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
