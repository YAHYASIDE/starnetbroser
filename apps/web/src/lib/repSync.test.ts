import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { readRepChangesFile, type RepChangesPayload } from "./repChanges";
import {
  acceptPayload, appendLog, buildMessages, editFieldsOf, goneDevices, logEntryOf, markSent, offeredDevices, outcomeOf, planEdits, planIncoming, planSend,
  refusedEntry, sessionHash, summarizeLog, type RepSyncBase,
} from "./repSync";
import { ACCOUNTS_KEY, CLIENTS_KEY, LEDGER_KEY } from "./repWorkspace";

// Fake values only. 🔄 Phase 1 of the reps' Cloudflare sync (his Dec 20 2026 decision): devices + sessions, never money.
const IN = (v: string) => ({ "https://starlink.com": `_ga=x; Starlink.Com.Access.V1=chunks-2; Starlink.Com.Access.V1C1=${v}` });
const OUT = { "https://starlink.com": "_ga=x; cf_bm=y" };
const dev = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `Demo ${id}`, expectedEmail: `${id}@example.test`, kitNumber: `KIT-${id}`, ...extra });
const acct = (id: string, extra: Record<string, unknown> = {}) => dev(id, extra) as unknown as StarlinkAccountSummary;
const CODE = "DemoPass-1";

describe("📤 the rep's side: what goes out and when", () => {
  const devices = { d1: dev("d1"), d2: dev("d2") };

  it("a new device goes out with its signed-in session; a signed-out one goes without a session", () => {
    const picks = planSend(devices, { d1: IN("a"), d2: OUT }, {});
    expect(picks.map((p) => p.id)).toEqual(["d1", "d2"]);
    expect(Object.keys(picks[0]!.sessions)).toEqual(["d1"]);
    expect(picks[1]!.sessions).toEqual({});
  });

  it("nothing changed = nothing sent; a record edit resends; a NEW session resends (the same one never does)", () => {
    let sent = markSent({}, planSend(devices, { d1: IN("a"), d2: IN("b") }, {}));
    expect(planSend(devices, { d1: IN("a"), d2: IN("b") }, sent)).toEqual([]);
    expect(planSend({ ...devices, d1: dev("d1", { kitNumber: "KIT-NEW" }) }, {}, sent).map((p) => p.id)).toEqual(["d1"]);
    const again = planSend(devices, { d1: IN("a2"), d2: IN("b") }, sent);
    expect(again.map((p) => p.id)).toEqual(["d1"]);
    sent = markSent(sent, again);
    expect(planSend(devices, { d1: IN("a2") }, sent)).toEqual([]);
    expect(sessionHash(IN("x"))).toBe(sessionHash({ ...IN("x") }));
  });

  it("a Starlink sync (a changed balance or date) is not an edit by the rep: no resend", () => {
    const sent = markSent({}, planSend(devices, {}, {}));
    expect(planSend({ d1: dev("d1", { balanceDue: "9", lastUpdated: "now" }), d2: devices.d2 }, {}, sent)).toEqual([]);
  });

  it("the offered devices carry NO customer link and NO money field (the customer's name stays text)", () => {
    const stores = {
      [ACCOUNTS_KEY]: [dev("d1", { clientId: "c1", renewalPlan: { price: 5 }, travelRegistrationPrice: 9 })],
      [CLIENTS_KEY]: { c1: { id: "c1", name: "Demo Customer", phone: "000" } },
      [LEDGER_KEY]: { d1: [{ id: "e1", kind: "debit", amount: 5000 }] },
    };
    const out = offeredDevices(stores);
    expect(out.d1).not.toHaveProperty("clientId");
    expect(out.d1).not.toHaveProperty("renewalPlan");
    expect(out.d1!.repClientName).toBe("Demo Customer");
    expect(JSON.stringify(out)).not.toContain("5000");
  });

  it("the sealed message is a devices file: changes EMPTY, no ledger, no phone key; Cloudflare-side text has no readable data", async () => {
    const picks = planSend({ d1: dev("d1", { clientId: undefined }) }, { d1: IN("secret-cookie-value") }, {});
    const messages = await buildMessages("r1", picks, ["d1", "d2"], CODE, new Date("2026-12-20T10:00:00Z"));
    expect(messages).toHaveLength(1);
    expect(messages[0]!.kind).toBe("devices");
    expect(messages[0]!.data).not.toContain("secret-cookie-value");
    expect(messages[0]!.data).not.toContain("d1@example.test");
    const opened = await readRepChangesFile(messages[0]!.data, CODE);
    expect(opened.changes).toEqual({});
    expect(Object.keys(opened.devices!)).toEqual(["d1"]);
    expect(opened.deviceIds).toEqual(["d1", "d2"]);
    expect(opened).not.toHaveProperty("phoneKey");
    for (const key of ["starnet_customer_ledger_v1", "starnet_party_adjustments_v1", "starnet_payment_allocations_v1"]) expect(JSON.stringify(opened)).not.toContain(key);
  });
});

describe("🛡️ the operator accepts devices and sessions only - money is refused", () => {
  const payload = (over: Partial<RepChangesPayload> = {}): RepChangesPayload => ({
    id: "m1", repId: "r1", sentAt: "2026-12-20T10:00:00Z", changes: {}, sessions: { d1: IN("a"), "mail:d1": IN("m"), other: IN("z") }, devices: { d1: dev("d1") }, deviceIds: ["d1"], ...over,
  });

  it("a plain devices file is accepted; a session of a device not in it is dropped", () => {
    const a = acceptPayload(payload(), "r1");
    expect(a.ok).toBe(true);
    if (a.ok) expect(Object.keys(a.sessions).sort()).toEqual(["d1", "mail:d1"]);
  });

  it("ANY record of another store (a payment, a shipment, a customer, an edit) in `changes` refuses the whole file", () => {
    const money = { starnet_customer_ledger_v1: { set: { e1: { id: "e1", kind: "credit", amount: 1000 } }, removed: [] } };
    const clients = { [CLIENTS_KEY]: { set: { c1: { id: "c1", name: "Demo Customer" } }, removed: [] } };
    const accounts = { [ACCOUNTS_KEY]: { set: { d1: dev("d1") }, removed: [] } };
    for (const changes of [money, clients, accounts]) {
      const out = acceptPayload(payload({ changes }), "r1");
      expect(out.ok).toBe(false);
    }
  });

  it("a file from another rep's box, or with no devices, is refused", () => {
    expect(acceptPayload(payload({ repId: "r2" }), "r1").ok).toBe(false);
    expect(acceptPayload(payload({ devices: {} }), "r1").ok).toBe(false);
    expect(acceptPayload(payload({ devices: undefined }), "r1").ok).toBe(false);
  });

  it("the fields only the operator decides are removed from the device: customer, rep, deleted, money", () => {
    const a = acceptPayload(
      payload({ devices: { d1: dev("d1", { clientId: "c9", representativeId: "r9", deletedAt: "x", archivedAt: "y", renewalPlan: { price: 1 }, travelRegistrationPrice: 4, addedByRepId: "r9" }) } }),
      "r1",
    );
    expect(a.ok).toBe(true);
    if (a.ok) for (const f of ["clientId", "representativeId", "deletedAt", "archivedAt", "renewalPlan", "travelRegistrationPrice", "addedByRepId"]) expect(a.devices.d1).not.toHaveProperty(f);
  });
});

describe("✏️ an edit applies only if the operator did not change the field since the rep's last change", () => {
  const owner = { d1: { ...dev("d1"), representativeId: "r1" }, d2: { ...dev("d2"), representativeId: "r2" } } as Record<string, Record<string, unknown>>;
  const matches = { d1: { ownerId: "d1", trashed: false }, d2: { ownerId: "d2", trashed: false }, d3: { ownerId: null, trashed: false } };

  it("first contact: fills only EMPTY fields and becomes the base - nothing of his is replaced", () => {
    const plan = planEdits(owner, matches, { d1: dev("d1", { name: "Rep's name", phone: "123" }) }, {}, "r1");
    expect(plan.patches).toEqual([{ ownerId: "d1", name: "Demo d1", patch: { phone: "123" } }]);
    expect(plan.conflicts).toEqual([]);
    expect(plan.nextBase.d1!.name).toBe("Rep's name");
  });

  it("the rep changes a field the operator left alone → applied", () => {
    const base: RepSyncBase = { d1: editFieldsOf(owner.d1) };
    const plan = planEdits(owner, matches, { d1: dev("d1", { kitNumber: "KIT-9999" }) }, base, "r1");
    expect(plan.patches[0]!.patch).toEqual({ kitNumber: "KIT-9999" });
    expect(plan.nextBase.d1!.kitNumber).toBe("KIT-9999");
  });

  it("the operator changed it after the rep's last change → his value stays and he is told", () => {
    const mine = { d1: { ...owner.d1!, kitNumber: "KIT-MINE" } };
    const base: RepSyncBase = { d1: editFieldsOf(owner.d1) };
    const plan = planEdits(mine, matches, { d1: dev("d1", { kitNumber: "KIT-9999" }) }, base, "r1");
    expect(plan.patches).toEqual([]);
    expect(plan.conflicts).toMatchObject([{ ownerId: "d1", field: "kitNumber", mine: "KIT-MINE", theirs: "KIT-9999" }]);
  });

  it("an unchanged field, an erased field, another rep's device and an unknown device change nothing", () => {
    const base: RepSyncBase = { d1: editFieldsOf(owner.d1) };
    expect(planEdits(owner, matches, { d1: dev("d1") }, base, "r1").patches).toEqual([]);
    expect(planEdits(owner, matches, { d1: dev("d1", { expectedEmail: "" }) }, base, "r1").patches).toEqual([]);
    expect(planEdits(owner, matches, { d2: dev("d2", { name: "Hijack" }), d3: dev("d3") }, {}, "r1").patches).toEqual([]);
  });

  it("only the listed fields can ever be edited - a rep's attempt on the customer, the rep or money does nothing", () => {
    const out = planEdits(owner, matches, { d1: dev("d1", { clientId: "c9", representativeId: "r9", renewalPlan: { price: 1 }, rechargeDate: "2030/01/01" }) }, { d1: editFieldsOf(owner.d1) }, "r1");
    expect(out.patches).toEqual([]);
  });
});

describe("📥 one message on the operator's phone", () => {
  const accepted = (devices: Record<string, Record<string, unknown>>, sessions: Record<string, Record<string, string>> = {}) => ({ ok: true as const, devices, sessions, deviceIds: Object.keys(devices) });

  it("new + session → installed; signed-out one of his takes the rep's session; his signed-in one keeps its own", () => {
    const owner = [acct("d2", { representativeId: "r1" }), acct("d3", { representativeId: "r1" })];
    const plan = planIncoming(accepted({ d1: dev("d1"), d2: dev("d2"), d3: dev("d3") }, { d1: IN("a"), d2: IN("b"), d3: IN("c") }), owner, new Set(["d3"]), {}, "r1");
    expect(plan.plan.install.map((d) => d.id)).toEqual(["d1"]);
    expect(plan.plan.lend.map((d) => d.ownerId)).toEqual(["d2"]);
    expect(plan.plan.keep.map((d) => d.id)).toEqual(["d3"]);
  });

  it("a new device with no session is not installed and says why; a trashed one never returns", () => {
    const owner = [acct("d4", { representativeId: "r1", deletedAt: "2026-12-01T00:00:00Z" })];
    const plan = planIncoming(accepted({ d1: dev("d1"), d4: dev("d4") }, { d4: IN("x") }), owner, new Set(), {}, "r1");
    const out = outcomeOf(plan.plan, plan.edits, plan.foreign, []);
    expect(out.rejected.map((r) => r.name)).toEqual(["Demo d1", "Demo d4"]);
    expect(out.rejected[0]!.reason).toContain("بلا جلسة");
    expect(out.rejected[1]!.reason).toContain("محذوفاتك");
  });

  it("a device the operator has for ANOTHER rep is refused whole (no install, edit or session)", () => {
    const owner = [acct("d5", { representativeId: "r2" })];
    const plan = planIncoming(accepted({ d5: dev("d5", { name: "Hijack" }) }, { d5: IN("x") }), owner, new Set(), {}, "r1");
    expect(plan.plan.install).toEqual([]);
    expect(plan.plan.lend).toEqual([]);
    expect(plan.edits.patches).toEqual([]);
    expect(outcomeOf(plan.plan, plan.edits, plan.foreign, []).rejected[0]!.reason).toContain("مندوب آخر");
  });

  it("a device he removed from his phone: only a notice - and only for a device the operator still has live", () => {
    const gone = goneDevices(["d1", "d2", "d9"], ["d1"], [{ id: "d2", name: "Demo d2" }]);
    expect(gone).toEqual([{ id: "d2", name: "Demo d2" }]);
    expect(goneDevices(undefined, ["d1"], [{ id: "d2", name: "x" }])).toEqual([]);
    expect(goneDevices(["d1"], [], [{ id: "d1", name: "x" }])).toEqual([]);
  });
});

describe("📋 the rep's card: «آخر مزامنة»", () => {
  const outcome = { installed: ["a", "b"], lent: ["c"], kept: [], edited: ["a"], rejected: [{ name: "e", reason: "بلا جلسة" }], notices: [] };

  it("adds up what arrived, how many sessions went in and what was refused and why; the log is capped and keyed by message", () => {
    let log = appendLog([], logEntryOf("m1", "r1", "2026-12-20T09:00:00Z", "2026-12-20T09:01:00Z", 4, outcome));
    log = appendLog(log, logEntryOf("m2", "r1", "2026-12-20T09:02:00Z", "2026-12-20T09:03:00Z", 1, { ...outcome, rejected: [] }));
    log = appendLog(log, logEntryOf("m2", "r1", "2026-12-20T09:02:00Z", "2026-12-20T09:03:00Z", 1, { ...outcome, rejected: [] }));
    expect(log).toHaveLength(2);
    const s = summarizeLog(log, "r1")!;
    expect(s.line).toContain("وصل 5 جهازًا");
    expect(s.line).toContain("رُفض 1");
    expect(s.rejected).toEqual([{ name: "e", reason: "بلا جلسة" }]);
    expect(summarizeLog(log, "other")).toBeNull();
    expect(refusedEntry("m3", "r1", "2026-12-20T10:00:00Z", "يحمل بيانات غير الأجهزة").rejected[0]!.reason).toContain("غير الأجهزة");
  });
});
