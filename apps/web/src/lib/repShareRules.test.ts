import { describe, expect, it } from "vitest";
import type { LedgerEntry } from "./ledgerStore";
import { listRepDeviceCommissions } from "./repStore";
import { buildRepEarningsAudit, duplicateIds, percentMismatches, repShareRates, RULES_FROM, twinGroups } from "./repShareRules";

/** His amar746815 case (Dec 14 2026): a burned device, sale 13,500 سيفا at 121.64, the dropped D 9,613 سيفا (75.23 $),
 * the 50% rep, the share converted at the payment day's 127.77. */
function burned(over: Partial<LedgerEntry> = {}, day = "2026-12-14"): LedgerEntry {
  return {
    id: "e1",
    kind: "debit",
    amount: 13500,
    currency: "SIFA",
    note: "",
    email: "",
    date: "2026-12-10",
    createdAt: "2026-12-10T09:00:00.000Z",
    saleRate: { rateFromUsd: 121.64, usdValue: 13500 / 121.64 },
    starlinkCost: {
      status: "settled",
      currencyCode: "USD",
      amount: 0,
      paidAt: day,
      settledAt: `${day}T08:00:00.000Z`,
      waived: { currencyCode: "SIFA", amount: 9613, rate: { rateFromUsd: 127.77, usdValue: 75.23 }, at: day },
    },
    profitCurrencyRates: { MRU: 460, SIFA: 127.77 },
    representativeId: "r1",
    representativeCommissionPercent: 50,
    ...over,
  } as LedgerEntry;
}

const rowsOf = (entries: LedgerEntry[]) => listRepDeviceCommissions("r1", { amar746815: entries });

describe("🔎 فحص أرباح المندوبين - his amar746815 case", () => {
  it("the burned device: shown 7,090 (whole sale × the payment day's rate), correct 1,943.5, excess 5,146.77", () => {
    const [row] = rowsOf([burned()]);
    // the past (a profit day before the rules start) is shown as it was - that is what the audit reads
    const audit = buildRepEarningsAudit(rowsOf([burned({}, "2026-12-14")]));
    expect(audit.lines).toHaveLength(1);
    const line = audit.lines[0]!;
    expect(line.accountId).toBe("amar746815");
    expect(line.date).toBe("2026-12-10");
    expect(line.shareDate).toBe("2026-12-14");
    expect(line.currency).toBe("SIFA");
    expect(line.shown).toBeCloseTo(7090.2, 0);
    expect(line.correct).toBeCloseTo(1943.5, 5);
    expect(line.diff).toBeCloseTo(5146.7, 0);
    expect(line.reasons).toContain("burned");
    expect(line.base).toMatchObject({ sale: 13500, cost: 9613, profit: 3887, costCurrency: "SIFA", costAmount: 9613, saleRate: 121.64, costRate: 127.77, dayRate: 127.77, percent: 50, burned: true });
    expect(audit.totals.SIFA).toBeCloseTo(5146.7, 0);
    expect(row).toBeDefined();
  });

  it("rule 1 + 2 from the start day on: the statement itself shows 1,943.5", () => {
    expect(RULES_FROM <= "2026-12-15").toBe(true);
    const e = burned({}, "2026-12-15");
    const [row] = rowsOf([e]);
    const sifa = row!.repShareUsd! * repShareRates(e)!.SIFA!;
    expect(sifa).toBeCloseTo(1943.5, 5);
    expect(buildRepEarningsAudit([row!]).lines).toEqual([]);
  });

  it("a normal paid D: only the rate of the day is wrong (rule 2)", () => {
    const e: LedgerEntry = {
      ...burned({}, "2026-12-01"),
      starlinkCost: { status: "settled", currencyCode: "USD", amount: 40, rate: undefined, paidAt: "2026-12-01", settledAt: "2026-12-01T08:00:00.000Z" },
      profitCurrencyRates: { SIFA: 130 },
    };
    const audit = buildRepEarningsAudit(rowsOf([e]));
    const sale = 13500 / 121.64;
    expect(audit.lines).toHaveLength(1);
    expect(audit.lines[0]!.reasons).toEqual(["fx"]);
    expect(audit.lines[0]!.correct).toBeCloseTo(((sale - 40) * 121.64 * 50) / 100, 3);
    expect(audit.lines[0]!.shown).toBeCloseTo(((sale - 40) * 130 * 50) / 100, 3);
  });

  it("the same operation twice within a minute is a duplicate (correct share 0); a minute+ apart is not", () => {
    const a = burned({ id: "a", createdAt: "2026-12-10T09:00:00.000Z" }, "2026-12-01");
    const b = burned({ id: "b", createdAt: "2026-12-10T09:00:30.000Z" }, "2026-12-01");
    const c = burned({ id: "c", createdAt: "2026-12-10T09:05:00.000Z" }, "2026-12-01");
    expect([...duplicateIds(rowsOf([a, b, c]))]).toEqual(["b"]);
    const lines = buildRepEarningsAudit(rowsOf([a, b])).lines;
    expect(lines.find((l) => l.row.entry.id === "b")!.reasons).toContain("duplicate");
    expect(lines.find((l) => l.row.entry.id === "b")!.correct).toBe(0);
  });

  it("a pending D, or a share with nothing to compute, is not listed", () => {
    const pending = { ...burned(), starlinkCost: { status: "pending", currencyCode: "USD", amount: 50 } } as LedgerEntry;
    expect(buildRepEarningsAudit(rowsOf([pending])).lines).toEqual([]);
  });

  it("a locked percent that is not his percent now is flagged and listed, with the share at his current percent", () => {
    const e = burned({ id: "p10", representativeCommissionPercent: 10 }, "2026-12-14");
    const rows = rowsOf([e]);
    const pl = buildRepEarningsAudit(rows, 1, 50).lines[0]!;
    expect(pl.reasons).toContain("percent");
    expect(pl.correctAtCurrent).toBeCloseTo(1943.5, 5);
    const list = percentMismatches(rows, 50);
    expect(list).toHaveLength(1);
    expect(list[0]!.atCurrent!).toBeCloseTo(list[0]!.row.repShareUsd! * 127.77 * 5, 3);
    expect(percentMismatches(rowsOf([burned()]), 50)).toEqual([]);
  });

  it("twins list both recording times; a duplicate line says which recording it repeats and the gap", () => {
    const a = burned({ id: "a", createdAt: "2026-12-10T09:00:00.000Z" }, "2026-12-01");
    const b = burned({ id: "b", createdAt: "2026-12-10T09:00:30.000Z" }, "2026-12-01");
    const rows = rowsOf([a, b]);
    expect(twinGroups(rows)).toHaveLength(1);
    expect(twinGroups(rows)[0]!.gapMs).toBe(30_000);
    const line = buildRepEarningsAudit(rows).lines.find((l) => l.row.entry.id === "b")!;
    expect(line.twin).toEqual({ id: "a", createdAt: "2026-12-10T09:00:00.000Z", gapSeconds: 30 });
  });
});
