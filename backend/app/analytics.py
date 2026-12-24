"""Read-side calculations: daily allowance, budgets, leaks, autonomy.

Every amount is integer cents. Spending is dated by the real card date when the
label carries one, else by the booking date. Positive `spent` means money out.
"""

import calendar
import re
import sqlite3
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from .rules import Rules, eur_to_cents

SPENDING_KINDS = {"variable", "leak", "to_trace", "unclassified"}
AVG_DAYS_PER_MONTH = 30.4


@dataclass
class Tx:
    id: int
    day: date
    label: str
    merchant: str
    amount_cents: int
    category: str
    kind: str
    regretted: bool
    source: str


def load_transactions(conn: sqlite3.Connection) -> list[Tx]:
    rows = conn.execute(
        "SELECT t.id, COALESCE(t.purchase_date, t.op_date) AS day, t.raw_label, t.merchant,"
        " t.amount_cents, c.name AS category, c.kind, t.regretted, t.source"
        " FROM transactions t JOIN categories c ON c.id = t.category_id"
        " ORDER BY day DESC, t.id DESC"
    )
    return [
        Tx(r["id"], date.fromisoformat(r["day"]), r["raw_label"], r["merchant"], r["amount_cents"],
           r["category"], r["kind"], bool(r["regretted"]), r["source"])
        for r in rows
    ]


def _status(ratio: float, rules: Rules) -> str:
    t = rules.thresholds
    if ratio > t["gauge_over_ratio"]:
        return "over"
    if ratio >= t["gauge_warning_ratio"]:
        return "warning"
    return "ok"


def _month_bounds(month: str) -> tuple[date, date]:
    year, mon = (int(x) for x in month.split("-"))
    return date(year, mon, 1), date(year, mon, calendar.monthrange(year, mon)[1])


def _leak_matches(leak, tx: Tx) -> bool:
    if leak.categories and tx.category in leak.categories:
        return True
    if leak.patterns and any(re.search(p, tx.label, re.IGNORECASE) for p in leak.patterns):
        return True
    if leak.max_eur is not None and 0 < -tx.amount_cents < eur_to_cents(leak.max_eur):
        return True
    return False


def summary(conn: sqlite3.Connection, rules: Rules, today: date, month: str | None = None) -> dict:
    month = month or today.strftime("%Y-%m")
    first, last = _month_bounds(month)
    all_tx = load_transactions(conn)
    month_tx = [t for t in all_tx if first <= t.day <= last]
    spending = [t for t in month_tx if t.kind in SPENDING_KINDS]

    budget = eur_to_cents(rules.budget.variable_monthly_eur)
    days_in_month = last.day
    current_month = first <= today <= last
    elapsed = (today - first).days + 1 if current_month else days_in_month
    days_left = days_in_month - elapsed + 1 if current_month else 0

    spent = -sum(t.amount_cents for t in spending)
    spent_before_today = -sum(t.amount_cents for t in spending if t.day < today)
    spent_today = spent - spent_before_today
    remaining = budget - spent_before_today
    allowance = max(0, remaining // days_left) if days_left else 0
    left_today = allowance - spent_today

    if spent > budget:
        status = "over"
    elif spent > budget * elapsed / days_in_month:
        status = "warning"
    else:
        status = "ok"

    # Day-by-day spending and cumulative pace vs. the even-spend line.
    by_day: dict[date, int] = defaultdict(int)
    for t in spending:
        by_day[t.day] -= t.amount_cents
    last_data_day = max((t.day for t in month_tx), default=first)
    # Stop the curves at the last known operation: after it the statement is simply not in yet.
    plot_until = min(today, last_data_day) if current_month else last
    daily, running = [], 0
    for i in range(days_in_month):
        d = first + timedelta(days=i)
        running += by_day.get(d, 0)
        daily.append({
            "date": d.isoformat(),
            "spent_cents": by_day.get(d, 0) if d <= plot_until else None,
            "cumulative_cents": running if d <= plot_until else None,
            "plan_cents": round(budget * (i + 1) / days_in_month),
        })

    # Categories: budgeted ones first, then everything else that was spent on.
    per_cat: dict[str, dict] = {}
    for t in spending:
        c = per_cat.setdefault(t.category, {"spent_cents": 0, "count": 0})
        c["spent_cents"] -= t.amount_cents
        c["count"] += 1
    categories = []
    for cat in rules.categories:
        if cat.kind not in SPENDING_KINDS:
            continue
        stats = per_cat.get(cat.name, {"spent_cents": 0, "count": 0})
        cat_budget = rules.category_budgets_eur.get(cat.name)
        limit = eur_to_cents(cat_budget) if cat_budget is not None else None
        if limit is None and stats["count"] == 0:
            continue
        if limit is None:
            cat_status = "none"
        elif limit == 0:
            cat_status = "over" if stats["spent_cents"] > 0 else "ok"
        else:
            cat_status = _status(stats["spent_cents"] / limit, rules)
        categories.append({
            "name": cat.name, "icon": cat.icon, "kind": cat.kind,
            "spent_cents": stats["spent_cents"], "count": stats["count"],
            "budget_cents": limit, "status": cat_status,
        })
    categories.sort(key=lambda c: (c["budget_cents"] is None, -c["spent_cents"]))

    merchants: dict[str, dict] = {}
    for t in spending:
        m = merchants.setdefault(t.merchant, {"name": t.merchant, "spent_cents": 0, "count": 0,
                                               "icon": rules.category(t.category).icon})
        m["spent_cents"] -= t.amount_cents
        m["count"] += 1
    top_merchants = sorted(merchants.values(), key=lambda m: -m["spent_cents"])[:10]

    week_start = today - timedelta(days=today.weekday())
    leaks = []
    for leak in rules.leaks:
        hits = [t for t in spending if t.amount_cents < 0 and _leak_matches(leak, t)]
        total = -sum(t.amount_cents for t in hits)
        projected = round(total * days_in_month / elapsed) if current_month and elapsed else total
        target = eur_to_cents(leak.target_eur)
        leaks.append({
            "name": leak.name, "icon": leak.icon, "count": len(hits), "spent_cents": total,
            "week_count": sum(1 for t in hits if t.day >= week_start),
            "projected_cents": projected, "target_cents": target,
            "saving_cents": max(0, projected - target),
            "top": sorted({t.merchant for t in hits}, key=lambda m: -sum(-t.amount_cents for t in hits if t.merchant == m))[:3],
        })
    leaks.sort(key=lambda l: -l["saving_cents"])

    # Autonomy: tracked balances minus reserved money, divided by the monthly burn.
    balances = [
        {"name": f"LCL {r['name']}", "cents": r["closing_balance_cents"], "as_of": r["period_end"], "source": "relevé"}
        for r in conn.execute(
            "SELECT a.name, i.closing_balance_cents, i.period_end FROM accounts a"
            " JOIN imports i ON i.account_id = a.id"
            " WHERE i.id = (SELECT id FROM imports WHERE account_id = a.id ORDER BY period_end DESC, id DESC LIMIT 1)"
        )
    ] + [{"name": m.name, "cents": eur_to_cents(m.eur), "as_of": m.as_of, "source": "déclaré"}
         for m in rules.manual_accounts]
    total_balance = sum(b["cents"] for b in balances)
    reserved = sum(line.cents for line in rules.budget.reserved)
    available = total_balance - reserved
    fixed = sum(line.cents for line in rules.budget.fixed_charges)
    income = sum(line.cents for line in rules.budget.fixed_income)
    pace_variable = round(spent / elapsed * AVG_DAYS_PER_MONTH) if elapsed else spent
    burn_now = fixed - income + pace_variable
    burn_plan = fixed - income + budget

    def months(burn: int) -> float | None:
        return round(max(available, 0) / burn, 1) if burn > 0 else None

    # Is the month fully covered by imported statements? (Card dates can pull a few
    # operations into a month whose statement was never imported.)
    covered_days = set()
    for r in conn.execute("SELECT period_start, period_end FROM imports"):
        start, end = date.fromisoformat(r["period_start"]), date.fromisoformat(r["period_end"])
        d = max(start, first)
        while d <= min(end, last):
            covered_days.add(d)
            d += timedelta(days=1)
    needed = (min(today, last) - first).days + 1 if first <= today else 0
    covered = sum(1 for d in covered_days if d <= today)
    coverage = "none" if not covered_days else "complete" if covered >= needed else "partial"

    return {
        "month": month,
        "today": today.isoformat(),
        "coverage": coverage,
        "data_until": last_data_day.isoformat(),
        "hero": {
            "allowance_cents": allowance,
            "spent_today_cents": spent_today,
            "left_today_cents": left_today,
            "status": status,
            "days_left": days_left,
        },
        "month_totals": {
            "budget_cents": budget,
            "spent_cents": spent,
            "remaining_cents": budget - spent,
            "elapsed_days": elapsed,
            "days_in_month": days_in_month,
            "projected_cents": round(spent * days_in_month / elapsed) if current_month and elapsed else spent,
            "income_cents": sum(t.amount_cents for t in month_tx if t.kind == "income"),
            "fixed_paid_cents": -sum(t.amount_cents for t in month_tx if t.kind == "fixed"),
            "regretted_cents": -sum(t.amount_cents for t in spending if t.regretted),
        },
        "daily": daily,
        "categories": categories,
        "top_merchants": top_merchants,
        "leaks": leaks,
        "autonomy": {
            "balances": balances,
            "total_cents": total_balance,
            "reserved_cents": reserved,
            "available_cents": available,
            "shortfall_cents": max(0, -available),
            "burn_now_cents": burn_now,
            "burn_plan_cents": burn_plan,
            "months_now": months(burn_now),
            "months_plan": months(burn_plan),
        },
        "unclassified_count": sum(1 for t in month_tx if t.kind == "unclassified"),
    }


def transactions(conn: sqlite3.Connection, rules: Rules, month: str | None, category: str | None,
                 query: str | None) -> list[dict]:
    items = load_transactions(conn)
    if month:
        first, last = _month_bounds(month)
        items = [t for t in items if first <= t.day <= last]
    if category:
        items = [t for t in items if t.category == category]
    if query:
        q = query.lower()
        items = [t for t in items if q in t.merchant.lower() or q in t.label.lower()]
    return [
        {"id": t.id, "date": t.day.isoformat(), "merchant": t.merchant, "label": t.label,
         "amount_cents": t.amount_cents, "category": t.category, "kind": t.kind,
         "icon": rules.category(t.category).icon, "regretted": t.regretted, "source": t.source}
        for t in items
    ]
