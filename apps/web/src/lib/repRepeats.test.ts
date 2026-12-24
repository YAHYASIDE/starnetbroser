import { describe, expect, it } from "vitest";
import type { LedgerEntry } from "./ledgerStore";
import { findRepeatedItems, repeatNoticeText, sameOperation } from "./repRepeats";

// Fake operations only.
const op = (id: string, over: Partial<LedgerEntry> = {}) =>
  ({ id, kind: "debit", amount: 6000, currency: "MRU", date: "2026-12-05", ...over }) as unknown as LedgerEntry;

describe("🔁 a repeated operation is not added twice (his Dec 6 2026 ask)", () => {
  it("the same kind, amount, currency and day is the same operation; another id or another day is not", () => {
    expect(sameOperation(op("a"), op("b"))).toBe(true);
    expect(sameOperation(op("a"), op("a"))).toBe(false); // an edit of the same record is not a repeat
    expect(sameOperation(op("a"), op("b", { date: "2026-12-06" }))).toBe(false);
    expect(sameOperation(op("a"), op("b", { amount: 6100 }))).toBe(false);
    expect(sameOperation(op("a"), op("b", { kind: "credit" }))).toBe(false);
  });

  it("a shipment already on the device is a repeat; a payment on another day is not", () => {
    const existing = [op("old")];
    const items = [
      { key: "led:x/new", kind: "shipment", accountId: "dev1" },
      { key: "led:x/pay", kind: "payment", accountId: "dev1" },
    ];
    const set = { "x/new": op("new"), "x/pay": op("pay", { kind: "credit", date: "2026-12-06" }) };
    const hits = findRepeatedItems(items, set, (id) => (id === "dev1" ? existing : []));
    expect(hits.map((h) => h.key)).toEqual(["led:x/new"]);
    expect(hits[0]!.of.id).toBe("old");
  });

  it("two identical records in the same file: the second is the repeat (a double tap on his phone)", () => {
    const items = [
      { key: "led:p/1", kind: "shipment", accountId: "dev1" },
      { key: "led:p/2", kind: "shipment", accountId: "dev1" },
    ];
    const set = { "p/1": op("n1"), "p/2": op("n2") };
    expect(findRepeatedItems(items, set, () => []).map((h) => h.key)).toEqual(["led:p/2"]);
  });

  it("only shipments and payments are checked; a new device or an edit never is", () => {
    const items = [
      { key: "dev:dev1", kind: "newDevice", accountId: "dev1" },
      { key: "led:p/3", kind: "entryEdit", accountId: "dev1" },
    ];
    expect(findRepeatedItems(items, { "p/3": op("n3") }, () => [op("old")])).toEqual([]);
  });

  it("the notice names the device and what was not added", () => {
    const text = repeatNoticeText("DEMO REP", [{ accountName: "DEMO DEVICE", entry: op("n", { amount: 4600 }) }]);
    expect(text).toContain("DEMO REP");
    expect(text).toContain("DEMO DEVICE · شحنة · 4600 MRU · 2026-12-05");
    expect(text).toContain("أضفها يدويًا");
  });
});
