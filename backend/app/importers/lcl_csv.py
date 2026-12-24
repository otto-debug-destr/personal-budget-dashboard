"""Parser for the CSV export of the LCL customer area.

Observed layout (separator ';', French decimals):
    01/10/2026;9794,57;;06600 592377W                       <- opening balance
    01/10/2026;-9,37;Carte;;CB  1v1chat.me  29/09/26;;0;Divers
    06/10/2026;4600;Virement;;;VIREMENT ECOLE;;              <- label in column 6
    17/10/2026;12951,53;;06600 592377W                      <- closing balance
"""

import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

_CARD_DATE = re.compile(r"(\d{2})/(\d{2})/(\d{2})\s*$")


class StatementError(ValueError):
    pass


@dataclass
class Row:
    op_date: date
    amount_cents: int
    label: str
    purchase_date: date | None


@dataclass
class Statement:
    account_number: str
    opening_date: date
    opening_cents: int
    closing_date: date
    closing_cents: int
    rows: list[Row] = field(default_factory=list)

    @property
    def total_cents(self) -> int:
        return sum(r.amount_cents for r in self.rows)


def parse_amount(text: str) -> int:
    clean = text.replace(" ", "").replace(" ", "").replace(",", ".")
    return int((Decimal(clean) * 100).to_integral_value())


def _parse_date(text: str) -> date:
    return datetime.strptime(text.strip(), "%d/%m/%Y").date()


def _purchase_date(label: str) -> date | None:
    m = _CARD_DATE.search(label)
    if not m:
        return None
    day, month, year = (int(x) for x in m.groups())
    try:
        return date(2000 + year, month, day)
    except ValueError:
        return None


def decode(raw: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise StatementError("encodage du fichier non reconnu")


def parse(text: str) -> Statement:
    balances: list[tuple[date, int, str]] = []
    rows: list[Row] = []
    for line_no, line in enumerate(text.splitlines(), start=1):
        if not line.strip():
            continue
        cols = line.split(";")
        if len(cols) < 4:
            raise StatementError(f"ligne {line_no} illisible")
        op_date, amount = _parse_date(cols[0]), parse_amount(cols[1])
        # Balance lines carry the account number in column 4 and nothing else.
        if not cols[2].strip() and cols[3].strip() and len(cols) == 4:
            balances.append((op_date, amount, cols[3].strip()))
            continue
        label = " ".join(c.strip() for c in cols[4:6] if c.strip())
        if not label:
            raise StatementError(f"ligne {line_no} sans libellé")
        rows.append(Row(op_date, amount, re.sub(r"\s{2,}", "  ", label), _purchase_date(label)))

    if len(balances) != 2:
        raise StatementError("soldes de début et de fin introuvables")
    (open_d, open_c, account), (close_d, close_c, _) = balances
    stmt = Statement(account, open_d, open_c, close_d, close_c, rows)
    if open_c + stmt.total_cents != close_c:
        diff = (close_c - open_c - stmt.total_cents) / 100
        shown = f"{diff:+.2f}".replace(".", ",").replace("-", "−")
        raise StatementError(f"contrôle des totaux en échec : écart de {shown} € (une ligne manque ou le fichier est modifié)")
    return stmt
