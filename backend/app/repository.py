"""Database writes: categories sync, statement import, manual corrections."""

import hashlib
import re
import shutil
import sqlite3
from collections import Counter
from pathlib import Path

from .importers import lcl_csv
from .rules import Rules, clean_label


def sync_categories(conn: sqlite3.Connection, rules: Rules) -> None:
    with conn:
        for cat in rules.categories:
            conn.execute(
                "INSERT INTO categories (name, kind) VALUES (?, ?)"
                " ON CONFLICT(name) DO UPDATE SET kind = excluded.kind",
                (cat.name, cat.kind),
            )


def corrections(conn: sqlite3.Connection) -> list[tuple[str, str]]:
    return [
        (r["pattern"], r["name"])
        for r in conn.execute(
            "SELECT r.pattern, c.name FROM rules r JOIN categories c ON c.id = r.category_id"
            " WHERE r.origin = 'correction' ORDER BY r.priority DESC, r.id DESC"
        )
    ]


def _category_ids(conn: sqlite3.Connection) -> dict[str, int]:
    return {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM categories")}


def _fingerprint(account_id: int, row: lcl_csv.Row, occurrence: int) -> str:
    # The occurrence index keeps two identical rides on the same day distinct,
    # while re-importing an overlapping statement yields the same fingerprints.
    key = f"{account_id}|{row.op_date}|{row.amount_cents}|{clean_label(row.label).upper()}|{occurrence}"
    return hashlib.sha256(key.encode()).hexdigest()[:32]


def import_lcl_csv(conn: sqlite3.Connection, rules: Rules, raw: bytes, filename: str, raw_dir: Path) -> dict:
    stmt = lcl_csv.parse(lcl_csv.decode(raw))
    raw_dir.mkdir(parents=True, exist_ok=True)
    (raw_dir / Path(filename).name).write_bytes(raw)

    sync_categories(conn, rules)
    cat_ids = _category_ids(conn)
    fixes = corrections(conn)
    with conn:
        account = conn.execute(
            "SELECT id FROM accounts WHERE bank = 'LCL' AND name = ?", (stmt.account_number,)
        ).fetchone()
        account_id = account["id"] if account else conn.execute(
            "INSERT INTO accounts (bank, name, kind) VALUES ('LCL', ?, 'checking')", (stmt.account_number,)
        ).lastrowid
        import_id = conn.execute(
            "INSERT INTO imports (account_id, filename, period_start, period_end,"
            " opening_balance_cents, closing_balance_cents) VALUES (?, ?, ?, ?, ?, ?)",
            (account_id, Path(filename).name, stmt.opening_date.isoformat(), stmt.closing_date.isoformat(),
             stmt.opening_cents, stmt.closing_cents),
        ).lastrowid
        seen: Counter = Counter()
        added = 0
        for row in stmt.rows:
            base = (row.op_date, row.amount_cents, clean_label(row.label).upper())
            seen[base] += 1
            cur = conn.execute(
                "INSERT OR IGNORE INTO transactions (account_id, import_id, op_date, purchase_date,"
                " raw_label, merchant, amount_cents, category_id, source, fingerprint)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'import', ?)",
                (account_id, import_id, row.op_date.isoformat(),
                 row.purchase_date.isoformat() if row.purchase_date else None,
                 row.label, rules.merchant_name(row.label), row.amount_cents,
                 cat_ids[rules.categorize(row.label, fixes)], _fingerprint(account_id, row, seen[base])),
            )
            added += cur.rowcount
    return {
        "account": stmt.account_number,
        "period": [stmt.opening_date.isoformat(), stmt.closing_date.isoformat()],
        "operations": len(stmt.rows),
        "added": added,
        "duplicates": len(stmt.rows) - added,
        "opening_cents": stmt.opening_cents,
        "closing_cents": stmt.closing_cents,
        "totals_ok": True,
    }


def correction_pattern(label: str) -> str:
    stem = clean_label(label)
    return r"(?<![A-Z0-9])" + re.escape(stem) + r"(?![A-Z0-9])"


def recategorize(conn: sqlite3.Connection, rules: Rules, transaction_id: int, category: str) -> int:
    """Move a transaction to `category` and remember it as a rule for the same merchant.

    Returns how many transactions changed (all matching labels follow the new rule)."""
    cat_ids = _category_ids(conn)
    if category not in cat_ids:
        raise KeyError(category)
    tx = conn.execute("SELECT raw_label FROM transactions WHERE id = ?", (transaction_id,)).fetchone()
    if tx is None:
        raise LookupError(transaction_id)
    pattern = correction_pattern(tx["raw_label"])
    with conn:
        conn.execute("DELETE FROM rules WHERE origin = 'correction' AND pattern = ?", (pattern,))
        top = conn.execute("SELECT COALESCE(MAX(priority), 0) FROM rules").fetchone()[0]
        conn.execute(
            "INSERT INTO rules (pattern, category_id, priority, origin) VALUES (?, ?, ?, 'correction')",
            (pattern, cat_ids[category], top + 1),
        )
        fixes = corrections(conn)
        changed = 0
        for t in conn.execute("SELECT id, raw_label, category_id FROM transactions").fetchall():
            new_id = cat_ids[rules.categorize(t["raw_label"], fixes)]
            if new_id != t["category_id"]:
                conn.execute("UPDATE transactions SET category_id = ? WHERE id = ?", (new_id, t["id"]))
                changed += 1
    return changed


def set_regretted(conn: sqlite3.Connection, transaction_id: int, regretted: bool) -> None:
    with conn:
        cur = conn.execute("UPDATE transactions SET regretted = ? WHERE id = ?", (int(regretted), transaction_id))
    if cur.rowcount == 0:
        raise LookupError(transaction_id)
