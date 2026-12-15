from __future__ import annotations

import os
from pathlib import Path
from typing import Any, List, Optional, Tuple

try:
    import boto3
    from botocore.config import Config
    from botocore.exceptions import ClientError
except ImportError:  # pragma: no cover
    boto3 = None  # type: ignore
    Config = None  # type: ignore
    ClientError = Exception  # type: ignore

from database import PDF_UPLOAD_DIR, VAULT_UPLOAD_DIR

S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "").strip()
S3_BUCKET = os.environ.get("S3_BUCKET", "").strip()
S3_REGION = os.environ.get("S3_REGION", "auto").strip() or "auto"
S3_ACCESS_KEY_ID = os.environ.get("S3_ACCESS_KEY_ID", "").strip()
S3_SECRET_ACCESS_KEY = os.environ.get("S3_SECRET_ACCESS_KEY", "").strip()

USE_S3 = bool(S3_BUCKET and S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY and boto3)

_s3_client: Any = None


def get_s3_client() -> Any:
    global _s3_client
    if _s3_client is None and USE_S3:
        kwargs: dict[str, Any] = {
            "aws_access_key_id": S3_ACCESS_KEY_ID,
            "aws_secret_access_key": S3_SECRET_ACCESS_KEY,
            "region_name": S3_REGION,
            "config": Config(signature_version="s3v4"),
        }
        if S3_ENDPOINT:
            kwargs["endpoint_url"] = S3_ENDPOINT
        _s3_client = boto3.client("s3", **kwargs)
    return _s3_client


def _local_path_for_key(key: str) -> Path:
    if key.startswith("clients/"):
        PDF_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        return (PDF_UPLOAD_DIR / key[len("clients/"):]).resolve()
    if key.startswith("vault/"):
        VAULT_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        return (VAULT_UPLOAD_DIR / key[len("vault/"):]).resolve()
    if key.startswith("link-images/"):
        VAULT_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        return (VAULT_UPLOAD_DIR / key[len("link-images/"):]).resolve()
    base = VAULT_UPLOAD_DIR / "_other"
    base.mkdir(parents=True, exist_ok=True)
    return (base / Path(key).name).resolve()


def put_object_bytes(key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
    if USE_S3:
        get_s3_client().put_object(
            Bucket=S3_BUCKET,
            Key=key,
            Body=data,
            ContentType=content_type,
        )
        return
    target = _local_path_for_key(key)
    target.write_bytes(data)


def put_object_file(key: str, local_path: Path, content_type: str = "application/octet-stream") -> None:
    if USE_S3:
        get_s3_client().upload_file(
            str(local_path),
            S3_BUCKET,
            key,
            ExtraArgs={"ContentType": content_type},
        )
        return
    target = _local_path_for_key(key)
    if target != local_path.resolve():
        target.write_bytes(local_path.read_bytes())


def get_object_bytes(key: str) -> Optional[Tuple[bytes, str]]:
    if USE_S3:
        try:
            resp = get_s3_client().get_object(Bucket=S3_BUCKET, Key=key)
            body = resp["Body"].read()
            ctype = resp.get("ContentType") or "application/octet-stream"
            return body, ctype
        except ClientError:
            # Fallback check on local disk during transition
            local = _local_path_for_key(key)
            if local.exists():
                return local.read_bytes(), "application/octet-stream"
            return None
    local = _local_path_for_key(key)
    if not local.exists():
        return None
    return local.read_bytes(), "application/octet-stream"


def delete_object(key: str) -> None:
    if USE_S3:
        try:
            get_s3_client().delete_object(Bucket=S3_BUCKET, Key=key)
        except Exception:
            pass
    local = _local_path_for_key(key)
    if local.exists():
        try:
            local.unlink()
        except OSError:
            pass


def list_objects(prefix: str) -> List[dict[str, Any]]:
    if not USE_S3:
        return []
    try:
        resp = get_s3_client().list_objects_v2(Bucket=S3_BUCKET, Prefix=prefix)
        items = []
        for obj in resp.get("Contents", []):
            items.append(
                {
                    "key": obj["Key"],
                    "size_bytes": int(obj["Size"]),
                    "last_modified": obj["LastModified"].isoformat(),
                }
            )
        items.sort(key=lambda x: x["last_modified"], reverse=True)
        return items
    except Exception:
        return []


def migrate_local_uploads_to_s3() -> int:
    """Idempotently copies any legacy local /data/uploads files into S3 bucket on startup."""
    if not USE_S3:
        return 0
    client = get_s3_client()
    migrated = 0

    def _sync_dir(directory: Path, prefix: str) -> None:
        nonlocal migrated
        if not directory.exists():
            return
        for path in directory.iterdir():
            if not path.is_file():
                continue
            key = f"{prefix}/{path.name}"
            try:
                client.head_object(Bucket=S3_BUCKET, Key=key)
                continue  # already in S3
            except Exception:
                pass
            try:
                ext = path.suffix.lower()
                ctype = (
                    "application/pdf"
                    if ext == ".pdf"
                    else "image/png"
                    if ext == ".png"
                    else "image/jpeg"
                    if ext in (".jpg", ".jpeg")
                    else "image/webp"
                    if ext == ".webp"
                    else "application/octet-stream"
                )
                client.upload_file(
                    str(path), S3_BUCKET, key, ExtraArgs={"ContentType": ctype}
                )
                migrated += 1
            except Exception as exc:
                print(f"[Storage Migration] Skipped {path.name}: {exc}")

    _sync_dir(PDF_UPLOAD_DIR, "clients")
    _sync_dir(VAULT_UPLOAD_DIR, "vault")
    if migrated:
        print(f"[Storage Migration] Uploaded {migrated} legacy file(s) to S3 bucket '{S3_BUCKET}'.")
    return migrated
