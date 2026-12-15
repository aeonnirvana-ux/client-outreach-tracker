from __future__ import annotations

import hashlib
import os
import secrets
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

import bcrypt
from fastapi import HTTPException, Request, Response

from database import get_db

SESSION_COOKIE_NAME = "ot_session"
SESSION_TTL_DAYS = 365
OWNER_EMAIL = os.environ.get("APP_OWNER_EMAIL", "aeonnirvana@gmail.com").strip()

# Simple in-memory login rate limiter: max 8 failed attempts per 15 minutes per IP
_LOGIN_FAILURES: Dict[str, List[float]] = defaultdict(list)
RATE_LIMIT_WINDOW_SECS = 15 * 60
RATE_LIMIT_MAX_ATTEMPTS = 8


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def get_stored_password_hash() -> Optional[str]:
    env_hash = os.environ.get("APP_PASSWORD_HASH", "").strip()
    if env_hash:
        return env_hash
    with get_db() as db:
        row = db.fetchone(
            "SELECT value FROM app_settings WHERE key = 'auth_password_hash'"
        )
    return str(row["value"]) if row and row.get("value") else None


def save_password_hash(pw_hash: str) -> None:
    with get_db() as db:
        db.execute(
            """
            INSERT INTO app_settings (key, value) VALUES ('auth_password_hash', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (pw_hash,),
        )
        db.commit()


def check_login_rate_limit(client_ip: str) -> None:
    now = time.time()
    recent = [t for t in _LOGIN_FAILURES[client_ip] if now - t < RATE_LIMIT_WINDOW_SECS]
    _LOGIN_FAILURES[client_ip] = recent
    if len(recent) >= RATE_LIMIT_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=429,
            detail="Too many failed login attempts. Please wait 15 minutes and try again.",
        )


def record_login_failure(client_ip: str) -> None:
    _LOGIN_FAILURES[client_ip].append(time.time())


def clear_login_failures(client_ip: str) -> None:
    _LOGIN_FAILURES.pop(client_ip, None)


def create_session(user_agent: str = "") -> str:
    raw_token = secrets.token_urlsafe(48)
    token_hash = _hash_token(raw_token)
    now = _utc_now()
    expires = now + timedelta(days=SESSION_TTL_DAYS)
    with get_db() as db:
        db.execute(
            """
            INSERT INTO user_sessions (token_hash, created_at, last_seen_at, expires_at, user_agent)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                token_hash,
                now.isoformat(),
                now.isoformat(),
                expires.isoformat(),
                (user_agent or "")[:250],
            ),
        )
        db.commit()
    return raw_token


def set_session_cookie(response: Response, raw_token: str, request: Request) -> None:
    is_https = (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "").lower() == "https"
    )
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=SESSION_TTL_DAYS * 24 * 60 * 60,
        httponly=True,
        secure=is_https,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")


def validate_session_token(raw_token: Optional[str]) -> bool:
    if not raw_token:
        return False
    token_hash = _hash_token(raw_token)
    now = _utc_now()
    with get_db() as db:
        row = db.fetchone(
            "SELECT token_hash, expires_at FROM user_sessions WHERE token_hash = ?",
            (token_hash,),
        )
        if row is None:
            return False
        try:
            exp = datetime.fromisoformat(row["expires_at"])
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
        except ValueError:
            return False
        if now >= exp:
            db.execute("DELETE FROM user_sessions WHERE token_hash = ?", (token_hash,))
            db.commit()
            return False

        # Rolling 1-year session: extend expiry on active use so user never gets logged out
        new_exp = now + timedelta(days=SESSION_TTL_DAYS)
        db.execute(
            "UPDATE user_sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?",
            (now.isoformat(), new_exp.isoformat(), token_hash),
        )
        db.commit()
    return True


def revoke_session(raw_token: Optional[str]) -> None:
    if not raw_token:
        return
    token_hash = _hash_token(raw_token)
    with get_db() as db:
        db.execute("DELETE FROM user_sessions WHERE token_hash = ?", (token_hash,))
        db.commit()


def revoke_all_sessions() -> None:
    with get_db() as db:
        db.execute("DELETE FROM user_sessions")
        db.commit()
