import { afterEach, describe, expect, it, vi } from "vitest";
import { CURRENCIES_EVENT, defaultCurrencyStore, saveCurrencyStore, type CurrencyStore } from "./currencyStore";
import { buildRepInbox, openInbox, sealInbox } from "./repDownlink";
import { applyInboxRates } from "./repDownlinkRun";
import type { RepInbox } from "./repDownlink";

const inbox = (rate: number): RepInbox => ({
  v: 1,
  at: "2026-12-20T10:00:00.000Z",
  repId: "demo-rep",
  currencies: { MRU: { code: "MRU", name: "أوقية", symbol: "MRU", rateFromUsd: rate, enabled: true, updatedAt: "2026-12-20T09:00:00.000Z" } },
  devices: {},
  customers: {},
  share: { confirmed: {}, left: {}, expected: {}, expectedCount: 0 },
  renewals: {},
});

describe("💱 the rep's read-only currencies follow the operator's rates exactly", () => {
  it("adds a missing currency with the operator's rate, and updates a changed one", () => {
    const first = applyInboxRates(defaultCurrencyStore(), inbox(40));
    expect(first.MRU.rateFromUsd).toBe(40);
    const second = applyInboxRates(first, inbox(41));
    expect(second.MRU.rateFromUsd).toBe(41);
    expect(first.MRU.rateFromUsd).toBe(40); // never mutates the old store
  });

  it("leaves an identical store untouched (no useless write)", () => {
    const once = applyInboxRates(defaultCurrencyStore(), inbox(40));
    const twice = applyInboxRates(once, inbox(40));
    expect(twice.MRU).toBe(once.MRU);
  });
});

describe("💱 from the operator's currencies to the rep's card (his Dec 23 2026 report: 🙈 showed nothing)", () => {
  const at = "2026-12-23T10:00:00.000Z";
  const cur = (code: string, rateFromUsd: number, extra: Record<string, unknown> = {}) => ({ code, name: code, symbol: code, rateFromUsd, updatedAt: at, enabled: true, ...extra });

  it("أوقية and سيفا survive the sealed snapshot into a phone that had neither", async () => {
    const operator = { USD: cur("USD", 1), MRU: cur("MRU", 40, { pinnedAt: at }), SIFA: cur("SIFA", 600, { changes: [{ at, by: "x", what: "rate", rate: 600 }] }) };
    const built = buildRepInbox({
      repId: "demo-rep",
      now: new Date(at),
      accounts: [],
      clients: {},
      ledger: {},
      currencies: operator,
      position: { customers: [], share: {}, shareBalance: {}, expectedShare: {}, expectedCount: 0 },
      renewals: [],
    });
    const opened = await openInbox(await sealInbox(built, "ABCD-EFGH-JKMN"), "ABCD-EFGH-JKMN", "demo-rep");
    const rep = applyInboxRates(defaultCurrencyStore(), opened!);
    expect(rep.MRU?.rateFromUsd).toBe(40);
    expect(rep.SIFA?.rateFromUsd).toBe(600);
  });

  describe("📌 a rate pinned in the copy he got", () => {
    afterEach(() => vi.unstubAllGlobals());
    const phone = (stored: CurrencyStore) => {
      const data = new Map([["starnet_currencies_v1", JSON.stringify(stored)]]);
      const events: string[] = [];
      const localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
      vi.stubGlobal("window", { localStorage, dispatchEvent: (e: Event) => (events.push(e.type), true) });
      return { read: () => JSON.parse(data.get("starnet_currencies_v1")!) as CurrencyStore, events };
    };

    it("still follows the operator's new rate, and the open screen is told", () => {
      const stored = { USD: cur("USD", 1), MRU: cur("MRU", 40, { pinnedAt: at }) } as CurrencyStore;
      const p = phone(stored);
      saveCurrencyStore(applyInboxRates(stored, inbox(42)), { mirror: true });
      expect(p.read().MRU?.rateFromUsd).toBe(42);
      expect(p.events).toContain(CURRENCIES_EVENT);
    });

    it("is still protected on the operator's own saves", () => {
      const stored = { USD: cur("USD", 1), MRU: cur("MRU", 40, { pinnedAt: at }) } as CurrencyStore;
      const p = phone(stored);
      saveCurrencyStore(applyInboxRates(stored, inbox(42)));
      expect(p.read().MRU?.rateFromUsd).toBe(40);
    });
  });
});
