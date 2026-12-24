import { describe, expect, it } from "vitest";
import { buildDeviceStatementData } from "./deviceStatementImage";
import { computeBalanceByCurrency, type LedgerEntry } from "./ledgerStore";

function entry(id: string, kind: "debit" | "credit", amount: number, date: string, extra: Partial<LedgerEntry> = {}): LedgerEntry {
  return { id, kind, amount, currency: "MRU", note: "", email: "", date, createdAt: `${date}T10:00:00.000Z`, ...extra } as LedgerEntry;
}

describe("buildDeviceStatementData", () => {
  const entries = [
    entry("a", "debit", 1000, "2026-12-01", { note: "شهر" }),
    entry("b", "credit", 400, "2026-12-03", { paymentMethod: "bankily" }),
    entry("c", "debit", 250, "2026-12-05"),
  ];

  it("keeps the same balance as the WhatsApp text (computeBalanceByCurrency)", () => {
    const data = buildDeviceStatementData("YAHYA 1", "+222 1", entries);
    const balance = computeBalanceByCurrency(entries).MRU ?? 0;
    expect(balance).toBe(850);
    expect(data.totals).toHaveLength(1);
    expect(data.totals[0]).toMatchObject({ total: 1250, paid: 400, remaining: balance });
  });

  it("lists newest first with the running balance after each row and serials from the oldest", () => {
    const data = buildDeviceStatementData("YAHYA 1", undefined, entries);
    expect(data.rows.map((r) => r.seq)).toEqual([3, 2, 1]);
    expect(data.rows.map((r) => r.balance)).toEqual(["850 أوقية", "600 أوقية", "1,000 أوقية"].map((s) => s));
    expect(data.rows[0]).toMatchObject({ amount: "+250 أوقية", due: true });
    expect(data.rows[1]).toMatchObject({ amount: "-400 أوقية" });
    expect(data.rows[1].label).toContain("بنكيلي");
  });

  it("marks a paid-off device as not due and keeps the partyName", () => {
    const paid = [entry("a", "debit", 100, "2026-12-01"), entry("b", "credit", 100, "2026-12-02")];
    const data = buildDeviceStatementData("YAHYA 2", "", paid);
    expect(data.partyName).toBe("YAHYA 2");
    expect(data.partyPhone).toBeUndefined();
    expect(data.rows[0].due).toBe(false);
  });

  it("returns no rows and no totals for a device without operations", () => {
    const data = buildDeviceStatementData("YAHYA 3", undefined, []);
    expect(data.rows).toEqual([]);
    expect(data.totals).toEqual([]);
  });
});
