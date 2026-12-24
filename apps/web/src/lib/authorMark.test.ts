// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { authorLine, authorText, BULK_EDITS, stampLedger, stampList, stampMap } from "./authorMark";
import { AUTHOR_NAME_KEY, currentAuthor, pickAuthorName } from "./authorName";
import { loadLedgerStore, saveLedgerStore, type LedgerByAccount, type LedgerEntry } from "./ledgerStore";
import { loadCashEntries, saveCashEntries, type CashEntry } from "./cashStore";

const NOW = Date.parse("2026-12-22T10:00:00.000Z");
const today = "2026-12-22T09:00:00.000Z";
const longAgo = "2026-11-01T09:00:00.000Z";

type Op = { id: string; amount: number; currency?: string; note?: string; createdAt?: string; by?: string; editedBy?: string };
const op = (id: string, amount: number, extra: Partial<Op> = {}): Op => ({ id, amount, currency: "USD", createdAt: today, ...extra });

describe("✍️ stampList - who added / who changed the money", () => {
  it("a new record carries this phone's name; the untouched list comes back as is", () => {
    const before = [op("a", 10, { by: "YAHYA 1" })];
    const same = [...before];
    expect(stampList(before, same, "المسؤول 2", { money: true, now: NOW })).toBe(same);
    const out = stampList(before, [...before, op("b", 5)], "المسؤول 2", { money: true, now: NOW });
    expect(out[1]).toMatchObject({ id: "b", by: "المسؤول 2" });
    expect(out[0]).toBe(before[0]);
  });

  it("a record that already says who added it keeps it (a rep's, another phone's)", () => {
    const out = stampList([op("a", 1)], [op("a", 1), op("b", 5, { by: "الحسين" })], "YAHYA 1", { now: NOW });
    expect(out[1]!.by).toBe("الحسين");
  });

  it("a screen that rebuilt the record from its form keeps its marks", () => {
    const before = [op("a", 10, { by: "YAHYA 1", editedBy: "المسؤول 2" })];
    const out = stampList(before, [{ id: "a", amount: 10, currency: "USD", note: "x", createdAt: today }], "YAHYA 1", { money: true, now: NOW });
    expect(out[0]).toMatchObject({ by: "YAHYA 1", editedBy: "المسؤول 2", note: "x" });
  });

  it("✏️ another phone changing the money is written; the adder changing it, or only the note, is not", () => {
    const before = [op("a", 10, { by: "YAHYA 1" })];
    expect(stampList(before, [op("a", 12, { by: "YAHYA 1" })], "المسؤول 2", { money: true, now: NOW })[0]!.editedBy).toBe("المسؤول 2");
    expect(stampList(before, [op("a", 12, { by: "YAHYA 1" })], "YAHYA 1", { money: true, now: NOW })[0]!.editedBy).toBeUndefined();
    expect(stampList(before, [op("a", 10, { by: "YAHYA 1", note: "x" })], "المسؤول 2", { money: true, now: NOW })[0]!.editedBy).toBeUndefined();
    // devices / customers: `by` only
    expect(stampList(before, [op("a", 12, { by: "YAHYA 1" })], "المسؤول 2", { now: NOW })[0]!.editedBy).toBeUndefined();
  });

  it("a save that changes the money of many records at once (a repair) writes no ✏️", () => {
    const before = Array.from({ length: BULK_EDITS + 1 }, (_, i) => op(`r${i}`, 1, { by: "YAHYA 1" }));
    const after = before.map((r) => ({ ...r, amount: 2 }));
    expect(stampList(before, after, "المسؤول 2", { money: true, now: NOW }).some((r) => r.editedBy)).toBe(false);
  });

  it("an old record new on this phone (a restore, the trash) and a whole first write are not «recorded here»", () => {
    expect(stampList([op("a", 1)], [op("a", 1), op("old", 3, { createdAt: longAgo })], "YAHYA 1", { now: NOW })[1]!.by).toBeUndefined();
    expect(stampList<Op>(undefined, [{ id: "x", amount: 1 }], "YAHYA 1", { now: NOW })[0]!.by).toBeUndefined();
    expect(stampList(undefined, [op("x", 1)], "YAHYA 1", { now: NOW })[0]!.by).toBe("YAHYA 1");
  });

  it("a phone without a name writes nothing new", () => {
    expect(stampList([op("a", 1)], [op("a", 1), op("b", 2)], "  ", { money: true, now: NOW })[1]!.by).toBeUndefined();
  });
});

describe("✍️ stampLedger / stampMap", () => {
  it("an operation moved to another device is not new; a new one is stamped", () => {
    const before = { d1: [op("e1", 10)] };
    const out = stampLedger(before, { d1: [], d2: [op("e1", 10), op("e2", 7)] }, "YAHYA 1", { money: true, now: NOW });
    expect(out.d2![0]!.by).toBeUndefined();
    expect(out.d2![1]!.by).toBe("YAHYA 1");
    expect(out.d1).toEqual([]);
  });

  it("customers kept as { id: customer }", () => {
    const before = { c1: { id: "c1", name: "A", createdAt: today } };
    const out = stampMap(before, { ...before, c2: { id: "c2", name: "B", createdAt: today } }, "YAHYA 1", { now: NOW });
    expect(out.c2).toMatchObject({ by: "YAHYA 1" });
    expect(out.c1).toBe(before.c1);
  });
});

describe("✍️ what a row shows", () => {
  it("who added · who changed the money; an older record shows its «🔗» mark; nobody known = nothing", () => {
    expect(authorLine({ by: "YAHYA 1", editedBy: "المسؤول 2" })).toEqual({ by: "YAHYA 1", editedBy: "المسؤول 2" });
    expect(authorLine({}, "المسؤول 2")).toEqual({ by: "المسؤول 2", linked: true });
    expect(authorLine({ by: "YAHYA 1", editedBy: "YAHYA 1" })).toEqual({ by: "YAHYA 1" });
    expect(authorLine({})).toBeNull();
    expect(authorText({ by: "YAHYA 1", editedBy: "الحسين" })).toBe("✍️ YAHYA 1 · ✏️ الحسين");
    expect(authorText(undefined, "المسؤول 2")).toBe("🔗 المسؤول 2");
  });
});

describe("✍️ this phone's name", () => {
  beforeEach(() => window.localStorage.clear());

  it("the rep's name on his phone, else the team link's name, else the older link's", () => {
    const store: Record<string, string> = {};
    const read = (k: string) => store[k] ?? null;
    expect(pickAuthorName(read)).toBe("");
    store["starnet.deviceLink"] = JSON.stringify({ name: "اللابتوب" });
    expect(pickAuthorName(read)).toBe("اللابتوب");
    store["starnet.cfSync"] = JSON.stringify({ name: "YAHYA 1" });
    expect(pickAuthorName(read)).toBe("YAHYA 1");
    store["starnet_rep_copy_v1"] = JSON.stringify({ repName: "الحسين" });
    expect(pickAuthorName(read)).toBe("YAHYA 1");
    store["starnet.repBase"] = "{}";
    expect(pickAuthorName(read)).toBe("الحسين");
  });

  it("remembers the last name found, for a phone taken off the link", () => {
    window.localStorage.setItem("starnet.cfSync", JSON.stringify({ name: "YAHYA 2" }));
    expect(currentAuthor()).toBe("YAHYA 2");
    window.localStorage.removeItem("starnet.cfSync");
    expect(window.localStorage.getItem(AUTHOR_NAME_KEY)).toBe("YAHYA 2");
    expect(currentAuthor()).toBe("YAHYA 2");
  });
});

describe("✍️ the stores write it on save", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("starnet.cfSync", JSON.stringify({ name: "المسؤول 2" }));
  });

  const entry = (id: string, amount: number, extra: Partial<LedgerEntry> = {}): LedgerEntry =>
    ({ id, kind: "credit", amount, currency: "USD", note: "", email: "", date: "2026-12-22", createdAt: new Date().toISOString(), ...extra }) as LedgerEntry;

  it("a new operation gets the name, a later money change by another phone gets ✏️", () => {
    window.localStorage.setItem("starnet_customer_ledger_v1", JSON.stringify({ d1: [entry("old", 5, { by: "YAHYA 1" })] }));
    const store: LedgerByAccount = loadLedgerStore();
    saveLedgerStore({ ...store, d1: [...store.d1!, entry("new", 7)] });
    const saved = loadLedgerStore();
    expect(saved.d1!.find((e) => e.id === "new")!.by).toBe("المسؤول 2");
    saveLedgerStore({ ...saved, d1: saved.d1!.map((e) => (e.id === "old" ? { ...e, amount: 6 } : e)) });
    expect(loadLedgerStore().d1!.find((e) => e.id === "old")).toMatchObject({ by: "YAHYA 1", editedBy: "المسؤول 2", amount: 6 });
  });

  it("the cash too", () => {
    window.localStorage.setItem("starnet_cash_entries_v1", JSON.stringify([{ id: "c0", kind: "in", amount: 1, currencyCode: "MRU", date: "2026-12-22", createdAt: today }]));
    const list = loadCashEntries();
    saveCashEntries([...list, { id: "c1", kind: "out", amount: 3, currencyCode: "MRU", date: "2026-12-22", createdAt: new Date().toISOString() } as CashEntry]);
    expect(loadCashEntries().find((e) => e.id === "c1")!.by).toBe("المسؤول 2");
  });
});
