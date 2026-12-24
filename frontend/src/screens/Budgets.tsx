import type { Summary } from "../api";
import { Card, Meter, StatusChip } from "../components/ui";
import { eur, plural } from "../format";

export function Budgets({ s, openCategory }: { s: Summary; openCategory: (name: string) => void }) {
  const budgeted = s.categories.filter((c) => c.budget_cents !== null);
  const free = s.categories.filter((c) => c.budget_cents === null && c.spent_cents !== 0);
  const maxMerchant = Math.max(1, ...s.top_merchants.map((m) => m.spent_cents));
  const m = s.month_totals;

  return (
    <>
      <div className="totals">
        <div><span className="muted small">Budget</span><strong>{eur(m.budget_cents)}</strong></div>
        <div><span className="muted small">Dépensé</span><strong>{eur(m.spent_cents)}</strong></div>
        <div><span className="muted small">{m.remaining_cents >= 0 ? "Reste" : "Dépassement"}</span>
          <strong className={m.remaining_cents < 0 ? "text-over" : ""}>{eur(Math.abs(m.remaining_cents))}</strong></div>
      </div>

      <Card title="Par catégorie">
        {budgeted.map((c) => {
          const left = (c.budget_cents ?? 0) - c.spent_cents;
          return (
            <button key={c.name} className="budget-row" onClick={() => openCategory(c.name)}>
              <div className="budget-top">
                <span className="budget-name"><span aria-hidden>{c.icon}</span> {c.name}</span>
                <StatusChip status={c.status} />
              </div>
              <Meter value={c.spent_cents} max={c.budget_cents ?? 0} status={c.status} />
              <div className="budget-bottom small">
                <span><strong>{eur(c.spent_cents)}</strong> <span className="muted">/ {eur(c.budget_cents ?? 0)}</span></span>
                <span className={left < 0 ? "text-over" : "muted"}>
                  {left >= 0 ? `reste ${eur(left)}` : `+${eur(-left)} au-delà`}
                </span>
              </div>
            </button>
          );
        })}
      </Card>

      {free.length > 0 && (
        <Card title="Hors budget">
          <p className="muted small">Ces dépenses comptent dans les {eur(m.budget_cents)} du mois mais n'ont pas d'enveloppe à elles.</p>
          {free.map((c) => (
            <button key={c.name} className="plain-row" onClick={() => openCategory(c.name)}>
              <span><span aria-hidden>{c.icon}</span> {c.kind === "unclassified" ? "À classer" : c.name}
                <span className="muted small"> · {plural(c.count, "opération", "opérations")}</span></span>
              <strong>{eur(c.spent_cents)}</strong>
            </button>
          ))}
        </Card>
      )}

      <Card title="Top commerçants">
        {s.top_merchants.map((mer) => (
          <div key={mer.name} className="merchant-row">
            <div className="merchant-top">
              <span><span aria-hidden>{mer.icon}</span> {mer.name} <span className="muted small">×{mer.count}</span></span>
              <strong>{eur(mer.spent_cents)}</strong>
            </div>
            <div className="hbar-track"><div className="hbar" style={{ width: `${(mer.spent_cents / maxMerchant) * 100}%` }} /></div>
          </div>
        ))}
      </Card>
    </>
  );
}
