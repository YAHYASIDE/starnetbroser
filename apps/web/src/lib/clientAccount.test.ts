import { describe, expect, it } from "vitest";
import { buildClientCombinedStatement, computeClientCardTotals, computeClientCombinedTotals } from "./clientAccount";
import { Invoice } from "./invoiceStore";
import { LedgerEntry } from "./ledgerStore";

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv1",
    kind: "sale",
    date: "2026-09-20",
    currencyCode: "MRU",
    lines: [{ itemId: "a", quantity: 1, unitPrice: 1000, transactionId: "t1" }],
    discount: 0,
    paidAmount: 0,
    clientId: "c1",
    createdAt: "2026-09-20T10:00:00.000Z",
    ...overrides,
  };
}

function entry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: "e1",
    kind: "debit",
    amount: 500,
    currency: "MRU",
    note: "",
    email: "",
    date: "2026-09-21",
    createdAt: "2026-09-21T10:00:00.000Z",
    ...overrides,
  };
}

const devices = [{ id: "d1", name: "منزل" }];

describe("computeClientCombinedTotals", () => {
  it("adds device charges and payments to the store totals, per currency", () => {
    const ledgerStore = {
      d1: [entry(), entry({ id: "p", kind: "credit", amount: 200 }), entry({ id: "u", currency: "USD", amount: 70 })],
      other: [entry({ id: "x", amount: 9999 })],
    };
    const totals = computeClientCombinedTotals([invoice({ paidAmount: 400 })], [], "c1", devices, ledgerStore);
    expect(totals.MRU).toEqual({ total: 1500, paid: 600, returned: 0, adjusted: 0, remaining: 900 });
    expect(totals.USD).toEqual({ total: 70, paid: 0, returned: 0, adjusted: 0, remaining: 70 });
  });

  it("leaves out a device in the trash - its debt goes with it, and comes back with it", () => {
    const ledgerStore = { d1: [entry()], d2: [entry({ id: "dup", amount: 45000 })] };
    const both = [...devices, { id: "d2", name: "مكرر", deletedAt: "2026-10-31T12:00:00.000Z" }];
    expect(computeClientCombinedTotals([], [], "c1", both, ledgerStore).MRU?.remaining).toBe(500);
    expect(buildClientCombinedStatement([], [], "c1", both, ledgerStore).filter((r) => r.accountId === "d2")).toEqual([]);
    const restored = [...devices, { id: "d2", name: "مكرر", deletedAt: null }];
    expect(computeClientCombinedTotals([], [], "c1", restored, ledgerStore).MRU?.remaining).toBe(45500);
  });
});

describe("computeClientCardTotals (سيفا بسعرها المحفوظ)", () => {
  it("counts a SIFA entry with its own locked rate in أوقية, and leaves an unrated one in سيفا", () => {
    const ledgerStore = {
      d1: [
        entry({ id: "m", amount: 10000, currency: "MRU" }),
        entry({ id: "s1", amount: 10000, currency: "SIFA", sifaMruPer1000: 3600 }),
        entry({ id: "s0", amount: 500, currency: "SIFA" }),
        entry({ id: "p1", kind: "credit", amount: 2000, currency: "SIFA", sifaMruPer1000: 3600 }),
      ],
    };
    const totals = computeClientCardTotals([], [], "c1", devices, ledgerStore, [], true);
    // 10,000 أوقية + 10,000 سيفا × 3.6 = 46,000 أوقية (charge); a 2,000 سيفا payment = 7,200 أوقية
    expect(totals.MRU).toEqual({ total: 46000, paid: 7200, returned: 0, adjusted: 0, remaining: 38800, foldedSifa: { sifa: 12000, rates: [3600, 3600] } });
    expect(totals.SIFA).toEqual({ total: 500, paid: 0, returned: 0, adjusted: 0, remaining: 500, noRate: true });
  });

  it("matches the old per-currency totals when no SIFA entry has a rate - nothing changes for old records", () => {
    const ledgerStore = { d1: [entry({ id: "s", amount: 10000, currency: "SIFA" }), entry({ id: "p", kind: "credit", amount: 300, currency: "SIFA" })] };
    expect(computeClientCardTotals([], [], "c1", devices, ledgerStore)).toEqual(computeClientCombinedTotals([], [], "c1", devices, ledgerStore));
    expect(computeClientCardTotals([], [], "c1", devices, ledgerStore).SIFA?.remaining).toBe(9700);
  });

  it("a customer whose account is in سيفا adds سيفا to سيفا: a rate locked on the entry is not used (his Dec 31 2026 ask)", () => {
    const ledgerStore = {
      d1: [entry({ id: "s", amount: 114000, currency: "SIFA" }), entry({ id: "p", kind: "credit", amount: 10000, currency: "SIFA", sifaMruPer1000: 3640 })],
    };
    const totals = computeClientCardTotals([], [], "c1", devices, ledgerStore, [], false);
    expect(totals.SIFA?.remaining).toBe(104000);
    expect(totals.MRU).toBeUndefined();
  });

  it("keeps the statement and the other totals per currency - only the card converts", () => {
    const ledgerStore = { d1: [entry({ id: "s", amount: 10000, currency: "SIFA", sifaMruPer1000: 3600 })] };
    expect(computeClientCombinedTotals([], [], "c1", devices, ledgerStore).SIFA?.total).toBe(10000);
    expect(computeClientCombinedTotals([], [], "c1", devices, ledgerStore).MRU).toBeUndefined();
  });
});

describe("buildClientCombinedStatement", () => {
  it("interleaves invoices and device operations with one running balance per currency", () => {
    const ledgerStore = {
      d1: [entry({ id: "charge", date: "2026-09-21" }), entry({ id: "pay", kind: "credit", amount: 300, date: "2026-09-22" })],
    };
    const rows = buildClientCombinedStatement([invoice()], [], "c1", devices, ledgerStore);
    expect(rows.map((r) => [r.id, r.type, r.balanceAfter])).toEqual([
      ["pay", "device-payment", 1200],
      ["charge", "device-charge", 1500],
      ["inv1", "invoice", 1000],
    ]);
    expect(rows[0].deviceName).toBe("منزل");
  });
});

describe("🔀 a device moved to another customer", () => {
  const moves = [{ accountId: "d1", from: "A", to: "B", at: "2026-11-05T10:00:00.000Z" }];
  const moved = [{ id: "d1", name: "منزل", clientId: "B" }];
  const ledger = {
    d1: [
      entry({ id: "old", kind: "debit", amount: 45000, currency: "MRU", createdAt: "2026-10-23T11:33:00.000Z" }),
      entry({ id: "new", kind: "debit", amount: 25000, currency: "MRU", createdAt: "2026-11-05T12:00:00.000Z" }),
    ],
  };

  it("the old customer keeps what was recorded before the move, the new one starts from it", () => {
    expect(computeClientCombinedTotals([], [], "A", moved, ledger, moves).MRU?.remaining).toBe(45000);
    expect(computeClientCombinedTotals([], [], "B", moved, ledger, moves).MRU?.remaining).toBe(25000);
    expect(buildClientCombinedStatement([], [], "A", moved, ledger, moves).map((r) => r.id)).toEqual(["old"]);
    expect(buildClientCombinedStatement([], [], "B", moved, ledger, moves).map((r) => r.id)).toEqual(["new"]);
  });

  it("without moves nothing changes", () => {
    expect(computeClientCombinedTotals([], [], "B", moved, ledger).MRU?.remaining).toBe(70000);
  });
});
