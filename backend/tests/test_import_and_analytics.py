from datetime import date
from pathlib import Path

import pytest

from app import analytics, db, repository, settings
from app.importers import lcl_csv
from app.rules import load_rules

FIXTURE = Path(__file__).parent / "fixtures" / "lcl_synthetic.csv"


@pytest.fixture
def rules():
    return load_rules(settings.RULES_PATH)


@pytest.fixture
def conn(tmp_path, rules):
    c = db.connect(tmp_path / "t.db")
    db.migrate(c)
    repository.import_lcl_csv(c, rules, FIXTURE.read_bytes(), FIXTURE.name, tmp_path / "raw")
    return c


def test_parse_reads_rows_balances_and_card_dates():
    stmt = lcl_csv.parse(FIXTURE.read_text())
    assert len(stmt.rows) == 10
    assert (stmt.opening_cents, stmt.closing_cents) == (100000, 491750)
    school = next(r for r in stmt.rows if "ECOLE" in r.label)
    assert school.amount_cents == 460000 and school.purchase_date is None
    assert stmt.rows[0].purchase_date == date(2026, 9, 29)


def test_totals_check_rejects_a_missing_line():
    lines = FIXTURE.read_text().splitlines()
    broken = "\n".join(lines[:3] + lines[4:])  # drop the 10 € pizza
    with pytest.raises(lcl_csv.StatementError, match="écart de −10,00"):
        lcl_csv.parse(broken)


def test_reimport_adds_nothing_but_keeps_identical_rides(conn, rules, tmp_path):
    rides = conn.execute("SELECT COUNT(*) FROM transactions WHERE merchant = 'Lime'").fetchone()[0]
    assert rides == 2
    again = repository.import_lcl_csv(conn, rules, FIXTURE.read_bytes(), FIXTURE.name, tmp_path / "raw")
    assert (again["added"], again["duplicates"]) == (0, 10)


def test_summary_counts_variable_spending_by_card_date(conn, rules):
    s = analytics.summary(conn, rules, date(2026, 10, 18))
    # October by card date: pizza 10 + A7 20 + Bolt 14.90 + Selecta 0.50 - refund 0.50 + A7 10.
    # The two Lime rides were made on 29/09 and belong to September. Rent and income are excluded.
    assert s["month_totals"]["spent_cents"] == 5490
    assert s["month_totals"]["income_cents"] == 460000
    assert s["month_totals"]["fixed_paid_cents"] == 62400
    assert s["unclassified_count"] == 2
    assert s["hero"]["days_left"] == 14
    # (340 € - 54.90 €) / 14 days, floored to the cent.
    assert s["hero"]["allowance_cents"] == (34000 - 5490) // 14
    vtc = next(l for l in s["leaks"] if l["name"] == "VTC")
    assert (vtc["count"], vtc["spent_cents"]) == (1, 1490)


def test_correction_becomes_a_rule_for_the_same_merchant(conn, rules, tmp_path):
    a7 = conn.execute("SELECT id FROM transactions WHERE merchant = 'A7' LIMIT 1").fetchone()["id"]
    changed = repository.recategorize(conn, rules, a7, "Sorties et bars")
    assert changed == 2
    # A new statement with the same merchant is classified by the correction.
    assert rules.categorize("CB  A7               20/10/26", repository.corrections(conn)) == "Sorties et bars"
    assert analytics.summary(conn, rules, date(2026, 10, 18))["unclassified_count"] == 0


def test_api_import_then_summary(client):
    r = client.post("/api/import", files={"file": ("releve.csv", FIXTURE.read_bytes(), "text/csv")})
    assert r.status_code == 200 and r.json()["added"] == 10
    s = client.get("/api/summary", params={"today": "2026-10-18"}).json()
    assert s["month_totals"]["spent_cents"] == 5490
    tx = client.get("/api/transactions", params={"month": "2026-10", "category": "Autre"}).json()
    assert {t["merchant"] for t in tx} == {"A7"}


def test_api_quick_add_and_regret(client):
    r = client.post("/api/transactions", json={"amount_eur": "4.50", "category": "Restos et fast-food", "merchant": "Kebab"})
    assert r.status_code == 201
    tx_id = r.json()["id"]
    assert client.patch(f"/api/transactions/{tx_id}", json={"regretted": True}).status_code == 200
    s = client.get("/api/summary").json()
    assert s["month_totals"]["regretted_cents"] == 450


def test_api_rejects_unbalanced_file(client):
    bad = FIXTURE.read_text().replace("4917,5", "4900")
    r = client.post("/api/import", files={"file": ("releve.csv", bad.encode(), "text/csv")})
    assert r.status_code == 422 and "contrôle des totaux" in r.json()["detail"]


def test_api_rejects_invalid_month(client):
    for month in ("2026-13", "abc", "2026-1"):
        assert client.get("/api/summary", params={"month": month}).status_code == 422
        assert client.get("/api/transactions", params={"month": month}).status_code == 422
    assert client.get("/api/summary", params={"month": "2026-09"}).status_code == 200


def test_api_patch_unknown_transaction_is_404(client):
    assert client.patch("/api/transactions/999999", json={"regretted": True}).status_code == 404


def test_autonomy_is_never_negative_and_reports_the_shortfall(conn, rules):
    # The declared and imported money is lower than the reserved amount.
    a = analytics.summary(conn, rules, date(2026, 10, 18))["autonomy"]
    assert a["available_cents"] < 0
    assert a["months_now"] == 0 and a["months_plan"] == 0
    assert a["shortfall_cents"] == -a["available_cents"]


def test_coverage_tells_partial_months_apart(conn, rules):
    # The synthetic statement covers 1-12 October only.
    assert analytics.summary(conn, rules, date(2026, 10, 12))["coverage"] == "complete"
    assert analytics.summary(conn, rules, date(2026, 10, 18))["coverage"] == "partial"
    assert analytics.summary(conn, rules, date(2026, 10, 18), "2026-09")["coverage"] == "none"
