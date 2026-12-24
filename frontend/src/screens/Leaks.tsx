import type { Summary } from "../api";
import { Badge, Card, StatusChip } from "../components/ui";
import { decimal, eur, plural, shortDay } from "../format";

export function Leaks({ s }: { s: Summary }) {
  const a = s.autonomy;
  return (
    <>
      <p className="intro">Les petites dépenses qui s'additionnent. Projection sur le mois au rythme actuel <Badge>estimation</Badge></p>
      <div className="leak-grid">
        {s.leaks.filter((l) => l.count > 0).map((l) => (
          <section key={l.name} className="leak">
            <header className="leak-head">
              <span className="leak-icon" aria-hidden>{l.icon}</span>
              <span className="leak-name">{l.name}</span>
            </header>
            <p className="leak-count">{plural(l.count, "achat", "achats")}</p>
            <p className="leak-total">{eur(l.spent_cents)} <span className="muted small">ce mois</span></p>
            <dl className="leak-facts small">
              <div><dt>Cette semaine</dt><dd>{l.week_count}</dd></div>
              <div><dt>Fin du mois</dt><dd>≈ {eur(l.projected_cents)}</dd></div>
              <div><dt>Objectif</dt><dd>{eur(l.target_cents)}</dd></div>
            </dl>
            {l.saving_cents > 0 && <p className="leak-saving">Économie possible : <strong>{eur(l.saving_cents)}/mois</strong></p>}
            {l.top.length > 0 && <p className="muted small">Surtout : {l.top.join(", ")}</p>}
          </section>
        ))}
      </div>

      <Card title="Autonomie">
        <div className="auto-big">
          <div><strong>{decimal(a.months_now)}</strong><span className="muted small">mois au rythme actuel</span></div>
          <div><strong>{decimal(a.months_plan)}</strong><span className="muted small">mois si budget tenu</span></div>
        </div>
        <Badge>estimation</Badge>
        {a.shortfall_cents > 0 && (
          <p className="shortfall">
            <StatusChip status="over" label="Réserve entamée" /> Il manque <strong>{eur(a.shortfall_cents)}</strong> pour couvrir
            les {eur(a.reserved_cents)} de scolarité. Plus rien n'est vraiment disponible.
          </p>
        )}
        <dl className="auto-lines small">
          {a.balances.map((b) => (
            <div key={b.name}><dt>{b.name} <span className="muted">({b.source}, {shortDay(b.as_of)})</span></dt><dd>{eur(b.cents)}</dd></div>
          ))}
          <div><dt>Réservé (scolarité)</dt><dd>−{eur(a.reserved_cents)}</dd></div>
          <div className="auto-total"><dt>Vraiment disponible</dt><dd>{eur(a.available_cents)}</dd></div>
          <div><dt>Sorties nettes / mois au rythme actuel</dt><dd>{eur(a.burn_now_cents)}</dd></div>
          <div><dt>Sorties nettes / mois si budget tenu</dt><dd>{eur(a.burn_plan_cents)}</dd></div>
        </dl>
      </Card>
    </>
  );
}
