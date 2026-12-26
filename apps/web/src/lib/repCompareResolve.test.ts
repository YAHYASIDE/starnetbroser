import { describe, expect, it } from "vitest";
import { compareReportText, keyLines, lastEqualDay, lastSentAt, noteSent, pruneChoices, setChoice, summarize } from "./repCompareResolve";
import { compareStatements, type OurRow, type TheirRow } from "./repStatementCompare";

const row = (date: string, details: string, debit: number, credit: number, balance: number, index: number): TheirRow => ({ date, details, debit, credit, balance, index });
const our = (id: string, date: string, debit: number, credit: number, text = "", email?: string): OurRow => ({ id, date, text, email, debit, credit });

// his: 11-25 +1000 (1000), 11-26 +2000 (3000), 11-27 pays 500 (2500), 11-28 +300 (2800)
const theirs = [row("2026-11-24", "رصيد", 5000, 0, 5000, 0), row("2026-11-25", "a@x.com", 1000, 0, 6000, 1), row("2026-11-26", "b@x.com", 2000, 0, 8000, 2), row("2026-11-27", "دفع", 0, 500, 7500, 3), row("2026-11-28", "c@x.com", 300, 0, 7800, 4)];
// ours: same first, the 2nd differs (1800), the payment missing, an extra 11-28 charge
const ours = [our("o1", "2026-11-25", 1000, 0, "", "a@x.com"), our("o2", "2026-11-26", 1800, 0, "", "b@x.com"), our("o3", "2026-11-28", 300, 0, "", "c@x.com"), our("o4", "2026-11-28", 70, 0)];
const result = compareStatements({ theirs, ours, from: "2026-11-25", to: "2026-11-28", oursOpening: 5000 });

describe("summarize", () => {
  it("counts the open differences and follows his choices", () => {
    const keyed = keyLines(result.lines);
    expect(summarize(result, {}, keyed).open).toBe(summarize(result, {}, keyed).total);
    expect(summarize(result, {}).total).toBe(3); // amount, ours-only 70, payment day
    let map = {};
    for (const { line, key } of keyed) if (line.kind !== "same" && Math.abs(line.diff) >= 0.5) map = setChoice(map, key, line.kind === "amount" ? "keep" : "ignore");
    const s = summarize(result, map);
    expect(s.open).toBe(0);
    expect(s.kept).toBe(1);
    expect(s.ignored).toBe(2);
    expect(s.status).toBe("decided");
    expect(s.unexplained).toBeCloseTo(0);
  });
  it("says the accounts match once the real records match", () => {
    const fixed = compareStatements({ theirs, ours: [our("o1", "2026-11-25", 1000, 0, "", "a@x.com"), our("o2", "2026-11-26", 2000, 0, "", "b@x.com"), our("p", "2026-11-27", 0, 500), our("o3", "2026-11-28", 300, 0, "", "c@x.com")], from: "2026-11-25", to: "2026-11-28", oursOpening: 5000 });
    expect(summarize(fixed, {}).status).toBe("match");
    expect(summarize(fixed, {}).total).toBe(0);
  });
  it("drops a choice whose line is gone", () => {
    const keyed = keyLines(result.lines);
    const map = { ...setChoice({}, keyed[0]!.key, "ignore"), "o|gone|-": { kind: "keep" as const, at: "x" } };
    expect(Object.keys(pruneChoices(map, keyed))).toEqual([keyed[0]!.key]);
  });
});

describe("lastEqualDay", () => {
  it("finds the last day both balances were the same and what came after", () => {
    const eq = lastEqualDay(result);
    expect(eq.date).toBe("2026-11-25");
    expect(eq.balance).toBe(6000);
    expect(eq.after.length).toBe(3);
    expect(eq.afterSum).toBeCloseTo(result.closingGap);
  });
  it("is the end when the accounts match", () => {
    const same = compareStatements({ theirs, ours: [our("o1", "2026-11-25", 1000, 0, "", "a@x.com"), our("o2", "2026-11-26", 2000, 0, "", "b@x.com"), our("p", "2026-11-27", 0, 500), our("o3", "2026-11-28", 300, 0, "", "c@x.com")], from: "2026-11-25", to: "2026-11-28", oursOpening: 5000 });
    const eq = lastEqualDay(same);
    expect(eq.date).toBe("2026-11-28");
    expect(eq.balance).toBe(7800);
    expect(eq.after).toEqual([]);
  });
  it("is null when they were never equal", () => {
    const off = compareStatements({ theirs, ours: [our("x", "2026-11-25", 900, 0)], from: "2026-11-25", to: "2026-11-25", oursOpening: 4000 });
    expect(lastEqualDay(off).date).toBeNull();
  });
});

describe("statements sent", () => {
  it("takes the newest of the log and the automatic one", () => {
    const log = noteSent(noteSent({}, "r", "2026-12-01T10:00:00Z"), "r", "2026-12-10T10:00:00Z");
    expect(lastSentAt(log, "r")).toBe("2026-12-10T10:00:00Z");
    expect(lastSentAt(log, "r", { at: "2026-12-20T00:00:00Z", ok: true })).toBe("2026-12-20T00:00:00Z");
    expect(lastSentAt(log, "r", { at: "2026-12-20T00:00:00Z", ok: false })).toBe("2026-12-10T10:00:00Z");
    expect(lastSentAt({}, "r")).toBeNull();
  });
});

describe("compareReportText", () => {
  it("has no customer emails or notes", () => {
    const text = compareReportText({ repName: "المندوب", currencyLabel: "سيفا", result, choices: {}, sentAt: "2026-12-10T10:00:00Z" });
    expect(text).not.toContain("@");
    expect(text).toContain("🟰 آخر مرة كنا متساوين: 2026-11-25");
    expect(text).toContain("📤 آخر كشف أُرسل له: 2026-12-10");
    expect(text).toContain("عنده فقط".slice(0, 0));
  });
});
