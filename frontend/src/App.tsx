import { useCallback, useEffect, useRef, useState } from "react";
import { api, AuthRequired, type Category, type Summary, type Tx } from "./api";
import { Login } from "./screens/Login";
import { QuickAdd, TxSheet } from "./components/Transactions";
import { monthLabel, plural } from "./format";
import { Budgets } from "./screens/Budgets";
import { Home } from "./screens/Home";
import { Leaks } from "./screens/Leaks";
import { Spending } from "./screens/Spending";

type Tab = "home" | "spending" | "budgets" | "leaks";
type Filter = { day?: string; category?: string };

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: "home", icon: "◎", label: "Aujourd'hui" },
  { id: "spending", icon: "≡", label: "Dépenses" },
  { id: "budgets", icon: "▤", label: "Budgets" },
  { id: "leaks", icon: "◔", label: "Fuites" },
];

const shiftMonth = (month: string, delta: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export default function App() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState<Tab>("home");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [txs, setTxs] = useState<Tx[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [filter, setFilter] = useState<Filter>({});
  const [openTx, setOpenTx] = useState<Tx | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [needLogin, setNeedLogin] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const [s, t] = await Promise.all([api.summary(month), api.transactions(month)]);
      setSummary(s); setTxs(t); setError(""); setNeedLogin(false);
    } catch (e) {
      if (e instanceof AuthRequired) setNeedLogin(true);
      else setError((e as Error).message);
    }
  }, [month]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!needLogin) api.categories().then(setCategories).catch(() => {});
  }, [needLogin]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  const notify = (msg: string) => { setToast(msg); load(); };
  const goTo = (t: Tab, f: Filter = {}) => { setTab(t); setFilter(f); window.scrollTo(0, 0); };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = await api.importFile(file);
      notify(`${plural(r.added, "opération ajoutée", "opérations ajoutées")} · ${plural(r.duplicates, "doublon ignoré", "doublons ignorés")} · totaux OK`);
    } catch (e) {
      setToast(`Import refusé : ${(e as Error).message}`);
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  if (needLogin) return <Login onDone={load} />;

  return (
    <div className="app">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent">‹</button>
        <h1>{monthLabel(month)}</h1>
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mois suivant">›</button>
        <button className="import-btn" onClick={() => fileRef.current?.click()}>Importer</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel,text/plain" hidden onChange={(e) => onImport(e.target.files?.[0])} />
      </header>

      <main className="content">
        {error && <p className="banner-error">✕ {error}</p>}
        {!summary && !error && <p className="muted">Chargement…</p>}
        {summary && tab === "home" && <Home s={summary} recent={txs} onOpenTx={setOpenTx} goTo={goTo} />}
        {summary && tab === "spending" && (
          <Spending items={txs} categories={categories} filter={filter} setFilter={setFilter} onOpenTx={setOpenTx} />
        )}
        {summary && tab === "budgets" && <Budgets s={summary} openCategory={(category) => goTo("spending", { category })} />}
        {summary && tab === "leaks" && <Leaks s={summary} />}
      </main>

      <button className="fab" onClick={() => setAdding(true)} aria-label="Ajouter une dépense">+</button>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? "tab-on" : ""}`} onClick={() => goTo(t.id)}
            aria-current={tab === t.id ? "page" : undefined}>
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <TxSheet tx={openTx} categories={categories} onClose={() => setOpenTx(null)} onChanged={notify} />
      <QuickAdd open={adding} categories={categories} onClose={() => setAdding(false)} onSaved={notify} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
