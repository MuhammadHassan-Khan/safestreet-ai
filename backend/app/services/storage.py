"""Local file storage behind a small abstraction (swap for S3/object storage later)."""

from __future__ import annotations

import os
import uuid
from dataclasses import dataclass
from pathlib import Path

from app.core.config import get_settings

_MAGIC: list[tuple[bytes, str, str]] = [
    (b"\xff\xd8\xff", "image/jpeg", ".jpg"),
    (b"\x89PNG\r\n\x1a\n", "image/png", ".png"),
    (b"RIFF", "image/webp", ".webp"),
]


class StorageError(ValueError):
    """Raised when an upload is rejected (bad type or size)."""


@dataclass
class StoredFile:
    storage_key: str
    mime_type: str
    size_bytes: int
    path: Path


def detect_image_mime(data: bytes) -> tuple[str, str] | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", ".webp"
    return None


def validate_image(data: bytes, declared_mime: str | None = None) -> tuple[str, str]:
    settings = get_settings()
    if not data:
        raise StorageError("Image file is empty")
    if len(data) > settings.max_upload_bytes:
        raise StorageError(f"Image exceeds the {settings.max_upload_bytes // (1024 * 1024)} MB limit")
    detected = detect_image_mime(data)
    if detected is None:
        raise StorageError("Unsupported image type. Allowed: JPEG, PNG, WebP")
    mime, ext = detected
    if declared_mime and declared_mime.lower() not in settings.allowed_image_types:
        raise StorageError("Declared content type is not allowed")
    return mime, ext


def save_image(data: bytes, declared_mime: str | None = None, original_name: str | None = None) -> StoredFile:
    settings = get_settings()
    mime, ext = validate_image(data, declared_mime)
    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    key = f"{uuid.uuid4().hex}{ext}"
    target = upload_dir / key
    target.write_bytes(data)
    return StoredFile(storage_key=key, mime_type=mime, size_bytes=len(data), path=target)


def resolve_stored_path(storage_key: str) -> Path:
    upload_dir = Path(get_settings().upload_dir).resolve()
    candidate = (upload_dir / os.path.basename(storage_key)).resolve()
    if upload_dir not in candidate.parents and candidate != upload_dir:
        raise StorageError("Invalid storage key")
    if not candidate.exists():
        raise FileNotFoundError(storage_key)
    return candidate
