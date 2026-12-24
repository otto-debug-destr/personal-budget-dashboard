"""Single-user password login with a signed session cookie.

Enabled only when CF_PASSWORD_HASH is set (on the server); local dev stays open.
The password itself never reaches the server: only its scrypt hash does.
"""

import hashlib
import hmac
import os
import secrets
import time

COOKIE = "cf_session"
SESSION_SECONDS = 365 * 24 * 3600
MAX_FAILURES = 10
LOCKOUT_SECONDS = 15 * 60

_failures: list[float] = []


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_hex, _ = stored.split("$")
    except ValueError:
        return False
    if scheme != "scrypt":
        return False
    return hmac.compare_digest(hash_password(password, bytes.fromhex(salt_hex)), stored)


def enabled() -> bool:
    return bool(os.environ.get("CF_PASSWORD_HASH"))


def _secret() -> bytes:
    return os.environ["CF_SECRET"].encode()


def make_token(now: float | None = None) -> str:
    expires = int((now or time.time()) + SESSION_SECONDS)
    sig = hmac.new(_secret(), str(expires).encode(), hashlib.sha256).hexdigest()
    return f"{expires}.{sig}"


def check_token(token: str | None, now: float | None = None) -> bool:
    if not token or "." not in token:
        return False
    expires, sig = token.split(".", 1)
    expected = hmac.new(_secret(), expires.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected) and expires.isdigit() and int(expires) > (now or time.time())


def locked_out(now: float | None = None) -> bool:
    now = now or time.time()
    _failures[:] = [t for t in _failures if now - t < LOCKOUT_SECONDS]
    return len(_failures) >= MAX_FAILURES


def record_failure(now: float | None = None) -> None:
    _failures.append(now or time.time())
