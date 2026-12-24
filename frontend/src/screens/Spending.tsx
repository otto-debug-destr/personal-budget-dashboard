import { useMemo, useState } from "react";
import type { Category, Tx } from "../api";
import { TxList } from "../components/Transactions";
import { dayLabel, eur } from "../format";

export function Spending({ items, categories, filter, setFilter, onOpenTx }: {
  items: Tx[]; categories: Category[];
  filter: { day?: string; category?: string }; setFilter: (f: { day?: string; category?: string }) => void;
  onOpenTx: (tx: Tx) => void;
}) {
  const [q, setQ] = useState("");
  const used = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((t) => counts.set(t.category, (counts.get(t.category) ?? 0) + 1));
    return categories.filter((c) => counts.has(c.name)).sort((a, b) => counts.get(b.name)! - counts.get(a.name)!);
  }, [items, categories]);

  const shown = items.filter((t) =>
    (!filter.category || t.category === filter.category) &&
    (!filter.day || t.date === filter.day) &&
    (!q || `${t.merchant} ${t.label}`.toLowerCase().includes(q.toLowerCase())));
  const out = Math.abs(shown.filter((t) => t.amount_cents < 0).reduce((s, t) => s + t.amount_cents, 0));
  const inc = shown.filter((t) => t.amount_cents > 0).reduce((s, t) => s + t.amount_cents, 0);

  return (
    <>
      <input className="search" type="search" placeholder="Rechercher un commerçant…" value={q}
        onChange={(e) => setQ(e.target.value)} />
      <div className="chips" role="toolbar" aria-label="Filtrer par catégorie">
        <button className={`filter ${!filter.category ? "filter-on" : ""}`} onClick={() => setFilter({ day: filter.day })}>Tout</button>
        {used.map((c) => (
          <button key={c.name} className={`filter ${filter.category === c.name ? "filter-on" : ""}`}
            onClick={() => setFilter({ day: filter.day, category: c.name })}>
            {c.icon} {c.kind === "unclassified" ? "À classer" : c.name}
          </button>
        ))}
      </div>
      {filter.day && (
        <button className="filter filter-on day-filter" onClick={() => setFilter({ category: filter.category })}>
          {dayLabel(filter.day)} ✕
        </button>
      )}
      <div className="totals">
        <div><span className="muted small">Sorties</span><strong>{eur(out)}</strong></div>
        <div><span className="muted small">Entrées</span><strong>{eur(inc)}</strong></div>
        <div><span className="muted small">Opérations</span><strong>{shown.length}</strong></div>
      </div>
      <TxList items={shown} onOpen={onOpenTx} />
    </>
  );
}
