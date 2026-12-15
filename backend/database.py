from __future__ import annotations

import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR", str(PROJECT_ROOT))).resolve()
DB_PATH = DATA_DIR / "outreach_tracker.db"
PDF_UPLOAD_DIR = DATA_DIR / "uploads" / "pdfs"
VAULT_UPLOAD_DIR = DATA_DIR / "uploads" / "vault"


def ensure_directories() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PDF_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    VAULT_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    ensure_directories()
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        # 1. Batches table
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS batches (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            )
            """
        )

        # Ensure "Batch 1" exists as default batch
        row = conn.execute(
            "SELECT id FROM batches WHERE name = 'Batch 1'"
        ).fetchone()
        if row is None:
            existing_any = conn.execute(
                "SELECT id FROM batches ORDER BY id ASC LIMIT 1"
            ).fetchone()
            if existing_any is None:
                cur = conn.execute(
                    "INSERT INTO batches (name, created_at) VALUES (?, ?)",
                    ("Batch 1", now),
                )
                default_batch_id = cur.lastrowid
            else:
                default_batch_id = existing_any["id"]
        else:
            default_batch_id = row["id"]

        # 2. Clients table
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS clients (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                client_name TEXT NOT NULL,
                client_email TEXT NOT NULL DEFAULT '',
                cc_email TEXT NOT NULL DEFAULT '',
                bcc_email TEXT NOT NULL DEFAULT '',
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
                scheduled_email_time TEXT,
                email_sent_at TEXT,
                email_replied_at TEXT,
                gmail_sync_status TEXT,
                gmail_last_synced_at TEXT,
                batch_id INTEGER,
                channel TEXT NOT NULL DEFAULT 'email',
                linkedin_url TEXT NOT NULL DEFAULT '',
                is_archived INTEGER NOT NULL DEFAULT 0,
                archived_at TEXT,
                followup_stage TEXT NOT NULL DEFAULT '',
                followup_status TEXT NOT NULL DEFAULT '',
                followup_scheduled_date TEXT,
                followup_scheduled_time TEXT,
                email_draft_subject TEXT NOT NULL DEFAULT '',
                email_draft_body TEXT NOT NULL DEFAULT '',
                followup_draft_subject TEXT NOT NULL DEFAULT '',
                followup_draft_body TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        # 3. Vault Links table (Demo YouTube video, YouTube profile, Gmail, LinkedIn, etc.)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS vault_links (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'other',
                url TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                image_url TEXT NOT NULL DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        link_cols = {
            r["name"]
            for r in conn.execute("PRAGMA table_info(vault_links)").fetchall()
        }
        if "image_url" not in link_cols:
            conn.execute("ALTER TABLE vault_links ADD COLUMN image_url TEXT NOT NULL DEFAULT ''")
        link_count = conn.execute("SELECT COUNT(*) AS cnt FROM vault_links").fetchone()["cnt"]
        if link_count == 0:
            default_links = [
                ("Demo YouTube Video", "demo", "", "Main product demo video link", 1),
                ("YouTube Channel", "youtube", "", "Your YouTube profile / channel", 2),
                ("Gmail Profile", "gmail", "https://mail.google.com/mail/?authuser=aeonnirvana@gmail.com", "aeonnirvana@gmail.com", 3),
                ("LinkedIn Profile", "linkedin", "", "Your LinkedIn profile URL", 4),
            ]
            for label, category, url, notes, order in default_links:
                conn.execute(
                    """
                    INSERT INTO vault_links (label, category, url, notes, sort_order, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (label, category, url, notes, order, now),
                )

        # 4. Vault Folders table (9 renamable document vault cards)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS vault_folders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slot_index INTEGER NOT NULL UNIQUE,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        for slot in range(1, 10):
            exists = conn.execute(
                "SELECT id FROM vault_folders WHERE slot_index = ?", (slot,)
            ).fetchone()
            if exists is None:
                conn.execute(
                    """
                    INSERT INTO vault_folders (slot_index, name, description, created_at)
                    VALUES (?, ?, '', ?)
                    """,
                    (slot, f"Vault {slot}", now),
                )

        # 5. Vault Files table (PDFs, images, and links per folder)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS vault_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                folder_id INTEGER NOT NULL,
                stored_filename TEXT NOT NULL DEFAULT '',
                original_name TEXT NOT NULL,
                file_size_bytes INTEGER NOT NULL DEFAULT 0,
                item_type TEXT NOT NULL DEFAULT 'pdf',
                mime_type TEXT NOT NULL DEFAULT 'application/pdf',
                link_url TEXT NOT NULL DEFAULT '',
                uploaded_at TEXT NOT NULL
            )
            """
        )
        vf_cols = {
            r["name"]
            for r in conn.execute("PRAGMA table_info(vault_files)").fetchall()
        }
        if "item_type" not in vf_cols:
            conn.execute("ALTER TABLE vault_files ADD COLUMN item_type TEXT NOT NULL DEFAULT 'pdf'")
        if "mime_type" not in vf_cols:
            conn.execute("ALTER TABLE vault_files ADD COLUMN mime_type TEXT NOT NULL DEFAULT 'application/pdf'")
        if "link_url" not in vf_cols:
            conn.execute("ALTER TABLE vault_files ADD COLUMN link_url TEXT NOT NULL DEFAULT ''")

        # 6. App settings table (stores persistent Gmail sync token & last sync info)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """
        )
        token_row = conn.execute(
            "SELECT value FROM app_settings WHERE key = 'gmail_sync_token'"
        ).fetchone()
        if token_row is None:
            conn.execute(
                "INSERT INTO app_settings (key, value) VALUES ('gmail_sync_token', ?)",
                (secrets.token_urlsafe(24),),
            )

        # Safe non-destructive migrations for existing SQLite databases
        existing_cols = {
            r["name"]
            for r in conn.execute("PRAGMA table_info(clients)").fetchall()
        }
        if "scheduled_email_date" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN scheduled_email_date TEXT")
        if "scheduled_email_time" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN scheduled_email_time TEXT")
        if "email_sent_at" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN email_sent_at TEXT")
        if "email_replied_at" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN email_replied_at TEXT")
        if "gmail_sync_status" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN gmail_sync_status TEXT")
        if "gmail_last_synced_at" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN gmail_last_synced_at TEXT")
        if "batch_id" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN batch_id INTEGER")
        if "cc_email" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN cc_email TEXT NOT NULL DEFAULT ''")
        if "bcc_email" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN bcc_email TEXT NOT NULL DEFAULT ''")
        if "channel" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN channel TEXT NOT NULL DEFAULT 'email'")
        if "linkedin_url" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN linkedin_url TEXT NOT NULL DEFAULT ''")
        if "is_archived" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0")
        if "archived_at" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN archived_at TEXT")
        if "followup_stage" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN followup_stage TEXT NOT NULL DEFAULT ''")
        if "followup_status" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN followup_status TEXT NOT NULL DEFAULT ''")
        if "followup_scheduled_date" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN followup_scheduled_date TEXT")
        if "followup_scheduled_time" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN followup_scheduled_time TEXT")
        if "email_draft_subject" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN email_draft_subject TEXT NOT NULL DEFAULT ''")
        if "email_draft_body" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN email_draft_body TEXT NOT NULL DEFAULT ''")
        if "followup_draft_subject" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN followup_draft_subject TEXT NOT NULL DEFAULT ''")
        if "followup_draft_body" not in existing_cols:
            conn.execute("ALTER TABLE clients ADD COLUMN followup_draft_body TEXT NOT NULL DEFAULT ''")

        # Move all unassigned existing clients into Batch 1
        conn.execute(
            "UPDATE clients SET batch_id = ? WHERE batch_id IS NULL",
            (default_batch_id,),
        )
        # Promote any existing Drafted clients that already have a scheduled date to Scheduled
        conn.execute(
            """
            UPDATE clients
            SET status = 'Scheduled', updated_at = ?
            WHERE status = 'Drafted'
              AND scheduled_email_date IS NOT NULL
              AND TRIM(scheduled_email_date) != ''
            """,
            (now,),
        )
        conn.commit()


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}
