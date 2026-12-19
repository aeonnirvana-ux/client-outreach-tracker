from __future__ import annotations

import os
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, List, Optional, Sequence

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:  # pragma: no cover - local dev without psycopg installed
    psycopg = None  # type: ignore
    dict_row = None  # type: ignore

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR", str(PROJECT_ROOT))).resolve()
DB_PATH = DATA_DIR / "outreach_tracker.db"
PDF_UPLOAD_DIR = DATA_DIR / "uploads" / "pdfs"
VAULT_UPLOAD_DIR = DATA_DIR / "uploads" / "vault"

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
USE_POSTGRES = DATABASE_URL.startswith(("postgres://", "postgresql://"))


def ensure_directories() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PDF_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    VAULT_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _adapt_sql(sql: str) -> str:
    if USE_POSTGRES:
        return sql.replace("?", "%s")
    return sql


class DBWrapper:
    """Unified thin wrapper supporting PostgreSQL (production) and SQLite (local)."""

    def __init__(self, conn: Any, is_postgres: bool) -> None:
        self.conn = conn
        self.is_postgres = is_postgres

    def execute(self, sql: str, params: Sequence[Any] = ()) -> Any:
        adapted = _adapt_sql(sql)
        if self.is_postgres:
            cur = self.conn.cursor()
            cur.execute(adapted, params)
            return cur
        return self.conn.execute(adapted, params)

    def executemany(self, sql: str, rows: Sequence[Sequence[Any]]) -> None:
        if rows:
            cursor = self.conn.cursor()
            try:
                cursor.executemany(_adapt_sql(sql), rows)
            finally:
                cursor.close()

    def fetchone(self, sql: str, params: Sequence[Any] = ()) -> Optional[dict[str, Any]]:
        cur = self.execute(sql, params)
        row = cur.fetchone()
        if row is None:
            return None
        return dict(row)

    def fetchall(self, sql: str, params: Sequence[Any] = ()) -> List[dict[str, Any]]:
        cur = self.execute(sql, params)
        rows = cur.fetchall()
        return [dict(r) for r in rows]

    def insert_returning_id(self, sql: str, params: Sequence[Any] = ()) -> int:
        if self.is_postgres:
            adapted = _adapt_sql(sql).rstrip().rstrip(";") + " RETURNING id"
            cur = self.conn.cursor()
            cur.execute(adapted, params)
            row = cur.fetchone()
            return int(row["id"])
        cur = self.conn.execute(sql, params)
        return int(cur.lastrowid)

    def commit(self) -> None:
        self.conn.commit()


@contextmanager
def get_db() -> Iterator[DBWrapper]:
    if USE_POSTGRES:
        if psycopg is None:
            raise RuntimeError("psycopg is required when DATABASE_URL is set.")
        conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
        try:
            yield DBWrapper(conn, is_postgres=True)
        finally:
            conn.close()
    else:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            yield DBWrapper(conn, is_postgres=False)
        finally:
            conn.close()


def _init_postgres_schema(db: DBWrapper, now: str) -> None:
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS batches (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS clients (
            id SERIAL PRIMARY KEY,
            client_name TEXT NOT NULL,
            client_email TEXT NOT NULL DEFAULT '',
            cc_email TEXT NOT NULL DEFAULT '',
            bcc_email TEXT NOT NULL DEFAULT '',
            company_name TEXT NOT NULL,
            demo_app_sent TEXT NOT NULL DEFAULT 'Northstar-HR',
            date_sent TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Client Logged',
            notes TEXT NOT NULL DEFAULT '',
            plan_scope TEXT NOT NULL DEFAULT '',
            deal_value_usd DOUBLE PRECISION,
            payment_split TEXT NOT NULL DEFAULT '',
            monthly_retainer_usd DOUBLE PRECISION,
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
            batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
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
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS vault_links (
            id SERIAL PRIMARY KEY,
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
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS vault_folders (
            id SERIAL PRIMARY KEY,
            slot_index INTEGER NOT NULL UNIQUE,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS vault_files (
            id SERIAL PRIMARY KEY,
            folder_id INTEGER NOT NULL REFERENCES vault_folders(id) ON DELETE CASCADE,
            stored_filename TEXT NOT NULL DEFAULT '',
            original_name TEXT NOT NULL,
            file_size_bytes BIGINT NOT NULL DEFAULT 0,
            item_type TEXT NOT NULL DEFAULT 'pdf',
            mime_type TEXT NOT NULL DEFAULT 'application/pdf',
            link_url TEXT NOT NULL DEFAULT '',
            uploaded_at TEXT NOT NULL
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS user_sessions (
            token_hash TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            user_agent TEXT NOT NULL DEFAULT ''
        )
        """
    )

    # Production indexes for fast queries at 100k+ scale
    for idx_sql in (
        "CREATE INDEX IF NOT EXISTS idx_clients_batch_id ON clients(batch_id)",
        "CREATE INDEX IF NOT EXISTS idx_clients_status ON clients(status)",
        "CREATE INDEX IF NOT EXISTS idx_clients_channel_arch ON clients(channel, is_archived)",
        "CREATE INDEX IF NOT EXISTS idx_clients_date_sent ON clients(date_sent DESC)",
        "CREATE INDEX IF NOT EXISTS idx_clients_followup_status ON clients(followup_status)",
        "CREATE INDEX IF NOT EXISTS idx_vault_files_folder_id ON vault_files(folder_id)",
        "CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at)",
    ):
        db.execute(idx_sql)
    db.commit()

    # One-time zero-data-loss migration from legacy SQLite file on /data if Postgres is empty
    _migrate_sqlite_to_postgres_if_needed(db, now)


def _migrate_sqlite_to_postgres_if_needed(db: DBWrapper, now: str) -> None:
    if not DB_PATH.exists():
        return
    pg_clients = db.fetchone("SELECT COUNT(*) AS cnt FROM clients")
    if pg_clients and int(pg_clients["cnt"]) > 0:
        return

    sq = sqlite3.connect(DB_PATH)
    sq.row_factory = sqlite3.Row
    try:
        sq_tables = {
            r["name"]
            for r in sq.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        if "clients" not in sq_tables:
            return
        sq_client_count = sq.execute("SELECT COUNT(*) AS cnt FROM clients").fetchone()["cnt"]
        if int(sq_client_count) == 0:
            return

        print(f"[Migration] Migrating {sq_client_count} clients from SQLite to PostgreSQL...")

        # 1. Batches
        if "batches" in sq_tables:
            for r in sq.execute("SELECT * FROM batches ORDER BY id ASC").fetchall():
                d = dict(r)
                db.execute(
                    """
                    INSERT INTO batches (id, name, created_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (d["id"], d["name"], d.get("created_at") or now),
                )

        # 2. Clients
        client_cols = [
            "id", "client_name", "client_email", "cc_email", "bcc_email",
            "company_name", "demo_app_sent", "date_sent", "status", "notes",
            "plan_scope", "deal_value_usd", "payment_split", "monthly_retainer_usd",
            "payment_status", "pdf_filename", "pdf_original_name", "pdf_uploaded_at",
            "scheduled_email_date", "scheduled_email_time", "email_sent_at",
            "email_replied_at", "gmail_sync_status", "gmail_last_synced_at",
            "batch_id", "channel", "linkedin_url", "is_archived", "archived_at",
            "followup_stage", "followup_status", "followup_scheduled_date",
            "followup_scheduled_time", "email_draft_subject", "email_draft_body",
            "followup_draft_subject", "followup_draft_body", "created_at", "updated_at",
        ]
        placeholders = ", ".join(["?"] * len(client_cols))
        col_list = ", ".join(client_cols)
        for r in sq.execute("SELECT * FROM clients ORDER BY id ASC").fetchall():
            d = dict(r)
            vals = [
                d.get("id"),
                d.get("client_name", ""),
                d.get("client_email", ""),
                d.get("cc_email", ""),
                d.get("bcc_email", ""),
                d.get("company_name", ""),
                d.get("demo_app_sent", "Northstar-HR"),
                d.get("date_sent", now[:10]),
                d.get("status", "Client Logged"),
                d.get("notes", ""),
                d.get("plan_scope", ""),
                d.get("deal_value_usd"),
                d.get("payment_split", ""),
                d.get("monthly_retainer_usd"),
                d.get("payment_status", "Unpaid"),
                d.get("pdf_filename"),
                d.get("pdf_original_name"),
                d.get("pdf_uploaded_at"),
                d.get("scheduled_email_date"),
                d.get("scheduled_email_time"),
                d.get("email_sent_at"),
                d.get("email_replied_at"),
                d.get("gmail_sync_status"),
                d.get("gmail_last_synced_at"),
                d.get("batch_id"),
                d.get("channel") or "email",
                d.get("linkedin_url") or "",
                int(d.get("is_archived") or 0),
                d.get("archived_at"),
                d.get("followup_stage") or "",
                d.get("followup_status") or "",
                d.get("followup_scheduled_date"),
                d.get("followup_scheduled_time"),
                d.get("email_draft_subject") or "",
                d.get("email_draft_body") or "",
                d.get("followup_draft_subject") or "",
                d.get("followup_draft_body") or "",
                d.get("created_at") or now,
                d.get("updated_at") or now,
            ]
            db.execute(
                f"INSERT INTO clients ({col_list}) VALUES ({placeholders}) ON CONFLICT (id) DO NOTHING",
                vals,
            )

        # 3. Vault Links
        if "vault_links" in sq_tables:
            for r in sq.execute("SELECT * FROM vault_links ORDER BY id ASC").fetchall():
                d = dict(r)
                db.execute(
                    """
                    INSERT INTO vault_links (id, label, category, url, notes, image_url, sort_order, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (
                        d["id"],
                        d["label"],
                        d.get("category") or "other",
                        d.get("url") or "",
                        d.get("notes") or "",
                        d.get("image_url") or "",
                        int(d.get("sort_order") or 0),
                        d.get("created_at") or now,
                    ),
                )

        # 4. Vault Folders
        if "vault_folders" in sq_tables:
            for r in sq.execute("SELECT * FROM vault_folders ORDER BY id ASC").fetchall():
                d = dict(r)
                db.execute(
                    """
                    INSERT INTO vault_folders (id, slot_index, name, description, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT (slot_index) DO UPDATE SET name = excluded.name, description = excluded.description
                    """,
                    (
                        d["id"],
                        d["slot_index"],
                        d["name"],
                        d.get("description") or "",
                        d.get("created_at") or now,
                    ),
                )

        # 5. Vault Files
        if "vault_files" in sq_tables:
            for r in sq.execute("SELECT * FROM vault_files ORDER BY id ASC").fetchall():
                d = dict(r)
                db.execute(
                    """
                    INSERT INTO vault_files (
                        id, folder_id, stored_filename, original_name, file_size_bytes,
                        item_type, mime_type, link_url, uploaded_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (
                        d["id"],
                        d["folder_id"],
                        d.get("stored_filename") or "",
                        d["original_name"],
                        int(d.get("file_size_bytes") or 0),
                        d.get("item_type") or "pdf",
                        d.get("mime_type") or "application/pdf",
                        d.get("link_url") or "",
                        d.get("uploaded_at") or now,
                    ),
                )

        # 6. App Settings
        if "app_settings" in sq_tables:
            for r in sq.execute("SELECT * FROM app_settings").fetchall():
                d = dict(r)
                db.execute(
                    """
                    INSERT INTO app_settings (key, value) VALUES (?, ?)
                    ON CONFLICT (key) DO NOTHING
                    """,
                    (d["key"], d["value"]),
                )

        # Reset Postgres SERIAL sequences to MAX(id)
        for tbl in ("batches", "clients", "vault_links", "vault_folders", "vault_files"):
            db.execute(
                f"SELECT setval(pg_get_serial_sequence('{tbl}', 'id'), COALESCE((SELECT MAX(id) FROM {tbl}), 1), true)"
            )

        db.commit()
        print("[Migration] SQLite -> PostgreSQL migration completed cleanly!")
    finally:
        sq.close()


def _init_sqlite_schema(db: DBWrapper, now: str) -> None:
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS batches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL
        )
        """
    )
    db.execute(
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
            status TEXT NOT NULL DEFAULT 'Client Logged',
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
    db.execute(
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
    db.execute(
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
    db.execute(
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
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS user_sessions (
            token_hash TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            user_agent TEXT NOT NULL DEFAULT ''
        )
        """
    )
    db.commit()


def _seed_defaults(db: DBWrapper, now: str) -> None:
    # Ensure default Batch 1 exists
    b = db.fetchone("SELECT id FROM batches ORDER BY id ASC LIMIT 1")
    if b is None:
        default_batch_id = db.insert_returning_id(
            "INSERT INTO batches (name, created_at) VALUES (?, ?)",
            ("Batch 1", now),
        )
    else:
        default_batch_id = int(b["id"])

    db.execute(
        "UPDATE clients SET batch_id = ? WHERE batch_id IS NULL",
        (default_batch_id,),
    )

    # Seed default Vault Links if empty
    link_cnt = db.fetchone("SELECT COUNT(*) AS cnt FROM vault_links")
    if link_cnt and int(link_cnt["cnt"]) == 0:
        default_links = [
            ("Demo YouTube Video", "demo", "", "Main product demo video link", 1),
            ("YouTube Channel", "youtube", "", "Your YouTube profile / channel", 2),
            ("Gmail Profile", "gmail", "https://mail.google.com/mail/?authuser=aeonnirvana@gmail.com", "aeonnirvana@gmail.com", 3),
            ("LinkedIn Profile", "linkedin", "", "Your LinkedIn profile URL", 4),
        ]
        for label, category, url, notes, order in default_links:
            db.execute(
                """
                INSERT INTO vault_links (label, category, url, notes, image_url, sort_order, created_at)
                VALUES (?, ?, ?, ?, '', ?, ?)
                """,
                (label, category, url, notes, order, now),
            )

    # Seed 9 Vault Folders
    for slot in range(1, 10):
        exists = db.fetchone(
            "SELECT id FROM vault_folders WHERE slot_index = ?", (slot,)
        )
        if exists is None:
            db.execute(
                """
                INSERT INTO vault_folders (slot_index, name, description, created_at)
                VALUES (?, ?, '', ?)
                """,
                (slot, f"Vault {slot}", now),
            )

    # Ensure persistent gmail_sync_token exists
    tok = db.fetchone("SELECT value FROM app_settings WHERE key = 'gmail_sync_token'")
    if tok is None:
        db.execute(
            "INSERT INTO app_settings (key, value) VALUES ('gmail_sync_token', ?)",
            (secrets.token_urlsafe(24),),
        )

    db.commit()


def init_db() -> None:
    ensure_directories()
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as db:
        if db.is_postgres:
            _init_postgres_schema(db, now)
        else:
            _init_sqlite_schema(db, now)
        db.execute("""
            CREATE TABLE IF NOT EXISTS email_verifications (
                email TEXT PRIMARY KEY,
                status TEXT NOT NULL CHECK (status IN ('verified', 'unverified'))
            )
        """)
        _seed_defaults(db, now)


def row_to_dict(row: Any) -> dict[str, Any]:
    return dict(row)
