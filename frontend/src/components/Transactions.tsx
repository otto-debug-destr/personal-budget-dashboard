import { useState } from "react";
import { api, type Category, type Tx } from "../api";
import { dayLabel, eurExact, signed } from "../format";
import { Sheet } from "./ui";

export function TxRow({ tx, onOpen }: { tx: Tx; onOpen: (tx: Tx) => void }) {
  const income = tx.amount_cents > 0;
  return (
    <button className="tx" onClick={() => onOpen(tx)}>
      <span className="tx-icon" aria-hidden>{tx.icon}</span>
      <span className="tx-main">
        <span className="tx-merchant">{tx.merchant}</span>
        <span className={`tx-cat ${tx.kind === "unclassified" ? "tx-cat-todo" : ""}`}>
          {tx.kind === "unclassified" ? "À classer" : tx.category}
          {tx.regretted && " · regretté"}
          {tx.source === "manual" && " · saisie"}
        </span>
      </span>
      <span className={`tx-amount ${income ? "tx-income" : ""}`}>{signed(tx.amount_cents)}</span>
    </button>
  );
}

/** Operations grouped by day, newest first, with the day's net total. */
export function TxList({ items, onOpen }: { items: Tx[]; onOpen: (tx: Tx) => void }) {
  const groups: { date: string; items: Tx[] }[] = [];
  for (const tx of items) {
    const last = groups[groups.length - 1];
    if (last?.date === tx.date) last.items.push(tx);
    else groups.push({ date: tx.date, items: [tx] });
  }
  if (!items.length) return <p className="empty">Aucune opération.</p>;
  return (
    <div className="tx-groups">
      {groups.map((g) => {
        const out = -g.items.filter((t) => t.amount_cents < 0).reduce((s, t) => s + t.amount_cents, 0);
        return (
          <section key={g.date} className="tx-group">
            <header className="tx-day">
              <span>{dayLabel(g.date)}</span>
              <span>{out ? `−${eurExact(out)}` : ""}</span>
            </header>
            {g.items.map((tx) => <TxRow key={tx.id} tx={tx} onOpen={onOpen} />)}
          </section>
        );
      })}
    </div>
  );
}

// Everyday categories first, fixed charges last.
const PICK_ORDER: Record<string, number> = { variable: 0, leak: 1, to_trace: 2, fixed: 3 };

/** Detail of one operation: change its category (creates a rule) or mark it regretted. */
export function TxSheet({ tx, categories, onClose, onChanged }: {
  tx: Tx | null; categories: Category[]; onClose: () => void; onChanged: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!tx) return null;
  const choose = async (category: string) => {
    if (category === tx.category) return;
    setBusy(true);
    try {
      const { changed } = await api.patch(tx.id, { category });
      onChanged(changed > 1 ? `${changed} opérations « ${tx.merchant} » rangées dans ${category}` : `Rangé dans ${category}`);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const toggleRegret = async () => {
    await api.patch(tx.id, { regretted: !tx.regretted });
    onChanged(tx.regretted ? "Retiré des regrets" : "Marqué comme regretté");
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={tx.merchant}>
      <div className="tx-detail">
        <p className="tx-detail-amount">{signed(tx.amount_cents)}</p>
        <p className="muted">{dayLabel(tx.date)}</p>
        <p className="tx-raw">{tx.label}</p>
      </div>
      {tx.amount_cents < 0 && (
        <button className={`regret ${tx.regretted ? "regret-on" : ""}`} onClick={toggleRegret}>
          {tx.regretted ? "😣 Regretté — annuler" : "😣 Je regrette cet achat"}
        </button>
      )}
      <h3 className="sheet-sub">Catégorie</h3>
      <p className="muted small">Ton choix devient une règle : les prochains « {tx.merchant} » iront au même endroit.</p>
      <div className="cat-grid">
        {categories.filter((c) => c.kind in PICK_ORDER)
          .sort((a, b) => PICK_ORDER[a.kind] - PICK_ORDER[b.kind]).map((c) => (
          <button key={c.name} disabled={busy}
            className={`cat-pick ${c.name === tx.category ? "cat-pick-on" : ""}`} onClick={() => choose(c.name)}>
            <span aria-hidden>{c.icon}</span>{c.name}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const QUICK = ["Restos et fast-food", "Courses", "Sorties et bars", "Transport quotidien", "Plaisir libre",
  "Shopping", "Santé", "Espèces"];

/** Quick entry: amount + one category tap. Mostly for cash. */
export function QuickAdd({ open, categories, onClose, onSaved }: {
  open: boolean; categories: Category[]; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [error, setError] = useState("");
  const valid = /^\d+([.,]\d{1,2})?$/.test(amount.trim()) && parseFloat(amount.replace(",", ".")) > 0;
  const save = async (category: string) => {
    if (!valid) return setError("Entre d'abord un montant");
    try {
      await api.add({ amount_eur: amount.trim().replace(",", "."), category, merchant: merchant.trim() || undefined });
      onSaved(`${amount} € ajouté en ${category}`);
      setAmount(""); setMerchant(""); setError("");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const quick = QUICK.map((n) => categories.find((c) => c.name === n)).filter(Boolean) as Category[];
  return (
    <Sheet open={open} onClose={onClose} title="Nouvelle dépense">
      <label className="amount-field">
        <input autoFocus inputMode="decimal" placeholder="0" value={amount}
          onChange={(e) => { setAmount(e.target.value); setError(""); }} aria-label="Montant en euros" />
        <span>€</span>
      </label>
      <input className="text-field" placeholder="Où ? (facultatif)" value={merchant}
        onChange={(e) => setMerchant(e.target.value)} />
      {error && <p className="form-error">{error}</p>}
      <p className="muted small">Touche une catégorie pour enregistrer.</p>
      <div className="cat-grid">
        {quick.map((c) => (
          <button key={c.name} className="cat-pick" onClick={() => save(c.name)} disabled={!valid}>
            <span aria-hidden>{c.icon}</span>{c.name}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
