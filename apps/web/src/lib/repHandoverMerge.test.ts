import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import type { LedgerEntry } from "./ledgerStore";
import { keepCurrency } from "./repAccount";
import { buildRepStatementPdf, handoverBreakdown, makeFx, mergeHandoverLines, repCurrentStatement, repStatementTable, splitTableByCurrency, type RepStatementSources, type RepTableLine } from "./repStatementDoc";
import type { Representative, RepSettlement, RepStatementRow } from "./repStore";
import { foldHandoverLines, type BotLine } from "./repBotStatement";

// Fake data only. 🤲 His Dec 15 2026 decision: one handed-over sum = ONE line with the whole amount (display only).
const rep = { id: "r1", name: "DEMO REP", commissionPercent: 50 } as unknown as Representative;
const device = { id: "d1", name: "DEMO DEVICE", representativeId: "r1" } as StarlinkAccountSummary;
const charge = (i: number, amount: number): LedgerEntry => ({
  id: `e${i}`,
  kind: "debit",
  amount,
  currency: "SIFA",
  note: "",
  email: "",
  date: `2026-12-0${i}`,
  createdAt: `2026-12-0${i}T10:00:00.000Z`,
  starlinkCost: { status: "pending", currencyCode: "USD", amount: 1 },
  representativeId: "r1",
  representativeCommissionPercent: 50,
});
const cash = (id: string, at: string, amount: number, handoverId?: string): RepSettlement => ({
  id,
  representativeId: "r1",
  kind: "cashHandover",
  amount,
  currencyCode: "SIFA",
  date: "2026-12-15",
  createdAt: at,
  ...(handoverId ? { handoverId } : {}),
});
const sources = (settlements: RepSettlement[]): RepStatementSources => ({
  accounts: [device],
  ledger: { d1: [charge(1, 20000), charge(2, 5000)] },
  clients: {},
  repBook: [],
  invoices: [],
  settlements,
});
const tableOf = (src: RepStatementSources) => {
  const { statement, native } = repCurrentStatement(rep, src, keepCurrency);
  return { statement, native, lines: repStatementTable(statement, native, "debt", keepCurrency) };
};

const handed = [cash("s1", "2026-12-15T10:00:00.100Z", 600, "h1"), cash("s2", "2026-12-15T10:00:00.200Z", 1200, "h1")];

describe("🤲 a handed-over sum is one line", () => {
  it("1,800 handed over once (600 + 1,200 with one id) is ONE line +1,800, «قبل / بعد» on the total", () => {
    const { lines, native } = tableOf(sources(handed));
    const merged = lines.filter((l) => l.merged);
    expect(merged).toHaveLength(1);
    const m = merged[0]!;
    expect(m.merged!.total).toBe(1800);
    expect(m.merged!.parts).toHaveLength(2);
    expect(m.delta).toEqual({ SIFA: 1800 });
    expect(m.before.SIFA! + 1800).toBeCloseTo(m.after.SIFA!);
    // the newest line ends at the account's closing balance
    expect(lines[0]).toBe(m);
    expect(m.after.SIFA).toBeCloseTo(native.debt.closing.SIFA!);
    // one merged line - no scattered +600 / +1,200
    expect(lines).toHaveLength(1);
  });

  it("display only: the closing balance and every record are the same with and without the merge", () => {
    const withIds = tableOf(sources(handed));
    const withoutIds = tableOf(sources(handed.map((s) => ({ ...s, handoverId: undefined }))));
    expect(withoutIds.lines.some((l) => l.merged)).toBe(false);
    expect(withIds.native.debt.closing).toEqual(withoutIds.native.debt.closing);
    expect(withIds.statement.debt.closing).toEqual(withoutIds.statement.debt.closing);
    expect(withIds.native.debt.closing.SIFA).toBeCloseTo(1800);
    // the sum of the table's movements is the same, part by part
    const total = (ls: RepTableLine[]) => ls.reduce((t, l) => t + (l.delta.SIFA ?? 0), 0);
    expect(total(withIds.lines)).toBeCloseTo(total(withoutIds.lines));
    // the records themselves are untouched (the merge builds new lines, never edits a row)
    for (const part of withIds.lines.find((l) => l.merged)!.merged!.parts) expect(part.row.type).toBe("settlement");
    expect(handed.map((s) => s.amount)).toEqual([600, 1200]);
  });

  it("parts of different ids, a lone part, or no id stay as their own lines (the 13,400 case: only a shared id joins)", () => {
    const rows = [cash("a", "2026-12-15T10:00:00.100Z", 13400, "h9"), ...handed, cash("legacy", "2026-12-15T09:00:00.000Z", 50)];
    const { lines } = tableOf(sources(rows));
    expect(lines.filter((l) => l.merged)).toHaveLength(1);
    expect(lines.filter((l) => !l.merged && l.row.type === "settlement")).toHaveLength(2);
    expect(lines.filter((l) => l.merged)[0]!.merged!.total).toBe(1800);
  });

  it("the details say where each part went: devices and what stayed as cash", () => {
    const { lines } = tableOf(sources(handed));
    const merged = lines.find((l) => l.merged)!.merged!;
    expect(handoverBreakdown(merged, () => "DEMO DEVICE")).toEqual(["💵 نقدًا في حسابه: 1,200 سيفا", "💵 نقدًا في حسابه: 600 سيفا"]);
  });

  it("the PDF has one row «+1,800 سلّمها المندوب» with the breakdown, and the same final balance", () => {
    const src = sources(handed);
    const { statement, native } = repCurrentStatement(rep, src, keepCurrency);
    const doc = buildRepStatementPdf(rep, statement, "", () => "DEMO DEVICE", () => undefined, {}, makeFx(keepCurrency), native);
    expect(doc.rows).toHaveLength(1);
    expect(doc.rows[0]![1]).toBe("1,800 سيفا");
    expect(doc.rows[0]![2]).toContain("🤲 سلّمها المندوب");
    expect(doc.rows[0]![2]).toContain("1,200");
    expect(doc.rows[0]![2]).toContain("600");
    expect(doc.rows[0]![3]).toBe("1,800 سيفا");
  });

  it("a merged line keeps its place and its currency block", () => {
    const { lines, native } = tableOf(sources(handed));
    const blocks = splitTableByCurrency(lines, native.debt.closing);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.lines[0]!.merged?.total).toBe(1800);
  });
});

describe("🤲 the pure merge", () => {
  const settle = (id: string, kind: RepSettlement["kind"], amount: number, handoverId: string, currencyCode = "SIFA"): RepStatementRow => ({
    type: "settlement",
    id,
    date: "2026-12-15",
    createdAt: `2026-12-15T10:00:00.${id.length}00Z`,
    settlement: { id, representativeId: "r1", kind, amount, currencyCode, date: "2026-12-15", createdAt: "2026-12-15T10:00:00.000Z", handoverId },
  });
  const line = (row: RepStatementRow, delta: Record<string, number>, after: Record<string, number>): RepTableLine => ({ key: row.id, row, delta, after, before: { SIFA: (after.SIFA ?? 0) - (delta.SIFA ?? 0) } });
  it("a payment for his device + the rest as cash (one id) join into one line; the breakdown names the device", () => {
    const dev: RepStatementRow = {
      type: "customer",
      id: "c1",
      date: "2026-12-15",
      createdAt: "2026-12-15T10:00:00.100Z",
      op: { entryId: "c1", accountId: "dev-1", date: "2026-12-15", at: "2026-12-15T10:00:00.100Z", amount: -600, currency: "SIFA", byRep: true, handoverId: "h" },
    };
    const lines = [line(settle("cash", "cashHandover", 1200, "h"), { SIFA: 1200 }, { SIFA: 5000 }), line(dev, { SIFA: 600 }, { SIFA: 3800 })];
    const out = mergeHandoverLines(lines);
    expect(out).toHaveLength(1);
    expect(out[0]!.delta).toEqual({ SIFA: 1800 });
    expect(out[0]!.before).toEqual({ SIFA: 3200 });
    expect(out[0]!.after).toEqual({ SIFA: 5000 });
    expect(handoverBreakdown(out[0]!.merged!, (id) => `DEMO ${id}`)).toEqual(["💵 نقدًا في حسابه: 1,200 سيفا", "🛰️ DEMO dev-1: 600 سيفا"]);
  });
  it("a 💱 swap (money + «حُوّلت» + «من دفعة») is not joined - nothing is guessed", () => {
    const lines = [line(settle("a", "cashHandover", 100, "h"), { SIFA: 100 }, { SIFA: 100 }), line(settle("b", "manualDebit", 100, "h"), { SIFA: -100 }, { SIFA: 0 })];
    expect(mergeHandoverLines(lines)).toBe(lines);
  });
  it("two currencies under one id are not joined", () => {
    const lines = [line(settle("a", "cashHandover", 100, "h"), { SIFA: 100 }, { SIFA: 100 }), line(settle("bb", "cashHandover", 100, "h", "MRU"), { MRU: 100 }, { MRU: 100 })];
    expect(mergeHandoverLines(lines)).toBe(lines);
  });
});

describe("🤲 the money bot's statement", () => {
  const bot = (id: string, group: string | undefined, amount: number, after: number): BotLine => ({ id, date: "2026-12-15", text: "استلمت منه", amount: { SIFA: amount }, after: { SIFA: after }, ...(group ? { group } : {}) });
  it("shows «+1,800 سلّمها المندوب» as one line with the newest balance, others untouched", () => {
    const lines = [bot("n", "h1", 1200, 5000), bot("p", "h1", 600, 3800), bot("other", undefined, 13400, 3200)];
    const out = foldHandoverLines(lines);
    expect(out.map((l) => l.text)).toEqual(["🤲 سلّمها المندوب", "استلمت منه"]);
    expect(out[0]!.amount).toEqual({ SIFA: 1800 });
    expect(out[0]!.after).toEqual({ SIFA: 5000 });
    expect(out[1]!.amount).toEqual({ SIFA: 13400 });
    expect(lines).toHaveLength(3);
    expect(lines[0]!.amount).toEqual({ SIFA: 1200 });
  });
  it("a lone part or mixed signs stay", () => {
    const one = [bot("x", "h", 600, 1)];
    expect(foldHandoverLines(one)).toBe(one);
    const mixed = [bot("a", "h", 600, 1), bot("b", "h", -600, 0)];
    expect(foldHandoverLines(mixed)).toBe(mixed);
  });
});
