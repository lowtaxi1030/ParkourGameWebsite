import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
LEVELS_DIR = PROJECT_ROOT / "levels"
DEBUG = os.environ.get("FLASK_DEBUG", "").strip() == "1"
