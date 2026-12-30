import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import type { ClientStore } from "./clientStore";
import type { LedgerByAccount } from "./ledgerStore";
import type { RepresentativeStore } from "./repStore";
import { buildScreenIndex, kitKey } from "./screenIndex";
import { homeOpenHref, parseHomeOpen } from "./homeActions";
import { isShortcutRoute } from "./shortcuts";

const device = (o: Partial<StarlinkAccountSummary>) => ({ id: "d1", name: "Demo Shop", kitNumber: "KIT000DEMO01", serialNumber: "4PBA-0000DEMO", rechargeDate: "2027/1/5", balanceDue: "0", serviceStatus: "active", planName: "Roam", expectedEmail: "Demo@Example.com", expectedEmailPassword: "DemoPass-1", wifiPassword: "DemoPass-2", clientId: "c1", ...o }) as unknown as StarlinkAccountSummary;
const clients = { c1: { id: "c1", name: "زبون تجريبي", phone: "+222 90000001" } } as unknown as ClientStore;
const reps = {} as RepresentativeStore;

describe("👁 the list «كلاص» searches on the screen", () => {
  it("each device by its emails, KIT, serial and its customer's number", () => {
    const [d] = buildScreenIndex([device({ extraEmails: [{ address: "Two@example.com", password: "x" }] })], clients, reps, {});
    expect(d!.k).toEqual(["demo@example.com", "two@example.com", "000DEMO01", "4PBA0000DEMO"]);
    expect(d!.p).toEqual(["90000001"]);
    expect(d!.r).toBe("2027-01-05");
    expect(d!.l.join("\n")).toContain("🟢 نشط · Roam");
    expect(d!.l.join("\n")).toContain("زبون تجريبي");
    expect(kitKey("KIT 000-demo01")).toBe("000DEMO01");
  });
  it("never a password", () => {
    expect(JSON.stringify(buildScreenIndex([device({ starlinkPassword: "DemoPass-3" })], clients, reps, {}))).not.toContain("DemoPass");
  });
  it("what he owes as on the card; deleted devices are not there; an archived one says so", () => {
    const ledger = { d1: [{ id: "e", accountId: "d1", kind: "debit", currency: "MRU", amount: 13000, date: "2026-12-01", createdAt: "2026-12-01T00:00:00Z" }] } as unknown as LedgerByAccount;
    const list = buildScreenIndex([device({ archivedAt: "2026-12-01" }), device({ id: "d2", deletedAt: "2026-12-01" })], {}, reps, ledger);
    expect(list).toHaveLength(1);
    expect(list[0]!.l[0]).toContain("الأرشيف");
    expect(list[0]!.l.join()).toContain("13,000");
    expect(list[0]!.l.join()).toContain("الزبون غير محدد");
  });
  it("«افتح الجهاز» is a route of the app", () => {
    const href = homeOpenHref("d 1");
    expect(isShortcutRoute(href)).toBe(true);
    expect(parseHomeOpen(href.slice(1))).toBe("d 1");
    expect(parseHomeOpen("?q=x")).toBeNull();
  });
});
