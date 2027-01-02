import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import type { ClientStore } from "./clientStore";
import type { LedgerByAccount } from "./ledgerStore";
import type { RepresentativeStore } from "./repStore";
import { buildScreenIndex as build, clientOfPick, indexClients, kitKey, mailKey, type IndexedDevice } from "./screenIndex";
import { homeOpenHref, parseHomeOpen } from "./homeActions";
import { isShortcutRoute } from "./shortcuts";

const device = (o: Partial<StarlinkAccountSummary>) => ({ id: "d1", name: "Demo Shop", kitNumber: "KIT000DEMO01", serialNumber: "4PBA-0000DEMO", rechargeDate: "2027/1/5", balanceDue: "0", serviceStatus: "active", planName: "Roam", expectedEmail: "Demo@Example.com", expectedEmailPassword: "DemoPass-1", wifiPassword: "DemoPass-2", clientId: "c1", ...o }) as unknown as StarlinkAccountSummary;
/** The devices he has; those in the trash are looked at on their own below. */
const buildScreenIndex = (...args: Parameters<typeof build>) => build(...args).filter((d): d is IndexedDevice => !("x" in d));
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
  it("found as the home search finds it: hidden marks pasted with an email, an email or a KIT in the name, Gmail dots", () => {
    const keys = (o: Partial<StarlinkAccountSummary>) => buildScreenIndex([device({ kitNumber: "", serialNumber: "", ...o })], clients, reps, {})[0]!.k;
    expect(keys({ expectedEmail: "\u2066Demo.One@Example.com\u2069 " })).toEqual(["demo.one@example.com"]);
    expect(keys({ expectedEmail: "", name: "محل demo2@example.com kit 000demo09" })).toEqual(["demo2@example.com", "000DEMO09"]);
    expect(keys({ expectedEmail: "Demo.User+a@Gmail.com" })).toEqual(["demouser@gmail.com"]);
    expect(keys({ expectedEmail: "", starlinkId: "SL-0000-11-22" })).toEqual(["SL00001122"]);
    expect(mailKey("a.b@example.com")).toBe("a.b@example.com");
  });
  it("one in the trash: only its name and what it is found by", () => {
    expect(build([device({ deletedAt: "2026-12-01" })], clients, reps, {})).toEqual([{ id: "d1", n: "Demo Shop", k: ["demo@example.com", "000DEMO01", "4PBA0000DEMO"], x: 1 }]);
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

describe("👤 customers with no device in use, for «دفعة زبون»", () => {
  const all = { c1: { id: "c1", name: "زبون تجريبي" }, c2: { id: "c2", name: "مجموعة تجريبية", phone: "+222 90000009" }, c3: { id: "c3", name: "+22290000003", phone: "+22290000003", noName: true }, c4: { id: "c4", name: "زبون المندوب", repSegments: [{ repId: "r1", from: "2026-01-01", carry: true }] } } as unknown as ClientStore;
  it("every customer with how many devices they have and what they owe", () => {
    const list = indexClients([device({}), device({ id: "d2", clientId: "c3", archivedAt: "2026-12-01" })], all, { r1: { id: "r1", name: "م", customersHidden: true } } as unknown as RepresentativeStore, (id) => (id === "c2" ? { MRU: 15000, SIFA: -20 } : {}) as Record<string, number>);
    // not one of a rep whose customers he hid
    expect(list.map((c) => c.id).sort()).toEqual(["client:c1", "client:c2", "client:c3"]);
    expect(list.find((c) => c.id === "client:c1")!.l[0]).toContain("👤 زبون · جهاز واحد");
    const two = list.find((c) => c.id === "client:c2")!;
    expect(two).toMatchObject({ p: ["90000009"], k: [], c: 1 });
    expect(two.l[0]).toContain("👤 زبون · بلا جهاز");
    expect(two.l[1]).toMatch(/عليه .*15,000/);
    expect(two.l[2]).toMatch(/له .*20/);
    expect(clientOfPick(two.id)).toBe("c2");
    expect(clientOfPick("d1")).toBeUndefined();
    // 🔢 «SL-KIT 57» over a conversation is them
    const [named] = indexClients([], { c1: all.c1! }, {}, () => ({}), { c1: { n: 57, at: "2027-01-01" } });
    expect(named).toMatchObject({ n: "SL-KIT 57 زبون تجريبي", q: 57 });
    expect(list[0]).not.toHaveProperty("q");
  });
  it("a device carries its customer, its last operation and whether it has له or عليه", () => {
    const ledger = { d1: [{ id: "e1", direction: "gave", amount: 50, currency: "MRU", date: "2026-12-01", createdAt: "2026-12-02T10:00:00.000Z" }, { id: "e2", direction: "gave", amount: 50, currency: "MRU", date: "2026-11-01", createdAt: "2026-11-02T10:00:00.000Z" }] } as unknown as LedgerByAccount;
    const [one, two] = buildScreenIndex([device({}), device({ id: "d2", clientId: undefined })], clients, reps, ledger);
    expect(one).toMatchObject({ g: "client:c1", t: Date.parse("2026-12-02T10:00:00.000Z") });
    expect(one!.o).toBe(one!.l.some((l) => l.startsWith("💰")) ? 1 : undefined);
    expect(two).not.toHaveProperty("g");
    expect(two).not.toHaveProperty("t");
  });
});
