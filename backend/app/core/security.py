"""Password hashing (stdlib PBKDF2) and JWT access tokens."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone
from typing import Iterable

import jwt

from app.core.config import get_settings

_ITERATIONS = 260_000
_ALGO = "pbkdf2_sha256"


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _ITERATIONS)
    return f"{_ALGO}${_ITERATIONS}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iterations, b64salt, b64digest = stored.split("$")
        if algo != _ALGO:
            return False
        salt = base64.b64decode(b64salt)
        expected = base64.b64decode(b64digest)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, int(iterations))
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _now() -> datetime:
    return datetime.now(timezone.utc)


def create_access_token(user_id: str, email: str, role: str, expires_minutes: int | None = None) -> str:
    settings = get_settings()
    exp = _now() + timedelta(minutes=expires_minutes or settings.jwt_expires_minutes)
    payload = {"sub": user_id, "email": email, "role": role, "exp": exp, "iat": _now(), "type": "access"}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])


def has_role(user_role: str, allowed: Iterable[str]) -> bool:
    return user_role in set(allowed)
