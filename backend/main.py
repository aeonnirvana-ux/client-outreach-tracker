from __future__ import annotations

import csv
import io
import re
import urllib.request
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, List, Optional

from fastapi import FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from database import (
    PDF_UPLOAD_DIR,
    PROJECT_ROOT,
    VAULT_UPLOAD_DIR,
    get_connection,
    init_db,
    row_to_dict,
)
from schemas import (
    BatchCreate,
    BatchOut,
    BatchUpdate,
    BulkDeleteRequest,
    BulkMoveRequest,
    BulkUpdateRequest,
    ClientCreate,
    ClientOut,
    ClientUpdate,
    GmailSyncPayload,
    VaultFolderLinkCreate,
    VaultFolderUpdate,
    VaultLinkCreate,
    VaultLinkUpdate,
)
from gmail_sync import build_apps_script
from sheets_export import build_styled_sheets_workbook

app = FastAPI(title="Client Outreach & Deal Tracker", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

AWAITING_STATUSES = {"Sent", "Followed Up", "Proposal Sent"}
PROTECTED_DEAL_STATUSES = {"Demo Booked", "Proposal Sent", "Accepted", "Declined"}


@app.on_event("startup")
def on_startup() -> None:
    init_db()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _sanitize_filename(name: str) -> str:
    base = Path(name).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    if not cleaned:
        cleaned = "document.pdf"
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:120]


def _delete_pdf_file(filename: Optional[str]) -> None:
    if not filename:
        return
    target = (PDF_UPLOAD_DIR / filename).resolve()
    if target.parent == PDF_UPLOAD_DIR.resolve() and target.exists():
        try:
            target.unlink()
        except OSError:
            pass


def _compute_days_without_reply(date_sent: str, status: str) -> Optional[int]:
    if status not in AWAITING_STATUSES:
        return None
    try:
        sent_dt = date.fromisoformat(date_sent)
    except ValueError:
        return None
    delta = (date.today() - sent_dt).days
    return max(0, delta)


CLIENT_SELECT_SQL = """
    SELECT c.*, b.name AS batch_name
    FROM clients c
    LEFT JOIN batches b ON c.batch_id = b.id
"""


def _get_default_batch_id(conn) -> int:
    row = conn.execute("SELECT id FROM batches ORDER BY id ASC LIMIT 1").fetchone()
    if row is not None:
        return int(row["id"])
    cur = conn.execute(
        "INSERT INTO batches (name, created_at) VALUES (?, ?)",
        ("Batch 1", _utc_now_iso()),
    )
    return int(cur.lastrowid)


def _get_client_or_404(client_id: int) -> dict[str, Any]:
    with get_connection() as conn:
        row = conn.execute(
            f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,)
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Client not found")
    return row_to_dict(row)


def _get_batch_or_404(batch_id: int) -> dict[str, Any]:
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT b.*, COUNT(c.id) AS client_count
            FROM batches b
            LEFT JOIN clients c ON c.batch_id = b.id
            WHERE b.id = ?
            GROUP BY b.id
            """,
            (batch_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Batch not found")
    return row_to_dict(row)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


# ── Gmail Auto-Sync API ──────────────────────────────────────────────────────

def _get_setting(conn, key: str, default: str = "") -> str:
    row = conn.execute(
        "SELECT value FROM app_settings WHERE key = ?", (key,)
    ).fetchone()
    return str(row["value"]) if row is not None else default


def _set_setting(conn, key: str, value: str) -> None:
    conn.execute(
        """
        INSERT INTO app_settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (key, value),
    )


def _verify_sync_token(x_sync_token: Optional[str]) -> None:
    with get_connection() as conn:
        expected = _get_setting(conn, "gmail_sync_token")
    if not expected or not x_sync_token or x_sync_token != expected:
        raise HTTPException(status_code=401, detail="Invalid Gmail sync token.")


@app.get("/api/gmail/config")
def get_gmail_sync_config(request: Request) -> dict[str, Any]:
    with get_connection() as conn:
        token = _get_setting(conn, "gmail_sync_token")
        last_sync_at = _get_setting(conn, "gmail_last_sync_at") or None
        last_sync_summary = _get_setting(conn, "gmail_last_sync_summary") or None

    base_url = str(request.base_url).rstrip("/")
    if "up.railway.app" in base_url and base_url.startswith("http://"):
        base_url = "https://" + base_url[len("http://"):]

    return {
        "gmail_account": "aeonnirvana@gmail.com",
        "connected": bool(last_sync_at),
        "last_sync_at": last_sync_at,
        "last_sync_summary": last_sync_summary,
        "script_code": build_apps_script(base_url, token),
    }


@app.get("/api/gmail/targets")
def get_gmail_sync_targets(
    x_sync_token: Optional[str] = Header(default=None),
) -> List[dict[str, Any]]:
    _verify_sync_token(x_sync_token)
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, company_name, client_name, client_email, status
            FROM clients
            WHERE client_email IS NOT NULL AND TRIM(client_email) != ''
            ORDER BY id ASC
            """
        ).fetchall()
    return [row_to_dict(r) for r in rows]


@app.post("/api/gmail/sync")
def apply_gmail_sync(
    payload: GmailSyncPayload,
    x_sync_token: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    _verify_sync_token(x_sync_token)
    now = _utc_now_iso()
    counts = {"replied": 0, "sent": 0, "scheduled": 0, "drafted": 0, "updated": 0}

    with get_connection() as conn:
        for item in payload.items:
            row = conn.execute(
                "SELECT id, status, date_sent FROM clients WHERE id = ?",
                (item.client_id,),
            ).fetchone()
            if row is None:
                continue

            current_status = row["status"]
            new_status = current_status
            new_date_sent = row["date_sent"]
            new_sched_date = item.scheduled_date
            new_sched_time = item.scheduled_time

            if item.gmail_state == "Replied":
                counts["replied"] += 1
                if current_status not in PROTECTED_DEAL_STATUSES:
                    new_status = "Replied"
            elif item.gmail_state == "Followed Up":
                counts["sent"] += 1
                if current_status not in PROTECTED_DEAL_STATUSES:
                    new_status = "Followed Up"
                if item.sent_at and len(item.sent_at) >= 10:
                    new_date_sent = item.sent_at[:10]
            elif item.gmail_state == "Sent":
                counts["sent"] += 1
                if current_status not in PROTECTED_DEAL_STATUSES:
                    new_status = "Sent"
                if item.sent_at and len(item.sent_at) >= 10:
                    new_date_sent = item.sent_at[:10]
            elif item.gmail_state == "Scheduled":
                counts["scheduled"] += 1
                if current_status not in PROTECTED_DEAL_STATUSES:
                    new_status = "Scheduled"
            elif item.gmail_state == "Drafted":
                counts["drafted"] += 1
                if current_status not in PROTECTED_DEAL_STATUSES:
                    new_status = "Drafted"

            if item.gmail_state != "None":
                counts["updated"] += 1
                conn.execute(
                    """
                    UPDATE clients
                    SET status = ?,
                        date_sent = ?,
                        scheduled_email_date = ?,
                        scheduled_email_time = ?,
                        email_sent_at = COALESCE(?, email_sent_at),
                        email_replied_at = COALESCE(?, email_replied_at),
                        gmail_sync_status = ?,
                        gmail_last_synced_at = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        new_status,
                        new_date_sent,
                        new_sched_date,
                        new_sched_time,
                        item.sent_at,
                        item.replied_at,
                        item.gmail_state,
                        now,
                        now,
                        item.client_id,
                    ),
                )

        summary = (
            f"Checked {len(payload.items)} · "
            f"{counts['scheduled']} scheduled · "
            f"{counts['sent']} sent · "
            f"{counts['replied']} replied"
        )
        _set_setting(conn, "gmail_last_sync_at", now)
        _set_setting(conn, "gmail_last_sync_summary", summary)
        conn.commit()

    return {"ok": True, "synced_at": now, "summary": summary, **counts}


# ── Batches API ──────────────────────────────────────────────────────────────

@app.get("/api/batches", response_model=List[BatchOut])
def list_batches() -> List[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT b.*, COUNT(c.id) AS client_count
            FROM batches b
            LEFT JOIN clients c ON c.batch_id = b.id
            GROUP BY b.id
            ORDER BY b.id ASC
            """
        ).fetchall()
    return [row_to_dict(r) for r in rows]


@app.post("/api/batches", response_model=BatchOut, status_code=201)
def create_batch(payload: BatchCreate) -> dict[str, Any]:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Batch name cannot be empty.")
    now = _utc_now_iso()
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT id FROM batches WHERE LOWER(name) = LOWER(?)", (name,)
        ).fetchone()
        if existing is not None:
            raise HTTPException(
                status_code=409, detail=f'A batch named "{name}" already exists.'
            )
        cur = conn.execute(
            "INSERT INTO batches (name, created_at) VALUES (?, ?)", (name, now)
        )
        batch_id = cur.lastrowid
        conn.commit()
    return _get_batch_or_404(int(batch_id))


@app.patch("/api/batches/{batch_id}", response_model=BatchOut)
def update_batch(batch_id: int, payload: BatchUpdate) -> dict[str, Any]:
    _get_batch_or_404(batch_id)
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Batch name cannot be empty.")
    with get_connection() as conn:
        conflict = conn.execute(
            "SELECT id FROM batches WHERE LOWER(name) = LOWER(?) AND id != ?",
            (name, batch_id),
        ).fetchone()
        if conflict is not None:
            raise HTTPException(
                status_code=409, detail=f'A batch named "{name}" already exists.'
            )
        conn.execute("UPDATE batches SET name = ? WHERE id = ?", (name, batch_id))
        conn.commit()
    return _get_batch_or_404(batch_id)


@app.delete("/api/batches/{batch_id}", status_code=204, response_class=Response)
def delete_batch(batch_id: int) -> Response:
    _get_batch_or_404(batch_id)
    with get_connection() as conn:
        others = conn.execute(
            "SELECT id FROM batches WHERE id != ? ORDER BY id ASC", (batch_id,)
        ).fetchall()
        if not others:
            raise HTTPException(
                status_code=400,
                detail="Cannot delete the only remaining batch. Create another batch first.",
            )
        fallback_id = int(others[0]["id"])
        conn.execute(
            "UPDATE clients SET batch_id = ?, updated_at = ? WHERE batch_id = ?",
            (fallback_id, _utc_now_iso(), batch_id),
        )
        conn.execute("DELETE FROM batches WHERE id = ?", (batch_id,))
        conn.commit()
    return Response(status_code=204)


# ── Clients API ──────────────────────────────────────────────────────────────

def _auto_promote_due_scheduled_emails(
    conn, tz_offset_minutes: Optional[int] = None
) -> None:
    """Promote clients with status='Scheduled' to 'Sent' once their scheduled date & time hits."""
    offset_mins = 330 if tz_offset_minutes is None else tz_offset_minutes
    local_tz = timezone(timedelta(minutes=offset_mins))
    now_local = datetime.now(local_tz).replace(tzinfo=None)
    now_utc = _utc_now_iso()

    rows = conn.execute(
        """
        SELECT id, scheduled_email_date, scheduled_email_time
        FROM clients
        WHERE status = 'Scheduled'
          AND scheduled_email_date IS NOT NULL
          AND TRIM(scheduled_email_date) != ''
        """
    ).fetchall()

    for r in rows:
        sched_date = r["scheduled_email_date"]
        sched_time = (r["scheduled_email_time"] or "00:00").strip()
        try:
            sched_dt = datetime.strptime(f"{sched_date} {sched_time}", "%Y-%m-%d %H:%M")
        except ValueError:
            try:
                sched_dt = datetime.strptime(sched_date, "%Y-%m-%d")
            except ValueError:
                continue

        if now_local >= sched_dt:
            conn.execute(
                """
                UPDATE clients
                SET status = 'Sent',
                    date_sent = ?,
                    email_sent_at = COALESCE(email_sent_at, ?),
                    updated_at = ?
                WHERE id = ?
                """,
                (sched_date, now_utc, now_utc, r["id"]),
            )

    # Also promote scheduled follow-ups (Primary or Secondary) to Sent once date & time hits
    fu_rows = conn.execute(
        """
        SELECT id, status, followup_scheduled_date, followup_scheduled_time
        FROM clients
        WHERE followup_status = 'Scheduled'
          AND followup_scheduled_date IS NOT NULL
          AND TRIM(followup_scheduled_date) != ''
        """
    ).fetchall()

    for r in fu_rows:
        fu_date = r["followup_scheduled_date"]
        fu_time = (r["followup_scheduled_time"] or "00:00").strip()
        try:
            fu_dt = datetime.strptime(f"{fu_date} {fu_time}", "%Y-%m-%d %H:%M")
        except ValueError:
            try:
                fu_dt = datetime.strptime(fu_date, "%Y-%m-%d")
            except ValueError:
                continue

        if now_local >= fu_dt:
            new_status = "Followed Up" if r["status"] == "Sent" else r["status"]
            conn.execute(
                """
                UPDATE clients
                SET followup_status = 'Sent',
                    status = ?,
                    date_sent = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (new_status, fu_date, now_utc, r["id"]),
            )
    conn.commit()


@app.get("/api/clients", response_model=List[ClientOut])
def list_clients(
    tz_offset: Optional[int] = Query(default=None),
) -> List[dict[str, Any]]:
    with get_connection() as conn:
        _auto_promote_due_scheduled_emails(conn, tz_offset)
        rows = conn.execute(
            f"{CLIENT_SELECT_SQL} ORDER BY c.date_sent DESC, c.id DESC"
        ).fetchall()
    return [row_to_dict(r) for r in rows]


@app.post("/api/clients", response_model=ClientOut, status_code=201)
def create_client(payload: ClientCreate) -> dict[str, Any]:
    now = _utc_now_iso()
    with get_connection() as conn:
        target_batch_id = payload.batch_id
        if target_batch_id is not None:
            b = conn.execute(
                "SELECT id FROM batches WHERE id = ?", (target_batch_id,)
            ).fetchone()
            if b is None:
                raise HTTPException(status_code=400, detail="Selected batch not found.")
        else:
            target_batch_id = _get_default_batch_id(conn)

        cursor = conn.execute(
            """
            INSERT INTO clients (
                client_name, client_email, cc_email, bcc_email, company_name, demo_app_sent,
                date_sent, status, notes, plan_scope, deal_value_usd,
                payment_split, monthly_retainer_usd, payment_status,
                scheduled_email_date, scheduled_email_time, batch_id, channel, linkedin_url,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.client_name.strip(),
                payload.client_email.strip(),
                payload.cc_email.strip(),
                payload.bcc_email.strip(),
                payload.company_name.strip(),
                payload.demo_app_sent,
                payload.date_sent,
                payload.status,
                payload.notes.strip(),
                payload.plan_scope.strip(),
                payload.deal_value_usd,
                payload.payment_split.strip(),
                payload.monthly_retainer_usd,
                payload.payment_status,
                payload.scheduled_email_date,
                payload.scheduled_email_time,
                target_batch_id,
                payload.channel,
                payload.linkedin_url.strip(),
                now,
                now,
            ),
        )
        client_id = cursor.lastrowid
        conn.commit()
        row = conn.execute(
            f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,)
        ).fetchone()
    return row_to_dict(row)


@app.post("/api/clients/bulk-move", response_model=List[ClientOut])
def bulk_move_clients(payload: BulkMoveRequest) -> List[dict[str, Any]]:
    _get_batch_or_404(payload.target_batch_id)
    now = _utc_now_iso()
    placeholders = ",".join("?" for _ in payload.client_ids)
    with get_connection() as conn:
        conn.execute(
            f"UPDATE clients SET batch_id = ?, updated_at = ? WHERE id IN ({placeholders})",
            [payload.target_batch_id, now, *payload.client_ids],
        )
        conn.commit()
        rows = conn.execute(
            f"{CLIENT_SELECT_SQL} WHERE c.id IN ({placeholders})",
            payload.client_ids,
        ).fetchall()
    return [row_to_dict(r) for r in rows]


@app.post("/api/clients/bulk-delete", status_code=204, response_class=Response)
def bulk_delete_clients(payload: BulkDeleteRequest) -> Response:
    placeholders = ",".join("?" for _ in payload.client_ids)
    with get_connection() as conn:
        rows = conn.execute(
            f"SELECT pdf_filename FROM clients WHERE id IN ({placeholders})",
            payload.client_ids,
        ).fetchall()
        for r in rows:
            _delete_pdf_file(r["pdf_filename"])
        conn.execute(
            f"DELETE FROM clients WHERE id IN ({placeholders})",
            payload.client_ids,
        )
        conn.commit()
    return Response(status_code=204)


@app.post("/api/clients/bulk-update", response_model=List[ClientOut])
def bulk_update_clients(payload: BulkUpdateRequest) -> List[dict[str, Any]]:
    now = _utc_now_iso()
    updated_ids: List[int] = []
    with get_connection() as conn:
        for item in payload.items:
            updates = item.model_dump(exclude_unset=True, exclude={"id"})
            if not updates:
                continue
            for key in (
                "client_name",
                "client_email",
                "cc_email",
                "bcc_email",
                "company_name",
                "notes",
                "plan_scope",
                "payment_split",
                "linkedin_url",
            ):
                if key in updates and isinstance(updates[key], str):
                    updates[key] = updates[key].strip()

            updates["updated_at"] = now
            columns = ", ".join(f"{col} = ?" for col in updates.keys())
            values = list(updates.values()) + [item.id]
            conn.execute(f"UPDATE clients SET {columns} WHERE id = ?", values)
            updated_ids.append(item.id)

        conn.commit()
        if not updated_ids:
            return []
        placeholders = ",".join("?" for _ in updated_ids)
        rows = conn.execute(
            f"{CLIENT_SELECT_SQL} WHERE c.id IN ({placeholders})",
            updated_ids,
        ).fetchall()
    return [row_to_dict(r) for r in rows]


@app.get("/api/clients/{client_id}", response_model=ClientOut)
def get_client(client_id: int) -> dict[str, Any]:
    return _get_client_or_404(client_id)


@app.patch("/api/clients/{client_id}", response_model=ClientOut)
def update_client(client_id: int, payload: ClientUpdate) -> dict[str, Any]:
    _get_client_or_404(client_id)
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return _get_client_or_404(client_id)

    for key in (
        "client_name",
        "client_email",
        "cc_email",
        "bcc_email",
        "company_name",
        "notes",
        "plan_scope",
        "payment_split",
        "linkedin_url",
    ):
        if key in updates and isinstance(updates[key], str):
            updates[key] = updates[key].strip()

    if "is_archived" in updates:
        is_arch = bool(updates["is_archived"])
        updates["is_archived"] = 1 if is_arch else 0
        updates["archived_at"] = _utc_now_iso() if is_arch else None

    updates["updated_at"] = _utc_now_iso()
    columns = ", ".join(f"{col} = ?" for col in updates.keys())
    values = list(updates.values()) + [client_id]

    with get_connection() as conn:
        conn.execute(f"UPDATE clients SET {columns} WHERE id = ?", values)
        conn.commit()
        row = conn.execute(
            f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,)
        ).fetchone()
    return row_to_dict(row)


@app.delete("/api/clients/{client_id}", status_code=204, response_class=Response)
def delete_client(client_id: int) -> Response:
    existing = _get_client_or_404(client_id)
    _delete_pdf_file(existing.get("pdf_filename"))
    with get_connection() as conn:
        conn.execute("DELETE FROM clients WHERE id = ?", (client_id,))
        conn.commit()
    return Response(status_code=204)


@app.post("/api/clients/{client_id}/pdf", response_model=ClientOut)
async def upload_client_pdf(client_id: int, file: UploadFile = File(...)) -> dict[str, Any]:
    existing = _get_client_or_404(client_id)
    original_name = file.filename or "document.pdf"

    if not original_name.lower().endswith(".pdf") and file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="PDF exceeds 25 MB limit.")
    if not content[:5].startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="File is not a valid PDF document.")

    safe_company = re.sub(r"[^A-Za-z0-9]+", "_", existing["company_name"]).strip("_")[:30] or "client"
    safe_original = _sanitize_filename(original_name)
    stored_name = f"{client_id}_{safe_company}_{uuid.uuid4().hex[:8]}_{safe_original}"
    PDF_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    target_path = PDF_UPLOAD_DIR / stored_name
    target_path.write_bytes(content)

    # Remove old PDF after writing new one
    _delete_pdf_file(existing.get("pdf_filename"))

    now = _utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE clients
            SET pdf_filename = ?, pdf_original_name = ?, pdf_uploaded_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (stored_name, original_name, now, now, client_id),
        )
        conn.commit()
        row = conn.execute(
            f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,)
        ).fetchone()
    return row_to_dict(row)


@app.get("/api/clients/{client_id}/pdf")
def get_client_pdf(client_id: int, download: bool = Query(default=False)) -> FileResponse:
    existing = _get_client_or_404(client_id)
    pdf_filename = existing.get("pdf_filename")
    if not pdf_filename:
        raise HTTPException(status_code=404, detail="No PDF attached to this client.")

    target_path = (PDF_UPLOAD_DIR / pdf_filename).resolve()
    if target_path.parent != PDF_UPLOAD_DIR.resolve() or not target_path.exists():
        raise HTTPException(status_code=404, detail="PDF file not found on disk.")

    display_name = existing.get("pdf_original_name") or pdf_filename
    disposition = "attachment" if download else "inline"
    return FileResponse(
        path=target_path,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="{display_name}"'},
    )


@app.delete("/api/clients/{client_id}/pdf", response_model=ClientOut)
def delete_client_pdf(client_id: int) -> dict[str, Any]:
    existing = _get_client_or_404(client_id)
    _delete_pdf_file(existing.get("pdf_filename"))
    now = _utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE clients
            SET pdf_filename = NULL, pdf_original_name = NULL, pdf_uploaded_at = NULL, updated_at = ?
            WHERE id = ?
            """,
            (now, client_id),
        )
        conn.commit()
        row = conn.execute(
            f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,)
        ).fetchone()
    return row_to_dict(row)


@app.get("/api/export/csv")
def export_clients_csv() -> StreamingResponse:
    with get_connection() as conn:
        rows = conn.execute(
            f"{CLIENT_SELECT_SQL} ORDER BY c.date_sent DESC, c.id DESC"
        ).fetchall()

    buffer = io.StringIO()
    # UTF-8 BOM so Excel on Windows opens special characters cleanly
    buffer.write("\ufeff")
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "ID",
            "Batch",
            "Company Name",
            "Client Name",
            "Client Email",
            "CC Email",
            "BCC Email",
            "Demo App Sent",
            "Date Sent",
            "Scheduled Email Date",
            "Days Without Reply",
            "Status",
            "Plan / Scope",
            "Deal Value (USD)",
            "Payment Split",
            "Monthly Retainer (USD)",
            "Payment Status",
            "PDF Attachment",
            "Notes",
        ]
    )

    for row in rows:
        item = row_to_dict(row)
        days = _compute_days_without_reply(item["date_sent"], item["status"])
        writer.writerow(
            [
                item["id"],
                item.get("batch_name") or "",
                item["company_name"],
                item["client_name"],
                item["client_email"],
                item.get("cc_email") or "",
                item.get("bcc_email") or "",
                item["demo_app_sent"],
                item["date_sent"],
                item.get("scheduled_email_date") or "",
                "" if days is None else days,
                item["status"],
                item["plan_scope"],
                "" if item["deal_value_usd"] is None else item["deal_value_usd"],
                item["payment_split"],
                "" if item["monthly_retainer_usd"] is None else item["monthly_retainer_usd"],
                item["payment_status"],
                item["pdf_original_name"] or "",
                item["notes"],
            ]
        )

    buffer.seek(0)
    filename = f"client_outreach_{date.today().isoformat()}.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/export/sheets")
def export_clients_sheets() -> Response:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM clients ORDER BY date_sent DESC, id DESC"
        ).fetchall()
    clients = [row_to_dict(r) for r in rows]
    xlsx_bytes = build_styled_sheets_workbook(clients, _compute_days_without_reply)
    filename = f"Client_Outreach_Tracker_{date.today().isoformat()}.xlsx"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ── Vault API (Profiles/Links + 9 Document Vault Cards, up to 15 PDFs / 100 MB each) ──

MAX_VAULT_FILES_PER_FOLDER = 30
MAX_VAULT_FILE_BYTES = 100 * 1024 * 1024  # 100 MB per file

ALLOWED_IMAGE_MIMES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def _delete_vault_file_disk(stored_filename: Optional[str]) -> None:
    if not stored_filename:
        return
    target = (VAULT_UPLOAD_DIR / stored_filename).resolve()
    if target.parent == VAULT_UPLOAD_DIR.resolve() and target.exists():
        try:
            target.unlink()
        except OSError:
            pass


@app.get("/api/vault")
def get_vault() -> dict[str, Any]:
    with get_connection() as conn:
        links = [
            row_to_dict(r)
            for r in conn.execute(
                "SELECT * FROM vault_links ORDER BY sort_order ASC, id ASC"
            ).fetchall()
        ]
        folders_raw = [
            row_to_dict(r)
            for r in conn.execute(
                "SELECT * FROM vault_folders ORDER BY slot_index ASC"
            ).fetchall()
        ]
        files_raw = [
            row_to_dict(r)
            for r in conn.execute(
                "SELECT * FROM vault_files ORDER BY uploaded_at DESC, id DESC"
            ).fetchall()
        ]

    files_by_folder: dict[int, List[dict[str, Any]]] = {}
    for f in files_raw:
        files_by_folder.setdefault(int(f["folder_id"]), []).append(f)

    folders = []
    for folder in folders_raw:
        folder["files"] = files_by_folder.get(int(folder["id"]), [])
        folders.append(folder)

    return {
        "links": links,
        "folders": folders,
        "max_files_per_folder": MAX_VAULT_FILES_PER_FOLDER,
        "max_file_size_mb": MAX_VAULT_FILE_BYTES // (1024 * 1024),
    }


def _extract_youtube_video_id(url: str) -> Optional[str]:
    if not url:
        return None
    patterns = [
        r"(?:youtube\.com/watch\?v=|youtu\.be/|youtube\.com/embed/|youtube\.com/shorts/)([A-Za-z0-9_-]{11})",
    ]
    for pat in patterns:
        m = re.search(pat, url)
        if m:
            return m.group(1)
    return None


def _fetch_youtube_channel_banner(url: str) -> str:
    """Best-effort fetch of a YouTube channel's banner image (or avatar og:image fallback)."""
    if not url or "youtube.com" not in url.lower():
        return ""
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            html = resp.read(500_000).decode("utf-8", errors="ignore")

        # 1. Try YouTube channel banner URL inside ytInitialData
        banner_match = re.search(
            r'"imageBannerViewModel":\{"image":\{"sources":\[\{"url":"(https://yt3\.googleusercontent\.com/[^"]+)"',
            html,
        )
        if not banner_match:
            banner_match = re.search(
                r'"banner":\{"thumbnails":\[\{"url":"(https://yt3\.googleusercontent\.com/[^"]+)"',
                html,
            )
        if banner_match:
            return banner_match.group(1).replace("\\u0026", "&")

        # 2. Fallback to og:image (channel avatar)
        og_match = re.search(
            r'<meta\s+property="og:image"\s+content="(https://[^"]+)"', html
        )
        if og_match:
            return og_match.group(1)
    except Exception:
        pass
    return ""


def _resolve_link_image(category: str, url: str, provided_image: str) -> str:
    if provided_image.strip():
        return provided_image.strip()
    if category == "demo":
        vid = _extract_youtube_video_id(url)
        if vid:
            return f"https://img.youtube.com/vi/{vid}/hqdefault.jpg"
    if category == "youtube" and url:
        return _fetch_youtube_channel_banner(url)
    return ""


@app.post("/api/vault/links", status_code=201)
def create_vault_link(payload: VaultLinkCreate) -> dict[str, Any]:
    now = _utc_now_iso()
    resolved_img = _resolve_link_image(payload.category, payload.url.strip(), payload.image_url)
    with get_connection() as conn:
        max_order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS m FROM vault_links"
        ).fetchone()["m"]
        cur = conn.execute(
            """
            INSERT INTO vault_links (label, category, url, notes, image_url, sort_order, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.label.strip(),
                payload.category,
                payload.url.strip(),
                payload.notes.strip(),
                resolved_img,
                int(max_order) + 1,
                now,
            ),
        )
        link_id = cur.lastrowid
        conn.commit()
        row = conn.execute(
            "SELECT * FROM vault_links WHERE id = ?", (link_id,)
        ).fetchone()
    return row_to_dict(row)


@app.patch("/api/vault/links/{link_id}")
def update_vault_link(link_id: int, payload: VaultLinkUpdate) -> dict[str, Any]:
    updates = payload.model_dump(exclude_unset=True)
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT * FROM vault_links WHERE id = ?", (link_id,)
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Vault link not found.")
        if updates:
            for k in ("label", "url", "notes", "image_url"):
                if k in updates and isinstance(updates[k], str):
                    updates[k] = updates[k].strip()

            # Auto-resolve thumbnail/banner if URL changed and no custom image_url was given
            final_cat = updates.get("category", existing["category"])
            final_url = updates.get("url", existing["url"])
            if "url" in updates and not updates.get("image_url"):
                auto_img = _resolve_link_image(final_cat, final_url, "")
                if auto_img:
                    updates["image_url"] = auto_img

            cols = ", ".join(f"{col} = ?" for col in updates.keys())
            conn.execute(
                f"UPDATE vault_links SET {cols} WHERE id = ?",
                list(updates.values()) + [link_id],
            )
            conn.commit()
        row = conn.execute(
            "SELECT * FROM vault_links WHERE id = ?", (link_id,)
        ).fetchone()
    return row_to_dict(row)


@app.post("/api/vault/links/{link_id}/image")
async def upload_vault_link_image(
    link_id: int, file: UploadFile = File(...)
) -> dict[str, Any]:
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT * FROM vault_links WHERE id = ?", (link_id,)
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Vault link not found.")

    orig = file.filename or "image.png"
    ext = Path(orig).suffix.lower()
    if ext not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
        raise HTTPException(status_code=400, detail="Only PNG, JPG, WEBP, or GIF images are allowed.")

    content = await file.read()
    if not content or len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image must be under 10 MB.")

    VAULT_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored = f"linkimg_{link_id}_{uuid.uuid4().hex[:8]}{ext}"
    (VAULT_UPLOAD_DIR / stored).write_bytes(content)
    image_url = f"/api/vault/link-images/{stored}"

    with get_connection() as conn:
        conn.execute(
            "UPDATE vault_links SET image_url = ? WHERE id = ?", (image_url, link_id)
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM vault_links WHERE id = ?", (link_id,)
        ).fetchone()
    return row_to_dict(row)


@app.get("/api/vault/link-images/{filename}")
def get_vault_link_image(filename: str) -> FileResponse:
    safe_name = Path(filename).name
    target = (VAULT_UPLOAD_DIR / safe_name).resolve()
    if target.parent != VAULT_UPLOAD_DIR.resolve() or not target.exists():
        raise HTTPException(status_code=404, detail="Image not found.")
    return FileResponse(path=target)


@app.delete("/api/vault/links/{link_id}", status_code=204, response_class=Response)
def delete_vault_link(link_id: int) -> Response:
    with get_connection() as conn:
        conn.execute("DELETE FROM vault_links WHERE id = ?", (link_id,))
        conn.commit()
    return Response(status_code=204)


@app.patch("/api/vault/folders/{folder_id}")
def update_vault_folder(folder_id: int, payload: VaultFolderUpdate) -> dict[str, Any]:
    updates = payload.model_dump(exclude_unset=True)
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT * FROM vault_folders WHERE id = ?", (folder_id,)
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Vault folder not found.")
        if updates:
            for k in ("name", "description"):
                if k in updates and isinstance(updates[k], str):
                    updates[k] = updates[k].strip()
            cols = ", ".join(f"{col} = ?" for col in updates.keys())
            conn.execute(
                f"UPDATE vault_folders SET {cols} WHERE id = ?",
                list(updates.values()) + [folder_id],
            )
            conn.commit()
        folder = row_to_dict(
            conn.execute("SELECT * FROM vault_folders WHERE id = ?", (folder_id,)).fetchone()
        )
        folder["files"] = [
            row_to_dict(r)
            for r in conn.execute(
                "SELECT * FROM vault_files WHERE folder_id = ? ORDER BY uploaded_at DESC, id DESC",
                (folder_id,),
            ).fetchall()
        ]
    return folder


@app.post("/api/vault/folders/{folder_id}/files", status_code=201)
async def upload_vault_file(
    folder_id: int, file: UploadFile = File(...)
) -> dict[str, Any]:
    with get_connection() as conn:
        folder = conn.execute(
            "SELECT * FROM vault_folders WHERE id = ?", (folder_id,)
        ).fetchone()
        if folder is None:
            raise HTTPException(status_code=404, detail="Vault folder not found.")
        count = conn.execute(
            "SELECT COUNT(*) AS cnt FROM vault_files WHERE folder_id = ?", (folder_id,)
        ).fetchone()["cnt"]
        if int(count) >= MAX_VAULT_FILES_PER_FOLDER:
            raise HTTPException(
                status_code=400,
                detail=f"This vault card already has {MAX_VAULT_FILES_PER_FOLDER} items (maximum).",
            )

    original_name = file.filename or "file"
    ext = Path(original_name).suffix.lower()
    content_type = (file.content_type or "").lower()

    if ext == ".pdf" or content_type == "application/pdf":
        item_type = "pdf"
        mime_type = "application/pdf"
        if not ext:
            original_name = f"{original_name}.pdf"
            ext = ".pdf"
    elif ext in ALLOWED_IMAGE_MIMES or content_type.startswith("image/"):
        item_type = "image"
        if ext in ALLOWED_IMAGE_MIMES:
            mime_type = ALLOWED_IMAGE_MIMES[ext]
        else:
            mime_type = content_type if content_type.startswith("image/") else "image/png"
            ext = ".png"
            if not Path(original_name).suffix:
                original_name = f"{original_name}.png"
    else:
        raise HTTPException(
            status_code=400,
            detail="Only PDFs and images (PNG, JPG, WEBP, GIF) are supported.",
        )

    VAULT_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    safe_base = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(original_name).name).strip("._")[:100] or f"file{ext}"
    if not safe_base.lower().endswith(ext):
        safe_base = f"{safe_base}{ext}"
    stored_name = f"v{folder_id}_{uuid.uuid4().hex[:10]}_{safe_base}"
    target_path = VAULT_UPLOAD_DIR / stored_name

    # Stream file in 1 MB chunks to handle large files cleanly up to 100 MB
    total_bytes = 0
    first_chunk_checked = False
    try:
        with target_path.open("wb") as out_f:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                if not first_chunk_checked:
                    first_chunk_checked = True
                    if item_type == "pdf" and not chunk[:5].startswith(b"%PDF-"):
                        raise HTTPException(
                            status_code=400, detail="File is not a valid PDF document."
                        )
                total_bytes += len(chunk)
                if total_bytes > MAX_VAULT_FILE_BYTES:
                    raise HTTPException(
                        status_code=400,
                        detail=f"File exceeds {MAX_VAULT_FILE_BYTES // (1024 * 1024)} MB limit.",
                    )
                out_f.write(chunk)
    except HTTPException:
        _delete_vault_file_disk(stored_name)
        raise

    if total_bytes == 0:
        _delete_vault_file_disk(stored_name)
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    now = _utc_now_iso()
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO vault_files (
                folder_id, stored_filename, original_name, file_size_bytes,
                item_type, mime_type, link_url, uploaded_at
            ) VALUES (?, ?, ?, ?, ?, ?, '', ?)
            """,
            (folder_id, stored_name, original_name, total_bytes, item_type, mime_type, now),
        )
        file_id = cur.lastrowid
        conn.commit()
        row = conn.execute(
            "SELECT * FROM vault_files WHERE id = ?", (file_id,)
        ).fetchone()
    return row_to_dict(row)


@app.post("/api/vault/folders/{folder_id}/links", status_code=201)
def add_vault_folder_link(
    folder_id: int, payload: VaultFolderLinkCreate
) -> dict[str, Any]:
    url = payload.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL cannot be empty.")
    if not re.match(r"^https?://", url, re.IGNORECASE):
        url = f"https://{url}"
    title = payload.title.strip() or url

    with get_connection() as conn:
        folder = conn.execute(
            "SELECT id FROM vault_folders WHERE id = ?", (folder_id,)
        ).fetchone()
        if folder is None:
            raise HTTPException(status_code=404, detail="Vault folder not found.")
        count = conn.execute(
            "SELECT COUNT(*) AS cnt FROM vault_files WHERE folder_id = ?", (folder_id,)
        ).fetchone()["cnt"]
        if int(count) >= MAX_VAULT_FILES_PER_FOLDER:
            raise HTTPException(
                status_code=400,
                detail=f"This vault card already has {MAX_VAULT_FILES_PER_FOLDER} items (maximum).",
            )
        now = _utc_now_iso()
        cur = conn.execute(
            """
            INSERT INTO vault_files (
                folder_id, stored_filename, original_name, file_size_bytes,
                item_type, mime_type, link_url, uploaded_at
            ) VALUES (?, '', ?, 0, 'link', 'text/uri-list', ?, ?)
            """,
            (folder_id, title, url, now),
        )
        file_id = cur.lastrowid
        conn.commit()
        row = conn.execute(
            "SELECT * FROM vault_files WHERE id = ?", (file_id,)
        ).fetchone()
    return row_to_dict(row)


@app.get("/api/vault/files/{file_id}")
def get_vault_file(file_id: int, download: bool = Query(default=False)) -> FileResponse:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM vault_files WHERE id = ?", (file_id,)
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Vault file not found.")
    item = row_to_dict(row)
    if not item.get("stored_filename"):
        raise HTTPException(status_code=400, detail="This vault item is a link, not a file.")
    target_path = (VAULT_UPLOAD_DIR / item["stored_filename"]).resolve()
    if target_path.parent != VAULT_UPLOAD_DIR.resolve() or not target_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk.")
    disposition = "attachment" if download else "inline"
    mime = item.get("mime_type") or "application/pdf"
    return FileResponse(
        path=target_path,
        media_type=mime,
        headers={"Content-Disposition": f'{disposition}; filename="{item["original_name"]}"'},
    )


@app.delete("/api/vault/files/{file_id}", status_code=204, response_class=Response)
def delete_vault_file(file_id: int) -> Response:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT stored_filename FROM vault_files WHERE id = ?", (file_id,)
        ).fetchone()
        if row is not None:
            _delete_vault_file_disk(row["stored_filename"])
            conn.execute("DELETE FROM vault_files WHERE id = ?", (file_id,))
            conn.commit()
    return Response(status_code=204)


# Serve built frontend in production / single-process launch
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        candidate = (FRONTEND_DIST / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(FRONTEND_DIST.resolve())):
            return FileResponse(candidate)
        return FileResponse(
            FRONTEND_DIST / "index.html",
            headers={"Cache-Control": "no-store"},
        )
