"""Filesystem locations, overridable through environment variables."""

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]

DATA_DIR = Path(os.environ.get("CF_DATA_DIR", PROJECT_ROOT / "data"))
RAW_DIR = DATA_DIR / "raw"
DB_PATH = Path(os.environ.get("CF_DB_PATH", DATA_DIR / "finance.db"))
RULES_PATH = Path(os.environ.get("CF_RULES_PATH", PROJECT_ROOT / "config" / "rules.yaml"))
FRONTEND_DIST = Path(os.environ.get("CF_FRONTEND_DIST", PROJECT_ROOT / "frontend" / "dist"))
