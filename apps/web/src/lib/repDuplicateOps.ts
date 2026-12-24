/**
 * 🔁 The same operation twice on a rep's account (his Nov 29 2026 «ما زالت عمليات المندوب يمكن أن تتكرر، عمليات أضيفها عليه تتكرر وأنا
 * لا أجدها ولا أتعرف عليها»): rows that agree on everything but their id - a settlement of the same kind, amount, currency, day and
 * note; an operation on one of his customers' devices with the same device, amount, currency, day and note; a shipment of one device
 * with the same amount, currency and day. Marked in his statement tables («🔁 تتكرر ×2 · سُجلت 10:02 و10:05»), listed in the sheet.
 * A bot message recorded once is NOT touched (its botId is unique); this only SHOWS - nothing is deleted. Pure.
 */

import type { RepStatementRow } from "./repStore";

export interface RepOpGroup {
  signature: string;
  /** What it is, in words: «له 14,000 سيفا · 2026-11-28». */
  label: string;
  rows: RepStatementRow[];
}

const norm = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const num = (n: number) => String(Math.round(n * 100) / 100);

/** What makes two rows «the same operation»; null = this kind of row is never compared. */
export function opSignature(row: RepStatementRow): string | null {
  switch (row.type) {
    case "settlement": {
      const s = row.settlement;
      // one bot message is recorded once by design (botId) - two rows with different botIds are two messages
      return `S|${s.kind}|${num(s.amount)}|${s.currencyCode}|${s.date}|${norm(s.note)}|${s.toDebt ? "d" : ""}`;
    }
    case "customer": {
      const o = row.op;
      return `C|${o.accountId}|${num(o.amount)}|${o.currency}|${o.date}|${o.byRep ? "r" : ""}|${norm(o.note)}`;
    }
    case "device": {
      const e = row.row.entry;
      return `D|${row.row.accountId}|${num(e.amount)}|${e.currency}|${e.date}|${e.kind}`;
    }
    default:
      return null;
  }
}

const KIND_WORDS: Record<string, string> = { device: "شحنة جهاز", customer: "عملية على جهاز زبونه", settlement: "عملية على حسابه" };

function labelOf(row: RepStatementRow): string {
  switch (row.type) {
    case "settlement":
      return `${KIND_WORDS.settlement} · ${num(row.settlement.amount)} ${row.settlement.currencyCode} · ${row.settlement.date}`;
    case "customer":
      return `${KIND_WORDS.customer} · ${num(row.op.amount)} ${row.op.currency} · ${row.op.date}`;
    case "device":
      return `${KIND_WORDS.device} · ${num(row.row.entry.amount)} ${row.row.entry.currency} · ${row.row.entry.date}`;
    default:
      return "";
  }
}

/** Every operation that appears 2+ times, the oldest recorded first. Deleted rows are never compared. */
export function findDuplicateOps(rows: RepStatementRow[]): RepOpGroup[] {
  const map = new Map<string, RepStatementRow[]>();
  for (const row of rows) {
    const sig = opSignature(row);
    if (!sig) continue;
    map.set(sig, [...(map.get(sig) ?? []), row]);
  }
  const groups: RepOpGroup[] = [];
  for (const [signature, list] of map) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    groups.push({ signature, label: labelOf(sorted[0]!), rows: sorted });
  }
  // newest day first
  return groups.sort((a, b) => (a.rows[0]!.date === b.rows[0]!.date ? 0 : a.rows[0]!.date < b.rows[0]!.date ? 1 : -1));
}

/** HH:MM (the phone's own time) of an ISO moment; "" when unreadable. */
export function clock(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** row id → «🔁 تتكرر ×2 · سُجلت 10:02 و 10:05». */
export function opDuplicateMarks(groups: RepOpGroup[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const g of groups) {
    const times = g.rows.map((r) => clock(r.createdAt)).filter(Boolean);
    const mark = `🔁 تتكرر ×${g.rows.length} · نفس المبلغ واليوم${times.length ? ` · سُجلت ${times.join(" و ")}` : ""}`;
    for (const r of g.rows) out.set(r.id, mark);
  }
  return out;
}
