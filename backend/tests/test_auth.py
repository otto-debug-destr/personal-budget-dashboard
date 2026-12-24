import pytest

from app import auth


@pytest.fixture
def locked(monkeypatch):
    monkeypatch.setenv("CF_PASSWORD_HASH", auth.hash_password("bon-mot-de-passe"))
    monkeypatch.setenv("CF_SECRET", "s" * 32)
    auth._failures.clear()
    yield
    auth._failures.clear()


def test_hash_roundtrip():
    stored = auth.hash_password("abc")
    assert auth.verify_password("abc", stored)
    assert not auth.verify_password("abd", stored)
    assert not auth.verify_password("abc", "garbage")


def test_api_is_open_without_password_configured(client, monkeypatch):
    monkeypatch.delenv("CF_PASSWORD_HASH", raising=False)
    assert client.get("/api/summary").status_code == 200


def test_api_requires_login_when_configured(client, locked):
    assert client.get("/api/summary").status_code == 401
    assert client.get("/api/health").status_code == 200
    assert client.post("/api/login", json={"password": "faux"}).status_code == 401
    r = client.post("/api/login", json={"password": "bon-mot-de-passe"})
    assert r.status_code == 200
    cookie = r.cookies.get(auth.COOKIE)
    assert cookie and "httponly" in r.headers["set-cookie"].lower() and "secure" in r.headers["set-cookie"].lower()
    client.cookies.set(auth.COOKIE, cookie)
    assert client.get("/api/summary").status_code == 200


def test_forged_or_expired_token_is_refused(locked):
    good = auth.make_token(now=1000)
    assert auth.check_token(good, now=2000)
    assert not auth.check_token(good, now=1000 + auth.SESSION_SECONDS + 1)
    expires, sig = good.split(".")
    assert not auth.check_token(f"{int(expires) + 999}.{sig}", now=2000)


def test_lockout_after_repeated_failures(client, locked):
    for _ in range(auth.MAX_FAILURES):
        auth.record_failure()
    r = client.post("/api/login", json={"password": "bon-mot-de-passe"})
    assert r.status_code == 429
