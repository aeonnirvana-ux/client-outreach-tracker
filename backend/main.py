from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import re
import secrets
import tempfile
import urllib.request
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, List, Optional

from fastapi import FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from auth import (
    OWNER_EMAIL,
    SESSION_COOKIE_NAME,
    check_login_rate_limit,
    clear_login_failures,
    clear_session_cookie,
    create_session,
    get_stored_password_hash,
    hash_password,
    record_login_failure,
    revoke_all_sessions,
    revoke_session,
    save_password_hash,
    set_session_cookie,
    validate_session_token,
    verify_password,
)
from backup import (
    BACKUP_PREFIX,
    build_backup_snapshot,
    daily_backup_loop,
    run_cloud_backup,
)
from database import (
    PROJECT_ROOT,
    USE_POSTGRES,
    get_db,
    init_db,
)
from gmail_sync import build_apps_script
from schemas import (
    AuthPasswordRequest,
    BatchCreate,
    BatchOut,
    BatchUpdate,
    BulkDeleteRequest,
    BulkMoveRequest,
    BulkUpdateRequest,
    ClientCreate,
    ClientOut,
    ClientUpdate,
    EmailVerificationUpdate,
    GmailSyncPayload,
    VaultFolderLinkCreate,
    VaultFolderUpdate,
    VaultLinkCreate,
    VaultLinkUpdate,
)
from sheets_export import build_styled_sheets_workbook
from storage import (
    USE_S3,
    delete_object,
    get_object_bytes,
    list_objects,
    migrate_local_uploads_to_s3,
    put_object_bytes,
    put_object_file,
)

app = FastAPI(title="Client Outreach & Deal Tracker", version="2.0.0")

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

PUBLIC_API_PATHS = {
    "/api/health",
    "/api/auth/status",
    "/api/auth/setup",
    "/api/auth/login",
    "/api/gmail/targets",
    "/api/gmail/sync",
    "/api/bridge/sync",
}


@app.middleware("http")
async def auth_and_security_headers_middleware(request: Request, call_next):
    path = request.url.path

    # Protect all /api/* routes except explicit public/token-verified routes
    if path.startswith("/api/") and request.method != "OPTIONS" and path not in PUBLIC_API_PATHS:
        token = request.cookies.get(SESSION_COOKIE_NAME)
        if not validate_session_token(token):
            detail = (
                "Initial password setup required"
                if get_stored_password_hash() is None
                else "Authentication required"
            )
            resp = JSONResponse(status_code=401, content={"detail": detail})
            _apply_security_headers(resp, request)
            return resp

    response = await call_next(request)
    _apply_security_headers(response, request)
    return response


def _apply_security_headers(response: Response, request: Request) -> None:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    is_https = (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "").lower() == "https"
    )
    if is_https:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"


AWAITING_STATUSES = {"Sent", "Followed Up", "Proposal Sent"}
PROTECTED_DEAL_STATUSES = {"Demo Booked", "Proposal Sent", "Accepted", "Declined"}

_backup_task: Optional[asyncio.Task] = None


@app.on_event("startup")
async def on_startup() -> None:
    global _backup_task
    init_db()
    # Ensure any existing in-app drafted emails have status='Drafted' across the app
    try:
        with get_db() as db:
            db.execute(
                """
                UPDATE clients
                SET status = 'Drafted', updated_at = ?
                WHERE status = 'Client Logged'
                  AND (
                    TRIM(COALESCE(email_draft_subject, '')) != ''
                    OR TRIM(COALESCE(email_draft_body, '')) != ''
                  )
                """,
                (_utc_now_iso(),),
            )
            db.commit()
    except Exception as exc:
        print(f"[Startup] In-app draft status sync warning: {exc}")
    # Seed private company profile once from Railway env var if not yet in DB
    try:
        seed_profile = os.environ.get("INITIAL_COMPANY_PROFILE_JSON", "").strip()
        if seed_profile:
            with get_db() as db:
                existing_prof = _get_setting(db, "company_profile_json")
                if not existing_prof:
                    json.loads(seed_profile)  # validate JSON
                    _set_setting(db, "company_profile_json", seed_profile)
                    db.commit()
    except Exception as exc:
        print(f"[Startup] Company profile seed warning: {exc}")
    try:
        migrate_local_uploads_to_s3()
    except Exception as exc:
        print(f"[Startup] S3 migration warning: {exc}")
    if _backup_task is None or _backup_task.done():
        _backup_task = asyncio.create_task(daily_backup_loop())


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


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
    delete_object(f"clients/{Path(filename).name}")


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


def _get_default_batch_id(db) -> int:
    row = db.fetchone("SELECT id FROM batches ORDER BY id ASC LIMIT 1")
    if row is not None:
        return int(row["id"])
    return db.insert_returning_id(
        "INSERT INTO batches (name, created_at) VALUES (?, ?)",
        ("Batch 1", _utc_now_iso()),
    )


def _get_client_or_404(client_id: int) -> dict[str, Any]:
    with get_db() as db:
        row = db.fetchone(f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,))
    if row is None:
        raise HTTPException(status_code=404, detail="Client not found")
    return row


def _get_batch_or_404(batch_id: int) -> dict[str, Any]:
    with get_db() as db:
        row = db.fetchone(
            """
            SELECT b.*, COUNT(c.id) AS client_count
            FROM batches b
            LEFT JOIN clients c ON c.batch_id = b.id
            WHERE b.id = ?
            GROUP BY b.id
            """,
            (batch_id,),
        )
    if row is None:
        raise HTTPException(status_code=404, detail="Batch not found")
    return row


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {
        "status": "ok",
        "db": "postgresql" if USE_POSTGRES else "sqlite",
        "storage": "s3" if USE_S3 else "local",
    }


# ── Authentication API (Log In Once, Stay Logged In 365 Days) ────────────────

@app.get("/api/auth/status")
def auth_status(request: Request) -> dict[str, Any]:
    pw_hash = get_stored_password_hash()
    needs_setup = pw_hash is None
    token = request.cookies.get(SESSION_COOKIE_NAME)
    authenticated = False if needs_setup else validate_session_token(token)
    return {
        "needs_setup": needs_setup,
        "authenticated": authenticated,
        "email": OWNER_EMAIL,
        "db_engine": "PostgreSQL" if USE_POSTGRES else "SQLite",
        "storage_engine": "Cloud Storage (S3)" if USE_S3 else "Local Disk",
    }


@app.post("/api/auth/setup")
def auth_setup(payload: AuthPasswordRequest, request: Request, response: Response) -> dict[str, Any]:
    if get_stored_password_hash() is not None:
        raise HTTPException(
            status_code=403,
            detail="Password is already configured. Please sign in instead.",
        )
    password = payload.password.strip()
    if len(password) < 6:
        raise HTTPException(
            status_code=400, detail="Please choose a password of at least 6 characters."
        )
    save_password_hash(hash_password(password))
    raw_token = create_session(request.headers.get("user-agent", ""))
    set_session_cookie(response, raw_token, request)
    return {"ok": True, "authenticated": True, "email": OWNER_EMAIL}


@app.post("/api/auth/login")
def auth_login(payload: AuthPasswordRequest, request: Request, response: Response) -> dict[str, Any]:
    ip = _client_ip(request)
    check_login_rate_limit(ip)
    pw_hash = get_stored_password_hash()
    if pw_hash is None:
        raise HTTPException(
            status_code=400,
            detail="No password set yet. Complete initial password setup first.",
        )
    if not verify_password(payload.password, pw_hash):
        record_login_failure(ip)
        raise HTTPException(status_code=401, detail="Incorrect password. Please try again.")

    clear_login_failures(ip)
    raw_token = create_session(request.headers.get("user-agent", ""))
    set_session_cookie(response, raw_token, request)
    return {"ok": True, "authenticated": True, "email": OWNER_EMAIL}


@app.post("/api/auth/logout")
def auth_logout(request: Request, response: Response) -> dict[str, Any]:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    revoke_session(token)
    clear_session_cookie(response)
    return {"ok": True}


@app.post("/api/auth/logout-all")
def auth_logout_all(response: Response) -> dict[str, Any]:
    revoke_all_sessions()
    clear_session_cookie(response)
    return {"ok": True}


# ── Official Company Profile API (Private, Auth-Protected) ───────────────────

DEFAULT_COMPANY_PROFILE: dict[str, Any] = {
    "enterprise_name": "AEON NIRVANA",
    "udyam_number": "",
    "enterprise_type": "Micro",
    "classification_year": "2026-27",
    "classification_date": "",
    "organisation_type": "Proprietary",
    "major_activity": "Services",
    "owner_name": "",
    "pan": "",
    "gstin": "No",
    "social_category": "",
    "gender": "",
    "specially_abled": "No",
    "date_of_incorporation": "",
    "date_of_commencement": "",
    "date_of_registration": "",
    "unit_name": "",
    "address_flat": "",
    "address_building": "",
    "address_block": "",
    "address_road": "",
    "address_city": "",
    "address_district": "",
    "address_state": "",
    "address_pin": "",
    "mobile": "",
    "email": "aeon@aeonnirvana.com",
    "bank_name": "",
    "bank_ifsc": "",
    "bank_account": "",
    "employees_male": 1,
    "employees_female": 0,
    "employees_other": 0,
    "dic": "",
    "msme_dfo": "",
    "nic_codes": [],
    "notes": "",
}


@app.get("/api/company-profile")
def get_company_profile() -> dict[str, Any]:
    with get_db() as db:
        raw = _get_setting(db, "company_profile_json")
        cert_name = _get_setting(db, "company_cert_original_name") or None
        cert_stored = _get_setting(db, "company_cert_stored_name") or None
        cert_uploaded_at = _get_setting(db, "company_cert_uploaded_at") or None

    data = dict(DEFAULT_COMPANY_PROFILE)
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                data.update(parsed)
        except Exception:
            pass

    return {
        "profile": data,
        "certificate": {
            "has_file": bool(cert_stored),
            "original_name": cert_name,
            "uploaded_at": cert_uploaded_at,
        },
    }


@app.put("/api/company-profile")
def save_company_profile(payload: dict[str, Any]) -> dict[str, Any]:
    data = dict(DEFAULT_COMPANY_PROFILE)
    if isinstance(payload, dict):
        data.update(payload)
    with get_db() as db:
        _set_setting(db, "company_profile_json", json.dumps(data, ensure_ascii=False))
        db.commit()
    return get_company_profile()


@app.post("/api/company-profile/certificate")
async def upload_company_certificate(file: UploadFile = File(...)) -> dict[str, Any]:
    original_name = file.filename or "Udyam_Registration_Certificate.pdf"
    if not original_name.lower().endswith(".pdf") and file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="PDF exceeds 25 MB limit.")
    if not content[:5].startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="File is not a valid PDF document.")

    stored = f"company_udyam_{uuid.uuid4().hex[:8]}.pdf"
    put_object_bytes(f"company/{stored}", content, content_type="application/pdf")

    now = _utc_now_iso()
    with get_db() as db:
        old_stored = _get_setting(db, "company_cert_stored_name")
        if old_stored:
            delete_object(f"company/{Path(old_stored).name}")
        _set_setting(db, "company_cert_stored_name", stored)
        _set_setting(db, "company_cert_original_name", original_name)
        _set_setting(db, "company_cert_uploaded_at", now)
        db.commit()
    return get_company_profile()


@app.get("/api/company-profile/certificate")
def get_company_certificate(download: bool = Query(default=False)) -> Response:
    with get_db() as db:
        stored = _get_setting(db, "company_cert_stored_name")
        original = _get_setting(db, "company_cert_original_name") or "Udyam_Certificate.pdf"
    if not stored:
        raise HTTPException(status_code=404, detail="No certificate uploaded yet.")
    result = get_object_bytes(f"company/{Path(stored).name}")
    if result is None:
        raise HTTPException(status_code=404, detail="Certificate file not found in storage.")
    data, _ = result
    disposition = "attachment" if download else "inline"
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="{original}"'},
    )


@app.delete("/api/company-profile/certificate")
def delete_company_certificate() -> dict[str, Any]:
    with get_db() as db:
        stored = _get_setting(db, "company_cert_stored_name")
        if stored:
            delete_object(f"company/{Path(stored).name}")
        _set_setting(db, "company_cert_stored_name", "")
        _set_setting(db, "company_cert_original_name", "")
        _set_setting(db, "company_cert_uploaded_at", "")
        db.commit()
    return get_company_profile()


# ── Backups API ──────────────────────────────────────────────────────────────

@app.get("/api/backup/status")
def get_backup_status() -> dict[str, Any]:
    with get_db() as db:
        last_backup = _get_setting(db, "last_backup_at") or None
        clients_count = db.fetchone("SELECT COUNT(*) AS cnt FROM clients")
        batches_count = db.fetchone("SELECT COUNT(*) AS cnt FROM batches")
    cloud_backups = list_objects(BACKUP_PREFIX)[:10] if USE_S3 else []
    return {
        "db_engine": "PostgreSQL" if USE_POSTGRES else "SQLite",
        "storage_engine": "Cloud Storage (S3)" if USE_S3 else "Local Disk",
        "s3_enabled": USE_S3,
        "last_backup_at": last_backup,
        "clients_count": int(clients_count["cnt"]) if clients_count else 0,
        "batches_count": int(batches_count["cnt"]) if batches_count else 0,
        "cloud_backups": cloud_backups,
    }


@app.post("/api/backup/run")
def trigger_cloud_backup() -> dict[str, Any]:
    return run_cloud_backup()


@app.get("/api/backup/download")
def download_full_backup() -> Response:
    snapshot = build_backup_snapshot()
    raw = json.dumps(snapshot, ensure_ascii=False, indent=2).encode("utf-8")
    filename = f"outreach_backup_{date.today().isoformat()}.json"
    return Response(
        content=raw,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ── Client Review Portal Read-Only Bridge API ────────────────────────────────

@app.get("/api/bridge/sync")
def portal_bridge_sync(
    x_portal_bridge_token: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    expected = os.environ.get("PORTAL_BRIDGE_TOKEN", "").strip()
    if (
        not expected
        or not x_portal_bridge_token
        or not secrets.compare_digest(x_portal_bridge_token.strip(), expected)
    ):
        raise HTTPException(status_code=401, detail="Invalid portal bridge token.")

    with get_db() as db:
        accepted = db.fetchall(
            f"{CLIENT_SELECT_SQL} WHERE c.status = 'Accepted' AND COALESCE(c.is_archived, 0) = 0 ORDER BY c.updated_at DESC, c.id DESC"
        )
        prof_json = _get_setting(db, "company_profile_json")
        cert_stored = _get_setting(db, "company_cert_stored_name")
        cert_orig = _get_setting(db, "company_cert_original_name")
        cert_up = _get_setting(db, "company_cert_uploaded_at")
        pw_hash = _get_setting(db, "auth_password_hash")

    return {
        "accepted_clients": accepted,
        "company_profile_json": prof_json,
        "company_cert_stored_name": cert_stored,
        "company_cert_original_name": cert_orig,
        "company_cert_uploaded_at": cert_up,
        "auth_password_hash": pw_hash,
    }


# ── Gmail Auto-Sync API ──────────────────────────────────────────────────────

def _get_setting(db, key: str, default: str = "") -> str:
    row = db.fetchone("SELECT value FROM app_settings WHERE key = ?", (key,))
    return str(row["value"]) if row is not None and row.get("value") is not None else default


def _set_setting(db, key: str, value: str) -> None:
    db.execute(
        """
        INSERT INTO app_settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (key, value),
    )


def _verify_sync_token(x_sync_token: Optional[str]) -> None:
    with get_db() as db:
        expected = _get_setting(db, "gmail_sync_token")
    if not expected or not x_sync_token or x_sync_token != expected:
        raise HTTPException(status_code=401, detail="Invalid Gmail sync token.")


@app.get("/api/gmail/config")
def get_gmail_sync_config(request: Request) -> dict[str, Any]:
    with get_db() as db:
        token = _get_setting(db, "gmail_sync_token")
        last_sync_at = _get_setting(db, "gmail_last_sync_at") or None
        last_sync_summary = _get_setting(db, "gmail_last_sync_summary") or None

    base_url = str(request.base_url).rstrip("/")
    if "up.railway.app" in base_url and base_url.startswith("http://"):
        base_url = "https://" + base_url[len("http://"):]

    return {
        "gmail_account": OWNER_EMAIL,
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
    with get_db() as db:
        rows = db.fetchall(
            """
            SELECT id, company_name, client_name, client_email, status
            FROM clients
            WHERE client_email IS NOT NULL AND TRIM(client_email) != ''
            ORDER BY id ASC
            """
        )
    return rows


@app.post("/api/gmail/sync")
def apply_gmail_sync(
    payload: GmailSyncPayload,
    x_sync_token: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    _verify_sync_token(x_sync_token)
    now = _utc_now_iso()
    counts = {"replied": 0, "sent": 0, "scheduled": 0, "drafted": 0, "updated": 0}

    with get_db() as db:
        for item in payload.items:
            row = db.fetchone(
                "SELECT id, status, date_sent FROM clients WHERE id = ?",
                (item.client_id,),
            )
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
                db.execute(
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
        _set_setting(db, "gmail_last_sync_at", now)
        _set_setting(db, "gmail_last_sync_summary", summary)
        db.commit()

    return {"ok": True, "synced_at": now, "summary": summary, **counts}


@app.get("/api/email-verifications")
def list_email_verifications() -> dict[str, str]:
    with get_db() as db:
        rows = db.fetchall("SELECT email, status FROM email_verifications")
    return {row["email"]: row["status"] for row in rows}


@app.patch("/api/email-verifications")
def update_email_verifications(payload: EmailVerificationUpdate) -> dict[str, str]:
    changes: dict[str, str] = {}
    for status, emails in payload.model_dump().items():
        for raw in emails:
            email = raw.strip().lower()
            if len(email) > 254 or not re.fullmatch(r"[^@,;<>\s]+@[^@,;<>\s.]+(?:\.[^@,;<>\s.]+)+", email):
                raise HTTPException(422, f"Check the email address: {raw[:80]}")
            if changes.setdefault(email, status) != status:
                raise HTTPException(422, f"Choose only one status for {email}.")

    with get_db() as db:
        db.executemany(
            """INSERT INTO email_verifications (email, status) VALUES (?, ?)
               ON CONFLICT(email) DO UPDATE SET status = excluded.status""",
            [(email, status) for email, status in changes.items() if status != "clear"],
        )
        db.executemany(
            "DELETE FROM email_verifications WHERE email = ?",
            [(email,) for email, status in changes.items() if status == "clear"],
        )
        db.commit()
    return list_email_verifications()


# ── Batches API ──────────────────────────────────────────────────────────────

@app.get("/api/batches", response_model=List[BatchOut])
def list_batches() -> List[dict[str, Any]]:
    with get_db() as db:
        rows = db.fetchall(
            """
            SELECT b.*, COUNT(c.id) AS client_count
            FROM batches b
            LEFT JOIN clients c ON c.batch_id = b.id
            GROUP BY b.id
            ORDER BY b.id ASC
            """
        )
    return rows


@app.post("/api/batches", response_model=BatchOut, status_code=201)
def create_batch(payload: BatchCreate) -> dict[str, Any]:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Batch name cannot be empty.")
    now = _utc_now_iso()
    with get_db() as db:
        existing = db.fetchone(
            "SELECT id FROM batches WHERE LOWER(name) = LOWER(?)", (name,)
        )
        if existing is not None:
            raise HTTPException(
                status_code=409, detail=f'A batch named "{name}" already exists.'
            )
        batch_id = db.insert_returning_id(
            "INSERT INTO batches (name, created_at) VALUES (?, ?)", (name, now)
        )
        db.commit()
    return _get_batch_or_404(int(batch_id))


@app.patch("/api/batches/{batch_id}", response_model=BatchOut)
def update_batch(batch_id: int, payload: BatchUpdate) -> dict[str, Any]:
    _get_batch_or_404(batch_id)
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Batch name cannot be empty.")
    with get_db() as db:
        conflict = db.fetchone(
            "SELECT id FROM batches WHERE LOWER(name) = LOWER(?) AND id != ?",
            (name, batch_id),
        )
        if conflict is not None:
            raise HTTPException(
                status_code=409, detail=f'A batch named "{name}" already exists.'
            )
        db.execute("UPDATE batches SET name = ? WHERE id = ?", (name, batch_id))
        db.commit()
    return _get_batch_or_404(batch_id)


@app.delete("/api/batches/{batch_id}", status_code=204, response_class=Response)
def delete_batch(batch_id: int) -> Response:
    _get_batch_or_404(batch_id)
    with get_db() as db:
        others = db.fetchall(
            "SELECT id FROM batches WHERE id != ? ORDER BY id ASC", (batch_id,)
        )
        if not others:
            raise HTTPException(
                status_code=400,
                detail="Cannot delete the only remaining batch. Create another batch first.",
            )
        fallback_id = int(others[0]["id"])
        db.execute(
            "UPDATE clients SET batch_id = ?, updated_at = ? WHERE batch_id = ?",
            (fallback_id, _utc_now_iso(), batch_id),
        )
        db.execute("DELETE FROM batches WHERE id = ?", (batch_id,))
        db.commit()
    return Response(status_code=204)


# ── Clients API ──────────────────────────────────────────────────────────────

def _auto_promote_due_scheduled_emails(
    db, tz_offset_minutes: Optional[int] = None
) -> None:
    """Promote clients with status='Scheduled' to 'Sent' once their scheduled date & time hits."""
    offset_mins = 330 if tz_offset_minutes is None else tz_offset_minutes
    local_tz = timezone(timedelta(minutes=offset_mins))
    now_local = datetime.now(local_tz).replace(tzinfo=None)
    now_utc = _utc_now_iso()

    rows = db.fetchall(
        """
        SELECT id, scheduled_email_date, scheduled_email_time
        FROM clients
        WHERE status = 'Scheduled'
          AND scheduled_email_date IS NOT NULL
          AND TRIM(scheduled_email_date) != ''
        """
    )

    changed = False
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
            db.execute(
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
            changed = True

    # Also promote scheduled follow-ups (Primary or Secondary) to Sent once date & time hits
    fu_rows = db.fetchall(
        """
        SELECT id, status, followup_scheduled_date, followup_scheduled_time
        FROM clients
        WHERE followup_status = 'Scheduled'
          AND followup_scheduled_date IS NOT NULL
          AND TRIM(followup_scheduled_date) != ''
        """
    )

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
            terminal_statuses = {"Replied", "Demo Booked", "Proposal Sent", "Accepted", "Declined"}
            new_status = r["status"] if r["status"] in terminal_statuses else "Followed Up"
            db.execute(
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
            changed = True

    if changed:
        db.commit()


@app.get("/api/clients", response_model=List[ClientOut])
def list_clients(
    tz_offset: Optional[int] = Query(default=None),
) -> List[dict[str, Any]]:
    with get_db() as db:
        _auto_promote_due_scheduled_emails(db, tz_offset)
        rows = db.fetchall(f"{CLIENT_SELECT_SQL} ORDER BY c.date_sent DESC, c.id DESC")
    return rows


@app.post("/api/clients", response_model=ClientOut, status_code=201)
def create_client(payload: ClientCreate) -> dict[str, Any]:
    now = _utc_now_iso()
    with get_db() as db:
        target_batch_id = payload.batch_id
        if target_batch_id is not None:
            b = db.fetchone("SELECT id FROM batches WHERE id = ?", (target_batch_id,))
            if b is None:
                raise HTTPException(status_code=400, detail="Selected batch not found.")
        else:
            target_batch_id = _get_default_batch_id(db)

        client_id = db.insert_returning_id(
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
        db.commit()
        row = db.fetchone(f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,))
    return row  # type: ignore


@app.post("/api/clients/bulk-move", response_model=List[ClientOut])
def bulk_move_clients(payload: BulkMoveRequest) -> List[dict[str, Any]]:
    _get_batch_or_404(payload.target_batch_id)
    now = _utc_now_iso()
    placeholders = ",".join("?" for _ in payload.client_ids)
    with get_db() as db:
        db.execute(
            f"UPDATE clients SET batch_id = ?, updated_at = ? WHERE id IN ({placeholders})",
            [payload.target_batch_id, now, *payload.client_ids],
        )
        db.commit()
        rows = db.fetchall(
            f"{CLIENT_SELECT_SQL} WHERE c.id IN ({placeholders})",
            payload.client_ids,
        )
    return rows


@app.post("/api/clients/bulk-delete", status_code=204, response_class=Response)
def bulk_delete_clients(payload: BulkDeleteRequest) -> Response:
    placeholders = ",".join("?" for _ in payload.client_ids)
    with get_db() as db:
        rows = db.fetchall(
            f"SELECT pdf_filename FROM clients WHERE id IN ({placeholders})",
            payload.client_ids,
        )
        for r in rows:
            _delete_pdf_file(r["pdf_filename"])
        db.execute(
            f"DELETE FROM clients WHERE id IN ({placeholders})",
            payload.client_ids,
        )
        db.commit()
    return Response(status_code=204)


@app.post("/api/clients/bulk-update", response_model=List[ClientOut])
def bulk_update_clients(payload: BulkUpdateRequest) -> List[dict[str, Any]]:
    now = _utc_now_iso()
    updated_ids: List[int] = []
    with get_db() as db:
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

            if "is_archived" in updates:
                is_arch = bool(updates["is_archived"])
                updates["is_archived"] = 1 if is_arch else 0
                updates["archived_at"] = now if is_arch else None

            updates["updated_at"] = now
            columns = ", ".join(f"{col} = ?" for col in updates.keys())
            values = list(updates.values()) + [item.id]
            db.execute(f"UPDATE clients SET {columns} WHERE id = ?", values)
            updated_ids.append(item.id)

        db.commit()
        if not updated_ids:
            return []
        placeholders = ",".join("?" for _ in updated_ids)
        rows = db.fetchall(
            f"{CLIENT_SELECT_SQL} WHERE c.id IN ({placeholders})",
            updated_ids,
        )
    return rows


@app.get("/api/clients/{client_id}", response_model=ClientOut)
def get_client(client_id: int) -> dict[str, Any]:
    return _get_client_or_404(client_id)


@app.patch("/api/clients/{client_id}", response_model=ClientOut)
def update_client(client_id: int, payload: ClientUpdate) -> dict[str, Any]:
    existing = _get_client_or_404(client_id)
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return existing

    # When status is manually flipped to "Followed Up", sync follow-up tracking across the whole app
    if updates.get("status") == "Followed Up":
        if "followup_stage" not in updates and not (existing.get("followup_stage") or ""):
            updates["followup_stage"] = "primary"
        if "followup_status" not in updates:
            updates["followup_status"] = "Sent"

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

    with get_db() as db:
        db.execute(f"UPDATE clients SET {columns} WHERE id = ?", values)
        db.commit()
        row = db.fetchone(f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,))
    return row  # type: ignore


@app.delete("/api/clients/{client_id}", status_code=204, response_class=Response)
def delete_client(client_id: int) -> Response:
    existing = _get_client_or_404(client_id)
    _delete_pdf_file(existing.get("pdf_filename"))
    with get_db() as db:
        db.execute("DELETE FROM clients WHERE id = ?", (client_id,))
        db.commit()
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

    put_object_bytes(f"clients/{stored_name}", content, content_type="application/pdf")

    # Remove old PDF after writing new one
    _delete_pdf_file(existing.get("pdf_filename"))

    now = _utc_now_iso()
    with get_db() as db:
        db.execute(
            """
            UPDATE clients
            SET pdf_filename = ?, pdf_original_name = ?, pdf_uploaded_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (stored_name, original_name, now, now, client_id),
        )
        db.commit()
        row = db.fetchone(f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,))
    return row  # type: ignore


@app.get("/api/clients/{client_id}/pdf")
def get_client_pdf(client_id: int, download: bool = Query(default=False)) -> Response:
    existing = _get_client_or_404(client_id)
    pdf_filename = existing.get("pdf_filename")
    if not pdf_filename:
        raise HTTPException(status_code=404, detail="No PDF attached to this client.")

    result = get_object_bytes(f"clients/{Path(pdf_filename).name}")
    if result is None:
        raise HTTPException(status_code=404, detail="PDF file not found in storage.")
    data, _ = result

    display_name = existing.get("pdf_original_name") or pdf_filename
    disposition = "attachment" if download else "inline"
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="{display_name}"'},
    )


@app.delete("/api/clients/{client_id}/pdf", response_model=ClientOut)
def delete_client_pdf(client_id: int) -> dict[str, Any]:
    existing = _get_client_or_404(client_id)
    _delete_pdf_file(existing.get("pdf_filename"))
    now = _utc_now_iso()
    with get_db() as db:
        db.execute(
            """
            UPDATE clients
            SET pdf_filename = NULL, pdf_original_name = NULL, pdf_uploaded_at = NULL, updated_at = ?
            WHERE id = ?
            """,
            (now, client_id),
        )
        db.commit()
        row = db.fetchone(f"{CLIENT_SELECT_SQL} WHERE c.id = ?", (client_id,))
    return row  # type: ignore


@app.get("/api/export/csv")
def export_clients_csv() -> StreamingResponse:
    with get_db() as db:
        rows = db.fetchall(f"{CLIENT_SELECT_SQL} ORDER BY c.date_sent DESC, c.id DESC")

    buffer = io.StringIO()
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

    for item in rows:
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
    with get_db() as db:
        clients = db.fetchall("SELECT * FROM clients ORDER BY date_sent DESC, id DESC")
    xlsx_bytes = build_styled_sheets_workbook(clients, _compute_days_without_reply)
    filename = f"Client_Outreach_Tracker_{date.today().isoformat()}.xlsx"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ── Vault API (Profiles/Links + 9 Document Vault Cards) ──────────────────────

MAX_VAULT_FILES_PER_FOLDER = 30
MAX_VAULT_FILE_BYTES = 100 * 1024 * 1024  # 100 MB per file

ALLOWED_IMAGE_MIMES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def _delete_vault_file_storage(stored_filename: Optional[str]) -> None:
    if not stored_filename:
        return
    delete_object(f"vault/{Path(stored_filename).name}")


@app.get("/api/vault")
def get_vault() -> dict[str, Any]:
    with get_db() as db:
        links = db.fetchall("SELECT * FROM vault_links ORDER BY sort_order ASC, id ASC")
        folders_raw = db.fetchall("SELECT * FROM vault_folders ORDER BY slot_index ASC")
        files_raw = db.fetchall("SELECT * FROM vault_files ORDER BY uploaded_at DESC, id DESC")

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
    with get_db() as db:
        max_row = db.fetchone("SELECT COALESCE(MAX(sort_order), 0) AS m FROM vault_links")
        max_order = int(max_row["m"]) if max_row else 0
        link_id = db.insert_returning_id(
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
                max_order + 1,
                now,
            ),
        )
        db.commit()
        row = db.fetchone("SELECT * FROM vault_links WHERE id = ?", (link_id,))
    return row  # type: ignore


@app.patch("/api/vault/links/{link_id}")
def update_vault_link(link_id: int, payload: VaultLinkUpdate) -> dict[str, Any]:
    updates = payload.model_dump(exclude_unset=True)
    with get_db() as db:
        existing = db.fetchone("SELECT * FROM vault_links WHERE id = ?", (link_id,))
        if existing is None:
            raise HTTPException(status_code=404, detail="Vault link not found.")
        if updates:
            for k in ("label", "url", "notes", "image_url"):
                if k in updates and isinstance(updates[k], str):
                    updates[k] = updates[k].strip()

            final_cat = updates.get("category", existing["category"])
            final_url = updates.get("url", existing["url"])
            if "url" in updates and not updates.get("image_url"):
                auto_img = _resolve_link_image(final_cat, final_url, "")
                if auto_img:
                    updates["image_url"] = auto_img

            cols = ", ".join(f"{col} = ?" for col in updates.keys())
            db.execute(
                f"UPDATE vault_links SET {cols} WHERE id = ?",
                list(updates.values()) + [link_id],
            )
            db.commit()
        row = db.fetchone("SELECT * FROM vault_links WHERE id = ?", (link_id,))
    return row  # type: ignore


@app.post("/api/vault/links/{link_id}/image")
async def upload_vault_link_image(
    link_id: int, file: UploadFile = File(...)
) -> dict[str, Any]:
    with get_db() as db:
        existing = db.fetchone("SELECT * FROM vault_links WHERE id = ?", (link_id,))
        if existing is None:
            raise HTTPException(status_code=404, detail="Vault link not found.")

    orig = file.filename or "image.png"
    ext = Path(orig).suffix.lower()
    if ext not in ALLOWED_IMAGE_MIMES:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, WEBP, or GIF images are allowed.")

    content = await file.read()
    if not content or len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image must be under 10 MB.")

    stored = f"linkimg_{link_id}_{uuid.uuid4().hex[:8]}{ext}"
    put_object_bytes(f"link-images/{stored}", content, content_type=ALLOWED_IMAGE_MIMES[ext])
    image_url = f"/api/vault/link-images/{stored}"

    with get_db() as db:
        db.execute("UPDATE vault_links SET image_url = ? WHERE id = ?", (image_url, link_id))
        db.commit()
        row = db.fetchone("SELECT * FROM vault_links WHERE id = ?", (link_id,))
    return row  # type: ignore


@app.get("/api/vault/link-images/{filename}")
def get_vault_link_image(filename: str) -> Response:
    safe_name = Path(filename).name
    result = get_object_bytes(f"link-images/{safe_name}")
    if result is None:
        # Check migrated legacy vault/ prefix as fallback
        result = get_object_bytes(f"vault/{safe_name}")
    if result is None:
        raise HTTPException(status_code=404, detail="Image not found.")
    data, ctype = result
    ext = Path(safe_name).suffix.lower()
    mime = ALLOWED_IMAGE_MIMES.get(ext, ctype)
    return Response(content=data, media_type=mime)


@app.delete("/api/vault/links/{link_id}", status_code=204, response_class=Response)
def delete_vault_link(link_id: int) -> Response:
    with get_db() as db:
        db.execute("DELETE FROM vault_links WHERE id = ?", (link_id,))
        db.commit()
    return Response(status_code=204)


@app.patch("/api/vault/folders/{folder_id}")
def update_vault_folder(folder_id: int, payload: VaultFolderUpdate) -> dict[str, Any]:
    updates = payload.model_dump(exclude_unset=True)
    with get_db() as db:
        existing = db.fetchone("SELECT * FROM vault_folders WHERE id = ?", (folder_id,))
        if existing is None:
            raise HTTPException(status_code=404, detail="Vault folder not found.")
        if updates:
            for k in ("name", "description"):
                if k in updates and isinstance(updates[k], str):
                    updates[k] = updates[k].strip()
            cols = ", ".join(f"{col} = ?" for col in updates.keys())
            db.execute(
                f"UPDATE vault_folders SET {cols} WHERE id = ?",
                list(updates.values()) + [folder_id],
            )
            db.commit()
        folder = db.fetchone("SELECT * FROM vault_folders WHERE id = ?", (folder_id,))
        assert folder is not None
        folder["files"] = db.fetchall(
            "SELECT * FROM vault_files WHERE folder_id = ? ORDER BY uploaded_at DESC, id DESC",
            (folder_id,),
        )
    return folder


@app.post("/api/vault/folders/{folder_id}/files", status_code=201)
async def upload_vault_file(
    folder_id: int, file: UploadFile = File(...)
) -> dict[str, Any]:
    with get_db() as db:
        folder = db.fetchone("SELECT * FROM vault_folders WHERE id = ?", (folder_id,))
        if folder is None:
            raise HTTPException(status_code=404, detail="Vault folder not found.")
        cnt_row = db.fetchone(
            "SELECT COUNT(*) AS cnt FROM vault_files WHERE folder_id = ?", (folder_id,)
        )
        if int(cnt_row["cnt"] if cnt_row else 0) >= MAX_VAULT_FILES_PER_FOLDER:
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

    safe_base = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(original_name).name).strip("._")[:100] or f"file{ext}"
    if not safe_base.lower().endswith(ext):
        safe_base = f"{safe_base}{ext}"
    stored_name = f"v{folder_id}_{uuid.uuid4().hex[:10]}_{safe_base}"

    # Stream file into temp file in 1 MB chunks to validate up to 100 MB cleanly
    total_bytes = 0
    first_chunk_checked = False
    tmp_path: Optional[Path] = None
    try:
        with tempfile.NamedTemporaryFile(delete=False) as tmp:
            tmp_path = Path(tmp.name)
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
                tmp.write(chunk)

        if total_bytes == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")

        put_object_file(f"vault/{stored_name}", tmp_path, content_type=mime_type)
    finally:
        if tmp_path is not None and tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    now = _utc_now_iso()
    with get_db() as db:
        file_id = db.insert_returning_id(
            """
            INSERT INTO vault_files (
                folder_id, stored_filename, original_name, file_size_bytes,
                item_type, mime_type, link_url, uploaded_at
            ) VALUES (?, ?, ?, ?, ?, ?, '', ?)
            """,
            (folder_id, stored_name, original_name, total_bytes, item_type, mime_type, now),
        )
        db.commit()
        row = db.fetchone("SELECT * FROM vault_files WHERE id = ?", (file_id,))
    return row  # type: ignore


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

    with get_db() as db:
        folder = db.fetchone("SELECT id FROM vault_folders WHERE id = ?", (folder_id,))
        if folder is None:
            raise HTTPException(status_code=404, detail="Vault folder not found.")
        cnt_row = db.fetchone(
            "SELECT COUNT(*) AS cnt FROM vault_files WHERE folder_id = ?", (folder_id,)
        )
        if int(cnt_row["cnt"] if cnt_row else 0) >= MAX_VAULT_FILES_PER_FOLDER:
            raise HTTPException(
                status_code=400,
                detail=f"This vault card already has {MAX_VAULT_FILES_PER_FOLDER} items (maximum).",
            )
        now = _utc_now_iso()
        file_id = db.insert_returning_id(
            """
            INSERT INTO vault_files (
                folder_id, stored_filename, original_name, file_size_bytes,
                item_type, mime_type, link_url, uploaded_at
            ) VALUES (?, '', ?, 0, 'link', 'text/uri-list', ?, ?)
            """,
            (folder_id, title, url, now),
        )
        db.commit()
        row = db.fetchone("SELECT * FROM vault_files WHERE id = ?", (file_id,))
    return row  # type: ignore


@app.get("/api/vault/files/{file_id}")
def get_vault_file(file_id: int, download: bool = Query(default=False)) -> Response:
    with get_db() as db:
        item = db.fetchone("SELECT * FROM vault_files WHERE id = ?", (file_id,))
    if item is None:
        raise HTTPException(status_code=404, detail="Vault file not found.")
    if not item.get("stored_filename"):
        raise HTTPException(status_code=400, detail="This vault item is a link, not a file.")

    result = get_object_bytes(f"vault/{Path(item['stored_filename']).name}")
    if result is None:
        raise HTTPException(status_code=404, detail="File not found in storage.")
    data, _ = result

    disposition = "attachment" if download else "inline"
    mime = item.get("mime_type") or "application/pdf"
    return Response(
        content=data,
        media_type=mime,
        headers={"Content-Disposition": f'{disposition}; filename="{item["original_name"]}"'},
    )


@app.delete("/api/vault/files/{file_id}", status_code=204, response_class=Response)
def delete_vault_file(file_id: int) -> Response:
    with get_db() as db:
        row = db.fetchone("SELECT stored_filename FROM vault_files WHERE id = ?", (file_id,))
        if row is not None:
            _delete_vault_file_storage(row["stored_filename"])
            db.execute("DELETE FROM vault_files WHERE id = ?", (file_id,))
            db.commit()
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
