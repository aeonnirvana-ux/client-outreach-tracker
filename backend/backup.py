from __future__ import annotations

import asyncio
import gzip
import json
from datetime import datetime, timezone
from typing import Any, Dict

from database import USE_POSTGRES, get_db
from storage import USE_S3, delete_object, list_objects, put_object_bytes

BACKUP_PREFIX = "backups/"
MAX_CLOUD_BACKUPS = 30


def build_backup_snapshot() -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as db:
        verifications = db.fetchall("SELECT email, status FROM email_verifications ORDER BY email")
        batches = db.fetchall("SELECT * FROM batches ORDER BY id ASC")
        clients = db.fetchall("SELECT * FROM clients ORDER BY id ASC")
        vault_links = db.fetchall("SELECT * FROM vault_links ORDER BY id ASC")
        vault_folders = db.fetchall("SELECT * FROM vault_folders ORDER BY slot_index ASC")
        vault_files = db.fetchall("SELECT * FROM vault_files ORDER BY id ASC")

    return {
        "schema_version": 3,
        "email_verifications": verifications,
        "engine": "postgresql" if USE_POSTGRES else "sqlite",
        "backed_up_at": now,
        "counts": {
            "batches": len(batches),
            "clients": len(clients),
            "vault_links": len(vault_links),
            "vault_folders": len(vault_folders),
            "vault_files": len(vault_files),
        },
        "batches": batches,
        "clients": clients,
        "vault_links": vault_links,
        "vault_folders": vault_folders,
        "vault_files": vault_files,
    }


def run_cloud_backup() -> Dict[str, Any]:
    snapshot = build_backup_snapshot()
    now = snapshot["backed_up_at"]
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d_%H%M%S")
    raw_json = json.dumps(snapshot, ensure_ascii=False, indent=2).encode("utf-8")
    compressed = gzip.compress(raw_json)
    key = f"{BACKUP_PREFIX}outreach_backup_{stamp}.json.gz"

    if USE_S3:
        put_object_bytes(key, compressed, content_type="application/gzip")
        # Prune older backups beyond MAX_CLOUD_BACKUPS
        existing = list_objects(BACKUP_PREFIX)
        for old in existing[MAX_CLOUD_BACKUPS:]:
            delete_object(old["key"])

    with get_db() as db:
        db.execute(
            """
            INSERT INTO app_settings (key, value) VALUES ('last_backup_at', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (now,),
        )
        db.commit()

    return {
        "ok": True,
        "backed_up_at": now,
        "storage": "s3" if USE_S3 else "local",
        "key": key,
        "size_bytes": len(compressed),
        "counts": snapshot["counts"],
    }


async def daily_backup_loop() -> None:
    """Runs an automatic daily cloud backup every 24 hours."""
    await asyncio.sleep(60)  # Let startup settle first
    while True:
        try:
            if USE_S3:
                res = run_cloud_backup()
                print(
                    f"[Auto-Backup] Saved {res['key']} ({res['counts']['clients']} clients, {res['size_bytes']} bytes)"
                )
        except Exception as exc:
            print(f"[Auto-Backup] Warning: {exc}")
        await asyncio.sleep(24 * 60 * 60)
