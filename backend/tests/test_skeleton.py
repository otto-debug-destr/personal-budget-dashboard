
from app import db, settings
from app.rules import eur_to_cents, load_rules


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "migrations": ["0001_init.sql"]}


def test_migrations_are_idempotent(tmp_path):
    conn = db.connect(tmp_path / "x.db")
    assert db.migrate(conn) == ["0001_init.sql"]
    assert db.migrate(conn) == []
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"accounts", "transactions", "rules", "budgets", "alerts"} <= tables


def test_rules_file_is_valid_and_budgets_sum_to_variable():
    rules = load_rules(settings.RULES_PATH)
    total = sum(eur_to_cents(v) for v in rules.category_budgets_eur.values())
    assert total == eur_to_cents(rules.budget.variable_monthly_eur)


def test_eur_to_cents_has_no_float_error():
    assert eur_to_cents("0.1") + eur_to_cents("0.2") == 30
    assert eur_to_cents(9794.57) == 979457


def test_categorize_real_october_labels():
    rules = load_rules(settings.RULES_PATH)
    cases = {
        "CB  BOLT.EUO26100402 04/10/26": "Transport quotidien",
        "CB  LIME*PRIME MOSV  09/10/26": "Abonnements et apps",
        "CB  LIME*RIDE MOSV   29/09/26": "Transport quotidien",
        "CB  SELECTA SAS      29/09/26": "Distributeurs",
        "CB  ALDI MARCHE      08/10/26": "Courses",
        "VIR INST SAS RESIDENCES SERVIC": "Logement",
        "VIREMENT ECOLE": "Bourses",
        "CB  PIZZA TIMES      01/10/26": "Restos et fast-food",
        "CB  UPG PAYMENTICO.C 02/10/26": "Autre",
    }
    for label, expected in cases.items():
        assert rules.categorize(label) == expected, label
