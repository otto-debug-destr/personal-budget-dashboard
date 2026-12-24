"""FastAPI entry point."""

import asyncio
import os
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import analytics, auth, db, repository, settings
from .importers.lcl_csv import StatementError
from .rules import eur_to_cents, load_rules


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.RAW_DIR.mkdir(parents=True, exist_ok=True)
    app.state.rules = load_rules(settings.RULES_PATH)
    conn = db.connect(settings.DB_PATH)
    db.migrate(conn)
    repository.sync_categories(conn, app.state.rules)
    conn.close()
    yield


def get_conn() -> Iterator[sqlite3.Connection]:
    """One connection per request: sqlite3 objects must stay in their thread."""
    conn = db.connect(settings.DB_PATH)
    try:
        yield conn
    finally:
        conn.close()


app = FastAPI(title="Conseiller financier", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


PUBLIC_API = {"/api/health", "/api/login"}
MONTH = Query(None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$", description="YYYY-MM")


@app.middleware("http")
async def require_login(request: Request, call_next):
    path = request.url.path
    if auth.enabled() and path.startswith("/api/") and path not in PUBLIC_API:
        if not auth.check_token(request.cookies.get(auth.COOKIE)):
            return JSONResponse({"detail": "connexion requise"}, status_code=401)
    return await call_next(request)


class Login(BaseModel):
    password: str = Field(max_length=200)


@app.post("/api/login")
async def login(body: Login, response: Response) -> dict:
    if not auth.enabled():
        return {"ok": True}
    if auth.locked_out():
        raise HTTPException(429, "Trop d'essais. Réessaie dans 15 minutes.")
    if not auth.verify_password(body.password, os.environ["CF_PASSWORD_HASH"]):
        auth.record_failure()
        await asyncio.sleep(1)
        raise HTTPException(401, "Mot de passe incorrect")
    response.set_cookie(auth.COOKIE, auth.make_token(), max_age=auth.SESSION_SECONDS,
                        httponly=True, secure=True, samesite="strict")
    return {"ok": True}


@app.post("/api/logout")
def logout(response: Response) -> dict:
    response.delete_cookie(auth.COOKIE)
    return {"ok": True}


@app.get("/api/health")
def health(conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    migrations = [r[0] for r in conn.execute("SELECT name FROM schema_migrations ORDER BY name")]
    return {"status": "ok", "migrations": migrations}


@app.get("/api/summary")
def summary(month: str | None = MONTH, today: date | None = None,
            conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    return analytics.summary(conn, app.state.rules, today or date.today(), month)


@app.get("/api/categories")
def categories() -> list[dict]:
    return [{"name": c.name, "icon": c.icon, "kind": c.kind} for c in app.state.rules.categories]


@app.get("/api/transactions")
def transactions(month: str | None = MONTH, category: str | None = None, q: str | None = None,
                 conn: sqlite3.Connection = Depends(get_conn)) -> list[dict]:
    return analytics.transactions(conn, app.state.rules, month, category, q)


class ManualExpense(BaseModel):
    amount_eur: Decimal = Field(gt=0, le=100_000, decimal_places=2)
    category: str
    merchant: str | None = None
    day: date | None = None


@app.post("/api/transactions", status_code=201)
def add_expense(body: ManualExpense, conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    rules = app.state.rules
    cat = conn.execute("SELECT id FROM categories WHERE name = ?", (body.category,)).fetchone()
    if cat is None:
        raise HTTPException(404, "catégorie inconnue")
    account = conn.execute("SELECT id FROM accounts ORDER BY id LIMIT 1").fetchone()
    with conn:
        account_id = account["id"] if account else conn.execute(
            "INSERT INTO accounts (bank, name, kind) VALUES ('Espèces', 'Saisie manuelle', 'checking')"
        ).lastrowid
        merchant = (body.merchant or body.category).strip()
        tx_id = conn.execute(
            "INSERT INTO transactions (account_id, op_date, purchase_date, raw_label, merchant,"
            " amount_cents, category_id, source, fingerprint) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', ?)",
            (account_id, (body.day or date.today()).isoformat(), (body.day or date.today()).isoformat(),
             f"SAISIE {merchant}", merchant, -eur_to_cents(body.amount_eur), cat["id"], uuid.uuid4().hex),
        ).lastrowid
    return {"id": tx_id, "category": rules.category(body.category).name}


class TransactionPatch(BaseModel):
    category: str | None = None
    regretted: bool | None = None


@app.patch("/api/transactions/{transaction_id}")
def patch_transaction(transaction_id: int, body: TransactionPatch,
                      conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    changed = 0
    try:
        if body.category is not None:
            changed = repository.recategorize(conn, app.state.rules, transaction_id, body.category)
        if body.regretted is not None:
            repository.set_regretted(conn, transaction_id, body.regretted)
    except KeyError:
        raise HTTPException(404, "catégorie inconnue")
    except LookupError:
        raise HTTPException(404, "opération introuvable")
    return {"changed": changed}


@app.post("/api/import")
async def import_statement(file: UploadFile, conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    name = file.filename or "releve.csv"
    if not name.lower().endswith(".csv"):
        raise HTTPException(415, "Seul le CSV LCL est accepté pour l'instant (PDF : étape 2).")
    try:
        return repository.import_lcl_csv(conn, app.state.rules, await file.read(), name, settings.RAW_DIR)
    except StatementError as e:
        raise HTTPException(422, str(e))


# Production: the built PWA is served by the same process (after the API routes).
if settings.FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=settings.FRONTEND_DIST, html=True), name="pwa")
