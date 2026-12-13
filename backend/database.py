from __future__ import annotations

import os
import sqlite3
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR", str(PROJECT_ROOT))).resolve()
DB_PATH = DATA_DIR / "outreach_tracker.db"
PDF_UPLOAD_DIR = DATA_DIR / "uploads" / "pdfs"


def ensure_directories() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PDF_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    ensure_directories()
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS clients (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                client_name TEXT NOT NULL,
                client_email TEXT NOT NULL DEFAULT '',
                company_name TEXT NOT NULL,
                demo_app_sent TEXT NOT NULL DEFAULT 'Northstar-HR',
                date_sent TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Sent',
                notes TEXT NOT NULL DEFAULT '',
                plan_scope TEXT NOT NULL DEFAULT '',
                deal_value_usd REAL,
                payment_split TEXT NOT NULL DEFAULT '',
                monthly_retainer_usd REAL,
                payment_status TEXT NOT NULL DEFAULT 'Unpaid',
                pdf_filename TEXT,
                pdf_original_name TEXT,
                pdf_uploaded_at TEXT,
                scheduled_email_date TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        # Safe non-destructive migration for existing SQLite databases
        existing_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(clients)").fetchall()
        }
        if "scheduled_email_date" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN scheduled_email_date TEXT")
        conn.commit()


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}
