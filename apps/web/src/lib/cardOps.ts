/**
 * 🧾 The KAST card's operations, folded by month (his Dec 30 2026 ask «يمكن أن تُطوى العمليات… وزر إخفاء كل العمليات»): one line
 * a month with what was topped up, paid and withdrawn, opened on a tap; hiding them all only hides them, nothing is deleted.
 */

import type { CardStatementRow } from "./starlinkDebt";

export type CardOpKind = "topup" | "payment" | "withdraw" | "fix";
export type CardOpFilter = "all" | CardOpKind;

export const CARD_OP_FILTERS: { id: CardOpFilter; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "payment", label: "⬇️ تسديد" },
  { id: "topup", label: "⬆️ شحن" },
  { id: "withdraw", label: "💵 سحب" },
  { id: "fix", label: "✏️ تصحيح" },
];

export function cardOpKind(row: CardStatementRow): CardOpKind {
  if (row.type === "payment") return "payment";
  if (row.topUp.via === "reset") return "fix";
  return row.topUp.direction === "out" ? "withdraw" : "topup";
}

export interface CardOpsMonth {
  /** "yyyy-mm" */
  month: string;
  rows: CardStatementRow[];
  /** Dollars of the rows shown, each positive; `fix` is signed. */
  totals: Record<CardOpKind, number>;
}

/** The rows by month, newest first, as given within a month. */
export function cardOpsByMonth(rows: CardStatementRow[]): CardOpsMonth[] {
  const months = new Map<string, CardOpsMonth>();
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    let m = months.get(month);
    if (!m) months.set(month, (m = { month, rows: [], totals: { topup: 0, payment: 0, withdraw: 0, fix: 0 } }));
    m.rows.push(row);
    const kind = cardOpKind(row);
    m.totals[kind] += kind === "fix" ? row.amountUsd : Math.abs(row.amountUsd);
  }
  return [...months.values()].sort((a, b) => b.month.localeCompare(a.month));
}

/** Things with a time (ms) by month, newest first ("" = no time known) - the KAST notices. */
export function byMonth<T extends { at: number }>(list: T[]): { month: string; items: T[] }[] {
  const months = new Map<string, T[]>();
  for (const item of [...list].sort((a, b) => b.at - a.at)) {
    const d = new Date(item.at);
    const month = item.at > 0 ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : "";
    months.set(month, [...(months.get(month) ?? []), item]);
  }
  return [...months].map(([month, items]) => ({ month, items }));
}

const HIDDEN_KEY = "starnet.cardOpsHidden";

/** «🙈 إخفاء العمليات» on this phone. */
export function loadOpsHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveOpsHidden(hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(HIDDEN_KEY, "1");
    else window.localStorage.removeItem(HIDDEN_KEY);
  } catch {
    // storage full - only this opening remembers it
  }
}
