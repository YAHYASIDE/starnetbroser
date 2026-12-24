import { describe, expect, it } from "vitest";
import { buildDeviceStatementData } from "./deviceStatementImage";
import type { LedgerEntry } from "./ledgerStore";
import { recordPartyAdjustment, updatePartyAdjustment } from "./partyBalanceStore";
import { buildReceiptWhatsAppMessage } from "./receipt";
import { buildAccountStatementMessage } from "./whatsapp";

// Fake data only. 🟠 His Dec 18 2026: 15,000F shows as 15,000F (= 3,000 سيفا stored), + أوقية at the operation's locked rate.
const charge: LedgerEntry = { id: "c1", kind: "debit", amount: 8000, currency: "SIFA", note: "", email: "", date: "2026-12-17", createdAt: "2026-12-17T09:00:00.000Z" };
const franc: LedgerEntry = { id: "p1", kind: "credit", amount: 3000, currency: "SIFA", note: "", email: "", date: "2026-12-18", createdAt: "2026-12-18T09:00:00.000Z", paymentMethod: "orange", sifaMruPer1000: 3600 };
const entries = [charge, franc];

describe("🟠 15,000F everywhere an operation is shown", () => {
  it("the device statement picture: «-15,000F», its أوقية in the note, the balance in سيفا with the فرانك beside it", () => {
    const data = buildDeviceStatementData("demo-device", undefined, entries);
    const pay = data.rows.find((r) => r.label.startsWith("💵"))!;
    expect(pay.amount).toBe("-15,000F");
    expect(pay.note).toContain("≈ 10,800 أوقية");
    expect(pay.amount).not.toContain("3,000");
    expect(pay.balance).toBe("5,000 سيفا (= 25,000F)");
  });

  it("the WhatsApp statement says 15,000F ≈ 10,800 أوقية, not 3,000 سيفا", () => {
    const text = buildAccountStatementMessage("demo-device", entries);
    expect(text).toContain("له 15,000F ≈ 10,800 أوقية");
    expect(text).not.toContain("له 3,000 سيفا");
  });

  it("the receipt (WhatsApp text and PDF) shows the فرانك amount", () => {
    const text = buildReceiptWhatsAppMessage({ payment: franc, entries, deviceName: "demo-device" });
    expect(text).toContain("المبلغ: 15,000F ≈ 10,800 أوقية");
  });

  it("a سيفا payment by cash is untouched", () => {
    const cash = { ...franc, paymentMethod: "cash" as const };
    const text = buildAccountStatementMessage("demo-device", [charge, cash]);
    expect(text).toContain("له 3,000 سيفا");
    expect(text).not.toContain("15,000F");
  });
});

describe("💱 the customers' سيفا rate is locked on the balance entry", () => {
  const base = { partyKind: "client" as const, partyId: "c", direction: "weOwe" as const, amount: 3000, currencyCode: "SIFA", date: "2026-12-18" };
  it("a سيفا entry keeps the rate it was recorded with; a changed rate later never touches it", () => {
    const first = recordPartyAdjustment([], { ...base, sifaMruPer1000: 3600 });
    if (!first.ok) throw new Error("x");
    expect(first.adjustment.sifaMruPer1000).toBe(3600);
    const second = recordPartyAdjustment(first.list, { ...base, sifaMruPer1000: 3550 });
    if (!second.ok) throw new Error("x");
    expect(second.list[0]!.sifaMruPer1000).toBe(3600);
    expect(second.list[1]!.sifaMruPer1000).toBe(3550);
  });
  it("not locked on another currency or with no usable rate", () => {
    const mru = recordPartyAdjustment([], { ...base, currencyCode: "MRU", sifaMruPer1000: 3600 });
    const none = recordPartyAdjustment([], { ...base, sifaMruPer1000: 0 });
    if (!mru.ok || !none.ok) throw new Error("x");
    expect(mru.adjustment.sifaMruPer1000).toBeUndefined();
    expect(none.adjustment.sifaMruPer1000).toBeUndefined();
  });
  it("editing the entry re-locks what the form carries", () => {
    const first = recordPartyAdjustment([], { ...base, sifaMruPer1000: 3600 });
    if (!first.ok) throw new Error("x");
    const edited = updatePartyAdjustment(first.list, first.adjustment.id, { ...base, amount: 4000, sifaMruPer1000: 3600 });
    if (!edited.ok) throw new Error("x");
    expect(edited.adjustment.sifaMruPer1000).toBe(3600);
  });
});
