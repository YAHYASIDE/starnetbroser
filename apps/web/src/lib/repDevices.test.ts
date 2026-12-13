import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { applyRepChangeSet, buildRepChangesFile, readRepChangesFile } from "./repChanges";
import { describePlan, devicesChangeSet, hasDevicesList, matchOwners, planRepDevices, repDevicesOf, sessionsToImport } from "./repDevices";
import { withDevicesFile } from "./repDevicesInbox";
import { ACCOUNTS_KEY, CLIENTS_KEY, LEDGER_KEY } from "./repWorkspace";

/** 🔑 «الأجهزة والجلسات فقط» (his Dec 13 2026): the rep's devices and sessions, no customers, no money. Fake data only. */

const IN = (v: string) => ({ "https://starlink.com": `_ga=x; Starlink.Com.Access.V1=chunks-2; Starlink.Com.Access.V1C1=${v}` });
const OUT = { "https://starlink.com": "_ga=x; cf_bm=y" };
const dev = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `Demo ${id}`, expectedEmail: `${id}@example.test`, ...extra });
const acct = (id: string, extra: Record<string, unknown> = {}) => dev(id, extra) as unknown as StarlinkAccountSummary;

describe("the rep's side: what goes in the file", () => {
  const stores = {
    [ACCOUNTS_KEY]: [
      dev("d1", { clientId: "c1", renewalPlan: { price: 5 }, travelRegistrationPrice: 9, kitNumber: "KIT-1234" }),
      dev("d2"),
      dev("d3", { deletedAt: "2026-12-01T00:00:00Z" }),
      dev("d4", { archivedAt: "2026-12-02T00:00:00Z" }),
    ],
    [CLIENTS_KEY]: { c1: { id: "c1", name: "Demo Customer", phone: "000" } },
  };

  it("every live device, without its customer link and money fields; the customer's NAME stays as the card's text", () => {
    const out = repDevicesOf(stores);
    expect(Object.keys(out)).toEqual(["d1", "d2"]);
    expect(out.d1).not.toHaveProperty("clientId");
    expect(out.d1).not.toHaveProperty("renewalPlan");
    expect(out.d1).not.toHaveProperty("travelRegistrationPrice");
    expect(out.d1!.repClientName).toBe("Demo Customer");
    expect(out.d1!.kitNumber).toBe("KIT-1234");
    expect(JSON.stringify(out)).not.toContain("000"); // the customer's phone never goes
    expect(out.d2).not.toHaveProperty("repClientName");
  });

  it("travels inside the encrypted rep file with an empty changes list (an older operator app sees nothing to install)", async () => {
    const devices = repDevicesOf(stores);
    const text = await buildRepChangesFile({ id: "f1", repId: "r1", sentAt: "2026-12-13T10:00:00Z", changes: {}, sessions: { d1: IN("a") }, devices }, "DemoPass-1");
    expect(text).not.toContain("Demo d1");
    const back = await readRepChangesFile(text, "DemoPass-1");
    expect(back.changes).toEqual({});
    expect(hasDevicesList(back.devices)).toBe(true);
    expect(Object.keys(back.devices!)).toEqual(["d1", "d2"]);
    expect(hasDevicesList(undefined)).toBe(false);
    expect(hasDevicesList([])).toBe(false);
  });
});

describe("the operator's preview", () => {
  const devices = {
    newIn: dev("newIn"),
    newOut: dev("newOut"),
    mineIn: dev("mineIn"),
    mineOutWith: dev("mineOutWith"),
    mineOutWithout: dev("mineOutWithout"),
    trashed: dev("trashed"),
    sameEmail: dev("sameEmail", { expectedEmail: "owned@example.test" }),
  };
  const sessions = { newIn: IN("1"), newOut: OUT, mineIn: IN("2"), mineOutWith: IN("3"), mineOutWithout: OUT, trashed: IN("4"), sameEmail: IN("5") };
  const owner = [acct("mineIn"), acct("mineOutWith"), acct("mineOutWithout"), acct("trashed", { deletedAt: "2026-12-01T00:00:00Z" }), acct("owned", { expectedEmail: "owned@example.test" })];

  it("matches by id, then by the same email / KIT; a trashed device stays trashed", () => {
    const m = matchOwners(devices, owner);
    expect(m.newIn).toEqual({ ownerId: null, trashed: false });
    expect(m.mineIn).toEqual({ ownerId: "mineIn", trashed: false });
    expect(m.trashed).toEqual({ ownerId: null, trashed: true });
    expect(m.sameEmail).toEqual({ ownerId: "owned", trashed: false });
  });

  it("new + session → install; his signed-out + session → takes it; signed in → untouched; no session → left; trashed → reported", () => {
    const matches = matchOwners(devices, owner);
    const plan = planRepDevices(devices, sessions, matches, new Set(["mineIn"]));
    expect(plan.install.map((d) => d.id)).toEqual(["newIn"]);
    expect(plan.lend.map((d) => `${d.fileId}→${d.ownerId}`)).toEqual(["mineOutWith→mineOutWith", "sameEmail→owned"]);
    expect(plan.keep.map((d) => d.id)).toEqual(["mineIn"]);
    expect(plan.noSession).toEqual([
      { id: "newOut", name: "Demo newOut", onOwner: false },
      { id: "mineOutWithout", name: "Demo mineOutWithout", onOwner: true },
    ]);
    expect(plan.trashed.map((d) => d.id)).toEqual(["trashed"]);
    expect(describePlan(plan)).toBe("📡 جديدة تُثبَّت 1 · 🔑 تأخذ الجلسة 2 · ✓ مسجّلة عندك 1 · ⚠️ بلا جلسة 2 · 🗑️ في محذوفاتك 1");
  });

  it("his own signed-in session is never written over, and a lent one goes under HIS id", () => {
    const plan = planRepDevices(devices, { ...sessions, "mail:newIn": IN("m"), "mail:sameEmail": IN("n") }, matchOwners(devices, owner), new Set(["mineIn"]));
    const put = sessionsToImport(plan, { ...sessions, "mail:newIn": IN("m"), "mail:sameEmail": IN("n") });
    expect(Object.keys(put).sort()).toEqual(["mail:newIn", "mail:owned", "mineOutWith", "newIn", "owned"]);
    expect(put.owned).toEqual(sessions.sameEmail);
    expect(put).not.toHaveProperty("mineIn");
  });
});

describe("installing: only devices - no customer, no operation, nothing else changes", () => {
  it("the new device arrives under the rep, marked as his, with no customer link; the owner's other stores are not written", () => {
    const owner = {
      [ACCOUNTS_KEY]: [dev("old")],
      [CLIENTS_KEY]: { c9: { id: "c9", name: "Demo Owner Customer" } },
      [LEDGER_KEY]: { old: [{ id: "e1", kind: "credit", amount: 5, currency: "MRU" }] },
    };
    const devices = repDevicesOf({ [ACCOUNTS_KEY]: [dev("new1", { clientId: "c1", renewalPlan: { price: 5 } })], [CLIENTS_KEY]: { c1: { id: "c1", name: "Demo Customer" } } });
    const result = applyRepChangeSet(owner, devicesChangeSet(devices, ["new1"]), "r1", new Date("2026-12-13T10:00:00Z"));
    expect(Object.keys(result.stores)).toEqual([ACCOUNTS_KEY]);
    const list = result.stores[ACCOUNTS_KEY] as Record<string, unknown>[];
    const added = list.find((a) => a.id === "new1")!;
    expect(added).toMatchObject({ representativeId: "r1", addedByRepId: "r1", repClientName: "Demo Customer" });
    expect(added).not.toHaveProperty("clientId");
    expect(added).not.toHaveProperty("renewalPlan");
    expect(list.find((a) => a.id === "old")).toEqual(owner[ACCOUNTS_KEY][0]);
    expect(result.summary).toMatchObject({ newDevices: 1, newClients: 0, payments: 0, shipments: 0, other: 0 });
    expect(result.newDeviceIds).toEqual(["new1"]);
  });

  it("the newest devices file of a rep replaces his older one - the others stay", () => {
    const f = (repId: string, id: string) => ({ id, repId, sentAt: "", receivedAt: "", file: "x", count: 1 });
    const out = withDevicesFile([f("r1", "a"), f("r2", "b")], f("r1", "c"));
    expect(out.map((x) => x.id).sort()).toEqual(["b", "c"]);
  });
});
