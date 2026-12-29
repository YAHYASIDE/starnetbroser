// @vitest-environment jsdom
import type { StarlinkAccountSummary } from "@starnet/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake devices and customers only.
const devices: StarlinkAccountSummary[] = [];
vi.mock("./telegramCommands", () => ({ loadAccounts: async () => devices }));
vi.mock("./assistantTools", () => ({ assistantTools: () => [] }));

const { klasTools, runCallsLocally } = await import("./klasTools");
const { loadKlasLog, undoKlasAction } = await import("./klasLog");
const { loadLedgerStore } = await import("./ledgerStore");
const { loadCashEntries } = await import("./cashStore");
const { loadMyReminders } = await import("./myReminders");
const { loadFacts } = await import("./klasMemory");

function device(id: string, name: string, clientId?: string): StarlinkAccountSummary {
  return { id, name, ...(clientId ? { clientId } : {}) } as unknown as StarlinkAccountSummary;
}

const tool = (name: string) => {
  const effects = { calls: [], changed: false };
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

  it("remembers what he teaches", async () => {
    await tool("remember_fact").run({ text: "سعر الشهر 4500 أوقية" });
    expect(loadFacts().map((f) => f.text)).toEqual(["سعر الشهر 4500 أوقية"]);
  });

  it("a learned skill's calls run here, and are noted", async () => {
    const effects = { calls: [], changed: false };
    const out = await runCallsLocally([{ tool: "records_question", args: { kind: "find", name: "سالم" } }], effects);
    expect(out).toContain("سالم");
    expect(effects.calls).toHaveLength(1);
  });
});
