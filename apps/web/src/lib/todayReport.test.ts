import { DeviceStatus, type StarlinkAccountSummary } from "@starnet/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEntry } from "./ledgerStore";
import type { MyReminder } from "./myReminders";
import type { PaymentPromise } from "./paymentPromises";
import { buildTodayReport } from "./todayReport";

// Fake devices and people only.
function account(id: string, extra: Partial<StarlinkAccountSummary> = {}): StarlinkAccountSummary {
  return {
    id, customerId: id, name: `جهاز ${id}`, deviceName: "Kit", kitNumber: "", serialNumber: "", standbyDate: "", rechargeDate: "",
    balanceDue: "0", currency: "USD", dishStatus: DeviceStatus.GREEN, wifiStatus: DeviceStatus.GREEN, alertReason: "",
    lastUpdated: "", lastSuccessfulScanAt: null, planName: "", ...extra,
  };
}
const DAY = "2026-06-15";
const NOW = new Date(2026, 5, 15, 12, 0).getTime();
const promise = (id: string, dueDate: string, status: PaymentPromise["status"] = "open") =>
  ({ id, name: `زبون ${id}`, amount: 2000, currency: "MRU", dueDate, status, createdAt: "" }) as PaymentPromise;
const reminder = (id: string, at: number, extra: Partial<MyReminder> = {}) =>
  ({ id, kind: "device", targetId: "a", name: `تذكير ${id}`, at, note: "", createdAt: "", ...extra }) as MyReminder;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("buildTodayReport", () => {
  it("says so when nothing moved today, and lists nothing else", () => {
    const report = buildTodayReport({ day: DAY, now: NOW, accounts: [account("a")], ledgerStore: {}, cash: [], sessions: {}, promises: [], reminders: [] });
    expect(report.attention).toEqual([]);
    expect(report.promises).toEqual([]);
    expect(report.reminders).toEqual([]);
    expect(report.figures.length).toBeGreaterThan(0);
  });

  it("lists devices that need attention with every reason, skipping deleted ones", () => {
    const report = buildTodayReport({
      day: DAY,
      now: NOW,
      accounts: [
        account("out"),
        account("stop", { serviceStatus: "suspended", rechargeDate: DAY }),
        account("ok"),
        account("gone", { deletedAt: "2026-06-01", serviceStatus: "suspended" }),
      ],
      ledgerStore: {},
      cash: [],
      sessions: { out: { status: "loginRequired", checkedAt: "" } as never },
      promises: [],
      reminders: [],
    });
    const byId = Object.fromEntries(report.attention.map((a) => [a.id, a.why]));
    expect(Object.keys(byId).sort()).toEqual(["out", "stop"]);
    expect(byId.out).toBe("خرج من الحساب");
    expect(byId.stop).toContain("موقوف");
  });

  it("today's money lines come from «ملخص آخر اليوم»", () => {
    const entry = { id: "1", kind: "credit", amount: 1000, currency: "MRU", date: DAY, note: "", email: "", createdAt: `${DAY}T10:00:00Z` } as LedgerEntry;
    const report = buildTodayReport({ day: DAY, now: NOW, accounts: [account("a")], ledgerStore: { a: [entry] }, cash: [], sessions: {}, promises: [], reminders: [] });
    expect(report.figures.join("\n")).toContain("1,000");
  });

  it("promises overdue and due today, and reminders due today - not later ones, not resolved ones", () => {
    const report = buildTodayReport({
      day: DAY,
      now: NOW,
      accounts: [],
      ledgerStore: {},
      cash: [],
      sessions: {},
      promises: [promise("1", "2026-06-10"), promise("2", DAY), promise("3", "2026-06-20"), promise("4", DAY, "kept")],
      reminders: [reminder("x", NOW - 3600_000, { note: "اتصل" }), reminder("y", NOW + 5 * 86400_000)],
    });
    expect(report.promises).toEqual(["زبون 1 · 2,000 MRU · متأخر منذ 2026-06-10", "زبون 2 · 2,000 MRU · اليوم"]);
    expect(report.reminders).toEqual(["تذكير x · اتصل"]);
  });
});
