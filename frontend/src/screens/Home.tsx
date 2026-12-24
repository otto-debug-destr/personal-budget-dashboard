import type { Summary, Tx } from "../api";
import { DailyBars } from "../components/DailyBars";
import { PaceChart } from "../components/PaceChart";
import { TxRow } from "../components/Transactions";
import { Badge, Card, Meter, StatusChip } from "../components/ui";
import { decimal, eur, plural, shortDay } from "../format";

export function Home({ s, recent, onOpenTx, goTo }: {
  s: Summary; recent: Tx[]; onOpenTx: (tx: Tx) => void;
  goTo: (tab: "spending" | "budgets" | "leaks", filter?: { day?: string; category?: string }) => void;
}) {
  const m = s.month_totals;
  const over = m.spent_cents > m.budget_cents;
  const expectedNow = Math.round((m.budget_cents * m.elapsed_days) / m.days_in_month);
  const dailyBudget = Math.round(m.budget_cents / m.days_in_month);
  const worstBudget = s.categories
    .filter((c) => c.budget_cents !== null && c.budget_cents > 0)
    .sort((a, b) => b.spent_cents / b.budget_cents! - a.spent_cents / a.budget_cents!)[0];
  const topLeak = s.leaks[0];
  const a = s.autonomy;
  const currentMonth = s.today.slice(0, 7);
  const period = s.month < currentMonth ? "past" : s.month > currentMonth ? "future" : "current";
  const monthName = new Date(`${s.month}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long" });

  return (
    <>
      <section className={`hero hero-${period === "future" ? "none" : s.hero.status}`}>
        {period === "future" ? (
          <>
            <p className="hero-label">{monthName} n'a pas encore commencé</p>
            <p className="hero-number">{eur(m.budget_cents)}</p>
            <StatusChip status="none" label="Budget prévu" />
          </>
        ) : period === "past" ? (
          <>
            <p className="hero-label">Dépensé en {monthName}</p>
            <p className="hero-number">{eur(m.spent_cents)}</p>
            {s.coverage === "complete" ? (
              <StatusChip status={over ? "over" : "ok"}
                label={over ? `Dépassé de ${eur(m.spent_cents - m.budget_cents)}` : `${eur(m.budget_cents - m.spent_cents)} économisés`} />
            ) : (
              <>
                <StatusChip status="none" label="Relevé manquant" />
                <p className="muted small">Importe le relevé de {monthName} pour un bilan complet.</p>
              </>
            )}
          </>
        ) : over ? (
          <>
            <p className="hero-label">Budget du mois dépassé de</p>
            <p className="hero-number">{eur(m.spent_cents - m.budget_cents)}</p>
            <StatusChip status="over" label="Dépassé · 0 € dispo par jour" />
          </>
        ) : (
          <>
            <p className="hero-label">Aujourd'hui tu peux encore dépenser</p>
            <p className="hero-number">{eur(Math.max(0, s.hero.left_today_cents))}</p>
            <StatusChip status={s.hero.status} />
          </>
        )}
        <div className="hero-month">
          <div className="hero-month-row">
            <span><strong>{eur(m.spent_cents)}</strong> dépensés</span>
            <span className="muted">sur {eur(m.budget_cents)}</span>
          </div>
          <Meter value={m.spent_cents} max={m.budget_cents} status={period === "future" ? "none" : s.hero.status}
            tick={period === "current" ? expectedNow : undefined} />
          {period === "current" && (
            <>
              <div className="hero-month-row small muted">
                <span>▏= rythme prévu ({eur(expectedNow)})</span>
                <span>{plural(s.hero.days_left, "jour restant", "jours restants")}</span>
              </div>
              <p className="projection">
                À ce rythme : <strong>{eur(m.projected_cents)}</strong> fin {monthName} <Badge>estimation</Badge>
              </p>
            </>
          )}
        </div>
      </section>

      <div className="insights">
        {topLeak && topLeak.saving_cents > 0 && (
          <button className="insight" onClick={() => goTo("leaks")}>
            <span className="insight-kicker"><span aria-hidden>{topLeak.icon}</span> Fuite n°1</span>
            <strong className="insight-value">{eur(topLeak.spent_cents)}</strong>
            <span className="insight-sub">{topLeak.name} · {plural(topLeak.count, "achat", "achats")}</span>
          </button>
        )}
        {worstBudget && (
          <button className="insight" onClick={() => goTo("budgets")}>
            <span className="insight-kicker"><span aria-hidden>{worstBudget.icon}</span> Plus serré</span>
            <strong className="insight-value">{eur(worstBudget.spent_cents)}</strong>
            <span className="insight-sub">sur {eur(worstBudget.budget_cents!)} · {worstBudget.name}</span>
          </button>
        )}
        <button className={`insight ${a.shortfall_cents > 0 ? "insight-alert" : ""}`} onClick={() => goTo("leaks")}>
          <span className="insight-kicker"><span aria-hidden>⏳</span> Autonomie</span>
          <strong className="insight-value">{decimal(a.months_now)} mois</strong>
          <span className="insight-sub">
            {a.shortfall_cents > 0 ? `✕ Réserve scolarité entamée : il manque ${eur(a.shortfall_cents)}` : `${decimal(a.months_plan)} si budget tenu`}
          </span>
        </button>
      </div>

      <Card title="Rythme du mois">
        <PaceChart daily={s.daily} />
      </Card>

      <Card title="Dépenses par jour">
        <DailyBars daily={s.daily} dailyBudget={dailyBudget} onPick={(day) => goTo("spending", { day })} />
      </Card>

      {s.unclassified_count > 0 && (
        <button className="todo" onClick={() => goTo("spending", { category: "Autre" })}>
          <span>❔</span>
          <span><strong>{plural(s.unclassified_count, "opération", "opérations")} à classer</strong>
            <span className="muted small"> · 1 tap chacune, l'appli retient</span></span>
          <span aria-hidden>›</span>
        </button>
      )}

      <Card title="Dernières opérations" action={<button className="link" onClick={() => goTo("spending")}>Tout voir</button>}>
        <div className="tx-flat">{recent.slice(0, 6).map((tx) => <TxRow key={tx.id} tx={tx} onOpen={onOpenTx} />)}</div>
        <p className="muted small foot">Relevé à jour jusqu'au {shortDay(s.data_until)}</p>
      </Card>
    </>
  );
}
