export type Status = "ok" | "warning" | "over" | "none";

export type Daily = { date: string; spent_cents: number | null; cumulative_cents: number | null; plan_cents: number };
export type CategoryStat = {
  name: string; icon: string; kind: string; spent_cents: number; count: number;
  budget_cents: number | null; status: Status;
};
export type Leak = {
  name: string; icon: string; count: number; spent_cents: number; week_count: number;
  projected_cents: number; target_cents: number; saving_cents: number; top: string[];
};
export type Balance = { name: string; cents: number; as_of: string; source: string };
export type Summary = {
  month: string; today: string; data_until: string; coverage: "complete" | "partial" | "none";
  hero: { allowance_cents: number; spent_today_cents: number; left_today_cents: number; status: Status; days_left: number };
  month_totals: {
    budget_cents: number; spent_cents: number; remaining_cents: number; elapsed_days: number;
    days_in_month: number; projected_cents: number; income_cents: number; fixed_paid_cents: number;
    regretted_cents: number;
  };
  daily: Daily[];
  categories: CategoryStat[];
  top_merchants: { name: string; icon: string; spent_cents: number; count: number }[];
  leaks: Leak[];
  autonomy: {
    balances: Balance[]; total_cents: number; reserved_cents: number; available_cents: number;
    burn_now_cents: number; burn_plan_cents: number; months_now: number | null; months_plan: number | null;
    shortfall_cents: number;
  };
  unclassified_count: number;
};
export type Tx = {
  id: number; date: string; merchant: string; label: string; amount_cents: number;
  category: string; kind: string; icon: string; regretted: boolean; source: string;
};
export type Category = { name: string; icon: string; kind: string };

export class AuthRequired extends Error {}

async function json<T>(res: Response): Promise<T> {
  if (res.status === 401 && !res.url.endsWith("/api/login")) throw new AuthRequired("connexion requise");
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ?? `Erreur ${res.status}`);
  }
  return res.json();
}

export const api = {
  login: (password: string) =>
    fetch("/api/login", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
    }).then((r) => json<{ ok: boolean }>(r)),
  summary: (month: string) => fetch(`/api/summary?month=${month}`).then((r) => json<Summary>(r)),
  transactions: (month: string) => fetch(`/api/transactions?month=${month}`).then((r) => json<Tx[]>(r)),
  categories: () => fetch("/api/categories").then((r) => json<Category[]>(r)),
  patch: (id: number, body: { category?: string; regretted?: boolean }) =>
    fetch(`/api/transactions/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).then((r) => json<{ changed: number }>(r)),
  add: (body: { amount_eur: string; category: string; merchant?: string }) =>
    fetch("/api/transactions", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).then((r) => json<{ id: number }>(r)),
  importFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return fetch("/api/import", { method: "POST", body: form }).then((r) =>
      json<{ operations: number; added: number; duplicates: number }>(r),
    );
  },
};
