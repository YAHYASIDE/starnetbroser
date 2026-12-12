import { describe, expect, it } from "vitest";
import { buildDeviceTrace } from "./deviceTrace";
import type { LedgerEntry } from "./ledgerStore";

const SEP = "\u001f";
const entry = (over: Partial<LedgerEntry>): LedgerEntry =>
  ({ id: "e1", kind: "debit", amount: 13500, currency: "SIFA", note: "", email: "", date: "2026-12-11", createdAt: "2026-12-11T09:00:00.000Z", ...over }) as LedgerEntry;

describe("buildDeviceTrace", () => {
  it("lists the device, its operations with D, deletions, team changes, conflicts, moves and the link", () => {
    const text = buildDeviceTrace({
      accountId: "a1",
      devices: [
        { id: "a1", name: "DEV-1", clientId: "c1", starlinkAccountEmail: "demo@starnet-om.com" },
        { id: "a2", name: "DEV-2", clientId: "c2" },
      ],
      ledger: {
        a1: [entry({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 82.43, paidAt: "2026-12-11", settledAt: "2026-12-11T10:00:00.000Z", paidVia: "card" } })],
        a2: [entry({ id: "e9", amount: 14000, email: "demo@starnet-om.com" })],
      },
      clients: { c1: { id: "c1", name: "Client One", repSegments: [{ repId: "r1", from: "2026-11-01T00:00:00.000Z", carry: true }] }, c2: { id: "c2", name: "Client Two" } },
      reps: { r1: { name: "Rep A" } },
      deleted: [{ id: "d1", at: "2026-12-12T08:00:00.000Z", store: "ledger", accountId: "a1", record: entry({ id: "e2", amount: 14000 }) }],
      conflicts: [{ k: "starnet_customer_ledger_v1", r: `a1${SEP}e1`, kept: "remote", lost: JSON.stringify(entry({ starlinkCost: { status: "pending", awaitingBill: { since: "2026-12-11T09:00:00.000Z" } } })), at: "2026-12-11T10:00:00.000Z" }],
      activity: [
        { at: "2026-12-11T10:00:00.000Z", by: "Member B", kind: "edit", k: "starnet_customer_ledger_v1", r: `a1${SEP}e1`, label: "🅳 D 13,500 سيفا", notable: false },
        { at: "2026-12-11T10:00:00.000Z", by: "Member B", kind: "edit", k: "starnet_customer_ledger_v1", r: `a3${SEP}x`, label: "other", notable: false },
      ],
      origins: { [`starnet_customer_ledger_v1|a1${SEP}e1`]: { by: "Member B", at: "2026-12-11T10:00:00.000Z" } },
      moves: [{ accountId: "a1", from: "c1", to: "c2", at: "2026-12-11T11:00:00.000Z", entryId: "e1" }],
      link: { lastAt: "2026-12-12T08:00:00.000Z", lastMessage: "429" },
    });
    expect(text).toContain("DEV-1");
    expect(text).toContain("الزبون عند: Rep A");
    expect(text).toContain("D settled 82.43 USD");
    expect(text).toContain("عبر card");
    expect(text).toContain("🗑️ المحذوفات المسجّلة (1)");
    expect(text).toContain("id=e2");
    expect(text).toContain("👥 ما وصل من الفريق (1)");
    expect(text).toContain("Member B عدّل");
    expect(text).toContain("بقيت نسخة الهاتف الآخر");
    expect(text).toContain("⏳ ينتظر الفاتورة");
    expect(text).toContain("من Client One إلى Client Two - عملية واحدة id=e1");
    expect(text).toContain("على جهاز DEV-2");
    expect(text).toContain("429");
  });
});
