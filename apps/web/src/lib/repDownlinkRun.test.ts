import { describe, expect, it } from "vitest";
import { defaultCurrencyStore } from "./currencyStore";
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
