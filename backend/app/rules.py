"""Load and validate config/rules.yaml. Euro amounts become integer cents."""

import re
from decimal import Decimal
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field, field_validator

CategoryKind = Literal["fixed", "variable", "leak", "excluded", "to_trace", "income", "unclassified"]


def eur_to_cents(value: float | int | str) -> int:
    return int((Decimal(str(value)) * 100).to_integral_value())


class Line(BaseModel):
    name: str
    eur: Decimal

    @property
    def cents(self) -> int:
        return eur_to_cents(self.eur)


class ExpectedIncome(Line):
    period: Literal["month", "year", "once"] = "once"
    certain: bool = False


class Loan(BaseModel):
    principal_eur: Decimal
    first_installment: str


class Budget(BaseModel):
    variable_monthly_eur: Decimal
    fixed_charges: list[Line] = []
    fixed_income: list[Line] = []
    reserved: list[Line] = []
    expected_income: list[ExpectedIncome] = []
    loan: Loan | None = None


def _check_patterns(patterns: list[str]) -> list[str]:
    for p in patterns:
        re.compile(p, re.IGNORECASE)
    return patterns


class Category(BaseModel):
    name: str
    kind: CategoryKind
    icon: str = "•"
    patterns: list[str] = []

    validate_patterns = field_validator("patterns")(_check_patterns)


class Merchant(BaseModel):
    pattern: str
    name: str

    validate_patterns = field_validator("pattern")(lambda p: _check_patterns([p])[0])


class Leak(BaseModel):
    name: str
    icon: str = "•"
    patterns: list[str] = []
    categories: list[str] = []
    max_eur: Decimal | None = None
    target_eur: Decimal = Decimal(0)

    validate_patterns = field_validator("patterns")(_check_patterns)


class ManualAccount(BaseModel):
    name: str
    eur: Decimal
    as_of: str


class SavingsProduct(BaseModel):
    name: str
    rate: Decimal
    cap_eur: Decimal | None = None
    until: str | None = None


class Savings(BaseModel):
    rates_updated: str
    current_account_reserve_extra_eur: Decimal
    order: list[SavingsProduct]


class Rules(BaseModel):
    budget: Budget
    manual_accounts: list[ManualAccount] = []
    category_budgets_eur: dict[str, Decimal]
    categories: list[Category] = Field(min_length=1)
    merchants: list[Merchant] = []
    leaks: list[Leak] = []
    thresholds: dict[str, float]
    savings: Savings

    @field_validator("category_budgets_eur")
    @classmethod
    def budgets_non_negative(cls, budgets: dict[str, Decimal]) -> dict[str, Decimal]:
        for name, amount in budgets.items():
            if amount < 0:
                raise ValueError(f"negative budget for {name}")
        return budgets

    def category(self, name: str) -> Category:
        found = next((c for c in self.categories if c.name == name), None)
        return found or Category(name=name, kind="unclassified")

    @property
    def fallback_category(self) -> str:
        return next((c.name for c in self.categories if c.kind == "unclassified"), "Autre")

    def categorize(self, label: str, corrections: list[tuple[str, str]] = ()) -> str:
        """Manual corrections (pattern, category) win; then rules.yaml order; else unclassified."""
        for pattern, name in corrections:
            if re.search(pattern, label, re.IGNORECASE):
                return name
        for cat in self.categories:
            if any(re.search(p, label, re.IGNORECASE) for p in cat.patterns):
                return cat.name
        return self.fallback_category

    def merchant_name(self, label: str) -> str:
        for m in self.merchants:
            if re.search(m.pattern, label, re.IGNORECASE):
                return m.name
        return clean_label(label).title()


_CARD_PREFIX = re.compile(r"^(CB|PRLV SEPA|VIR INST|VIR SEPA|VIREMENT)\s+", re.IGNORECASE)
_TRAILING_DATE = re.compile(r"\s+\d{2}/\d{2}/\d{2}\s*$")


def clean_label(label: str) -> str:
    """'CB  PIZZA TIMES      01/10/26' -> 'PIZZA TIMES'."""
    text = _TRAILING_DATE.sub("", label.strip())
    text = _CARD_PREFIX.sub("", text)
    return re.sub(r"\s+", " ", text).strip()


def load_rules(path: Path) -> Rules:
    with path.open(encoding="utf-8") as f:
        rules = Rules.model_validate(yaml.safe_load(f))
    names = {c.name for c in rules.categories}
    unknown = (set(rules.category_budgets_eur) | {n for leak in rules.leaks for n in leak.categories}) - names
    if unknown:
        raise ValueError(f"budgets for unknown categories: {sorted(unknown)}")
    return rules
