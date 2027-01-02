// @vitest-environment jsdom
import type { StarlinkAccountSummary } from "@starnet/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake devices and customers only.
const devices: StarlinkAccountSummary[] = [];
vi.mock("./telegramCommands", () => ({ loadAccounts: async () => devices }));
vi.mock("./assistantTools", () => ({ assistantTools: () => [] }));

const { klasTools } = await import("./klasTools");
const { loadKlasLog, undoKlasAction } = await import("./klasLog");
const { loadLedgerStore } = await import("./ledgerStore");
const { loadCashEntries } = await import("./cashStore");
const { loadMyReminders } = await import("./myReminders");
const { loadFacts } = await import("./klasMemory");
const { loadPersonalExpenses } = await import("./personalExpenses");
const { saveClientDevicePayment } = await import("./clientDevicePaymentSave");
const { localDay } = await import("./eveningSummary");
const { customersSifaRate } = await import("./moneyLineOps");

function device(id: string, name: string, clientId?: string): StarlinkAccountSummary {
  return { id, name, ...(clientId ? { clientId } : {}) } as unknown as StarlinkAccountSummary;
}

const tool = (name: string, more: Partial<import("./klasTools").KlasEffects> = {}) => {
  const effects: import("./klasTools").KlasEffects = { changed: false, ...more };
  return { effects, run: (args: Record<string, unknown>) => klasTools(effects).find((t) => t.name === name)!.run(args) };
};

beforeEach(() => {
  window.localStorage.clear();
  devices.length = 0;
  devices.push(device("d1", "جهاز سالم", "c1"), device("d2", "جهاز أحمد 1", "c2"), device("d3", "جهاز أحمد 2", "c2"));
  window.localStorage.setItem(
    "starnet_currencies_v1",
    JSON.stringify({
      USD: { code: "USD", name: "دولار", symbol: "$", rateFromUsd: 1, updatedAt: "2026-01-01T00:00:00Z", enabled: true },
      MRU: { code: "MRU", name: "أوقية", symbol: "MRU", rateFromUsd: 40, updatedAt: "2026-01-01T00:00:00Z", enabled: true },
    }),
  );
  window.localStorage.setItem(
    "starnet_clients_v1",
    JSON.stringify({ c1: { id: "c1", name: "سالم التجريبي", phone: "22200000001" }, c2: { id: "c2", name: "أحمد التجريبي", phone: "" } }),
  );
});

describe("«كلاص» acts by itself, and each act can be taken back", () => {
  it("records a cash payment on the customer's only device, then «↩️ تراجع» removes it and its «الكاش» entry", async () => {
    const t = tool("record_payment");
    const out = await t.run({ who: "سالم", amount: 5000, currency: "MRU" });
    expect(out).toContain("تم");
    expect(t.effects.changed).toBe(true);
    expect(loadLedgerStore().d1).toHaveLength(1);
    expect(loadCashEntries().length).toBeGreaterThan(0);

    const [action] = loadKlasLog();
    expect(action!.text).toContain("5,000 MRU");
    expect(undoKlasAction(action!.id)).toBe(true);
    expect(loadLedgerStore().d1 ?? []).toHaveLength(0);
    expect(loadCashEntries()).toHaveLength(0);
    expect(loadKlasLog()[0]!.undoneAt).toBeTruthy();
    expect(undoKlasAction(action!.id)).toBe(false); // never twice
  });

  it("never guesses between devices: a customer with two asks which", async () => {
    const out = await tool("record_payment").run({ who: "أحمد", amount: 100, currency: "USD" });
    expect(out).toContain("جهاز أحمد 1");
    expect(out).toContain("جهاز أحمد 2");
    expect(loadLedgerStore().d2).toBeUndefined();
    expect(loadKlasLog()).toHaveLength(0);
  });

  it("an expense from «الكاش» and a reminder, both undone", async () => {
    await tool("add_expense").run({ amount: 300, currency: "MRU", category: "نقل" });
    expect(loadCashEntries()).toHaveLength(1);
    await tool("add_reminder").run({ who: "سالم", date: "2027-01-05", note: "اتصل به" });
    expect(loadMyReminders()).toHaveLength(1);
    for (const a of loadKlasLog()) undoKlasAction(a.id);
    expect(loadCashEntries()).toHaveLength(0);
    expect(loadMyReminders()).toHaveLength(0);
  });

  it("WhatsApp: a ready message to the customer's number; he presses send", async () => {
    const t = tool("prepare_whatsapp");
    await t.run({ to: "سالم", text: "اشتراكك ينتهي غدا" });
    expect(t.effects).toMatchObject({ whatsapp: { to: "سالم التجريبي" } });
    expect((t.effects as { whatsapp?: { link: string } }).whatsapp!.link).toContain("wa.me/");
    expect(await tool("prepare_whatsapp").run({ to: "أحمد", text: "مرحبا" })).toContain("لا رقم واتساب");
  });

  it("an expense by words is the same record as the windows': in «المصروفات», with its line in «الكاش»", async () => {
    await tool("add_expense", { jobId: "j1" }).run({ amount: 300, currency: "MRU", category: "الكهرباء" });
    const [e] = loadPersonalExpenses();
    expect(e).toMatchObject({ categoryId: "bills-power", fromCash: true, amount: 300 });
    expect(loadCashEntries()).toMatchObject([{ kind: "out", sourceId: e!.id, sourceKind: "personal-expense" }]);
    undoKlasAction(loadKlasLog()[0]!.id);
    expect(loadPersonalExpenses()).toEqual([]);
    expect(loadCashEntries()).toEqual([]);
  });

  it("remembers what he teaches", async () => {
    await tool("remember_fact").run({ text: "سعر الشهر 4500 أوقية" });
    expect(loadFacts().map((f) => f.text)).toEqual(["سعر الشهر 4500 أوقية"]);
  });

});

describe("🔒 the same money is never recorded twice by words", () => {
  const byReceipt = (receiptRef?: string) => saveClientDevicePayment(loadLedgerStore(), { id: "d1", name: "جهاز سالم" }, { amount: 1500, currencyCode: "MRU", date: localDay(new Date()), paymentMethod: "bankily", entryId: "op-window-1", ...(receiptRef ? { receiptRef } : {}) });
  const say = { who: "سالم", amount: 1500, currency: "MRU", method: "bankily" };

  it("paid by its receipt, then said again: he is asked, and «لا» records nothing", async () => {
    byReceipt("DEMO000111");
    const asked: string[] = [];
    const out = await tool("record_payment", { confirm: async (q) => (asked.push(q), false) }).run(say);
    expect(asked[0]).toContain("1,500 MRU");
    expect(out).toContain("لم أسجّل شيئًا");
    expect(loadLedgerStore().d1).toHaveLength(1);
    expect(loadKlasLog()).toHaveLength(0);
  });

  it("two real payments of one amount: «نعم» records the second, in the same job too", async () => {
    const more = { jobId: "j1", confirm: async () => true };
    await tool("record_payment", more).run(say);
    await tool("record_payment", more).run(say);
    const ids = loadLedgerStore().d1!.map((e) => e.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it("where he cannot be asked nothing is recorded", async () => {
    byReceipt();
    expect(await tool("record_payment").run(say)).toContain("لم أسجّل شيئًا");
    expect(loadLedgerStore().d1).toHaveLength(1);
  });

  it("a receipt's number is used once, without a question; another number is another payment", async () => {
    byReceipt("DEMO000111");
    const never = { confirm: async () => Promise.reject(new Error("asked")) };
    expect(await tool("record_payment", never).run({ ...say, amount: 900, receipt: "demo 000-111" })).toContain("هذا الإيصال");
    expect(await tool("record_payment", never).run({ ...say, receipt: "DEMO000222" })).toContain("تم");
    expect(loadLedgerStore().d1!.map((e) => e.receiptRef)).toEqual(["DEMO000111", "DEMO000222"]);
  });

  it("recorded elsewhere with this receipt while he was answering: seen before writing", async () => {
    saveClientDevicePayment(loadLedgerStore(), { id: "d1", name: "x" }, { amount: 1500, currencyCode: "MRU", date: localDay(new Date()), paymentMethod: "cash", entryId: "older-one" });
    const out = await tool("record_payment", { confirm: async () => true, fresh: async () => void byReceipt("DEMO000333") }).run({ ...say, receipt: "DEMO000333" });
    expect(out).toContain("هذا الإيصال");
    expect(loadLedgerStore().d1).toHaveLength(2);
  });

  it("an expense said twice is asked about", async () => {
    const asked: string[] = [];
    const more = { confirm: async (q: string) => (asked.push(q), false) };
    await tool("add_expense", more).run({ amount: 200, currency: "MRU" });
    await tool("add_expense", more).run({ amount: 200, currency: "MRU" });
    expect(asked).toHaveLength(1);
    expect(loadPersonalExpenses()).toHaveLength(1);
  });
});

describe("💱 سيفا by words", () => {
  const rates = (sifa: number) =>
    window.localStorage.setItem("starnet_currencies_v1", JSON.stringify(Object.fromEntries([["USD", 1], ["MRU", 40], ["SIFA", sifa]].map(([code, rateFromUsd]) => [code, { code, name: code, symbol: code, rateFromUsd, updatedAt: "2026-01-01T00:00:00Z", enabled: true }]))));

  it("locks the customers' rate on the payment, as the windows do; a later rate does not move it", async () => {
    rates(600);
    await tool("record_payment").run({ who: "سالم", amount: 15000, currency: "SIFA", method: "orange" });
    const locked = loadLedgerStore().d1![0]!.sifaMruPer1000;
    expect(locked).toBeGreaterThan(0);
    expect(locked).toBe(customersSifaRate("SIFA"));
    rates(900);
    expect(customersSifaRate("SIFA")).not.toBe(locked);
    expect(loadLedgerStore().d1![0]!.sifaMruPer1000).toBe(locked);
  });

  it("older payments keep what they had", async () => {
    rates(600);
    saveClientDevicePayment(loadLedgerStore(), { id: "d1", name: "x" }, { amount: 7, currencyCode: "SIFA", date: "2026-01-05", paymentMethod: "nita", entryId: "old-one" });
    const old = JSON.stringify(loadLedgerStore().d1![0]);
    await tool("record_payment").run({ who: "سالم", amount: 15000, currency: "SIFA", method: "orange" });
    expect(JSON.stringify(loadLedgerStore().d1![0])).toBe(old);
    expect(loadLedgerStore().d1![0]!.sifaMruPer1000).toBeUndefined();
  });
});
