import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { readRepChangesFile, type RepChangesPayload } from "./repChanges";
import {
  acceptPayload, appendLog, buildMessages, deviceLines, editFieldsOf, offeredClients, goneDevices, logEntryOf, markSent, offeredDevices, outcomeOf, planEdits, planIncoming, planSend,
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
    // it carries a session: its own kind, so the operator's background page leaves it for the app (Dec 21 2026)
    expect(messages[0]!.kind).toBe("sessions");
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

  it("a device written wrongly by his phone (a number, a missing text) is made readable: it can't stop the operator's home page", () => {
    const { name: _name, ...rest } = dev("d1");
    void _name;
    const a = acceptPayload(payload({ devices: { d1: { ...rest, balanceDue: 0, rechargeDate: null, kitNumber: { x: 1 } } as never } }), "r1");
    expect(a.ok && a.devices.d1).toMatchObject({ name: "", balanceDue: "0", rechargeDate: "", kitNumber: "", currency: expect.any(String), planName: "" });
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

describe("🚫 a rep's edit of a device's data is NEVER applied - it is only reported", () => {
  const owner = { d1: { ...dev("d1"), representativeId: "r1" }, d2: { ...dev("d2"), representativeId: "r2" } } as Record<string, Record<string, unknown>>;
  const matches = { d1: { ownerId: "d1", trashed: false }, d2: { ownerId: "d2", trashed: false }, d3: { ownerId: null, trashed: false } };

  it("first contact: nothing is judged or applied; the rep's version becomes the base", () => {
    const plan = planEdits(owner, matches, { d1: dev("d1", { name: "Rep's name", phone: "123" }) }, {}, "r1");
    expect(plan.rejected).toEqual([]);
    expect(plan.nextBase.d1!.name).toBe("Rep's name");
  });

  it("a rep who changes the name / email / KIT / country of his device is refused, field by field, with the reason", () => {
    const base: RepSyncBase = { d1: editFieldsOf(owner.d1) };
    const plan = planEdits(owner, matches, { d1: dev("d1", { name: "Hacked", kitNumber: "KIT-9999", serviceCountry: "XX" }) }, base, "r1");
    expect(plan.rejected).toEqual([{ ownerId: "d1", name: "Demo d1", fields: ["الاسم", "KIT", "البلد"] }]);
    expect(plan).not.toHaveProperty("patches");
  });

  it("a change the operator made himself (the rep's copy caught up with it) is not a rejection; an unchanged device neither", () => {
    const mine = { d1: { ...owner.d1!, kitNumber: "KIT-MINE" } };
    const base: RepSyncBase = { d1: editFieldsOf(owner.d1) };
    expect(planEdits(mine, matches, { d1: dev("d1", { kitNumber: "KIT-MINE" }) }, base, "r1").rejected).toEqual([]);
    expect(planEdits(owner, matches, { d1: dev("d1") }, base, "r1").rejected).toEqual([]);
  });

  it("another rep's device and an unknown device are not looked at; the customer, rep and money fields are no device edit", () => {
    const base: RepSyncBase = { d1: editFieldsOf(owner.d1) };
    expect(planEdits(owner, matches, { d2: dev("d2", { name: "Hijack" }), d3: dev("d3") }, {}, "r1").rejected).toEqual([]);
    const out = planEdits(owner, matches, { d1: dev("d1", { clientId: "c9", representativeId: "r9", renewalPlan: { price: 1 }, rechargeDate: "2030/01/01" }) }, base, "r1");
    expect(out.rejected).toEqual([]);
  });
});

describe("👤 the customer (name + phone only) goes with its device", () => {
  const payload = (over: Partial<RepChangesPayload> = {}): RepChangesPayload => ({
    id: "m1", repId: "r1", sentAt: "2026-12-20T10:00:00Z", changes: {}, sessions: { d1: IN("a") }, devices: { d1: dev("d1") }, deviceIds: ["d1"], ...over,
  });
  const stores = {
    [ACCOUNTS_KEY]: [dev("d1", { clientId: "c1" }), dev("d2"), dev("d3", { clientId: "c1", deletedAt: "2026-12-01T00:00:00Z" })],
    [CLIENTS_KEY]: { c1: { id: "c1", name: "Demo Customer", phone: "000111", creditLimit: 99, defaultCurrency: "USD", categories: ["x"], repSegments: [{ repId: "r1", from: "2026-01-01", carry: false }] } },
    [LEDGER_KEY]: { d1: [{ id: "e1", kind: "debit", amount: 5000 }] },
  };

  it("the offered customer is its id, name and phone - never a limit, currency, category, owner or balance", () => {
    const out = offeredClients(stores);
    expect(out).toEqual({ d1: { id: "c1", name: "Demo Customer", phone: "000111" } });
    expect(JSON.stringify(out)).not.toMatch(/99|USD|5000|repSegments|categories/);
  });

  it("a customer edit (name or phone) resends the device; the sealed message has `changes` EMPTY and the customer beside it", async () => {
    const devices = offeredDevices(stores);
    const clients = offeredClients(stores);
    const sent = markSent({}, planSend(devices, {}, {}, clients));
    expect(planSend(devices, {}, sent, clients)).toEqual([]);
    expect(planSend(devices, {}, sent, { d1: { ...clients.d1!, phone: "999" } }).map((p) => p.id)).toEqual(["d1"]);
    const msgs = await buildMessages("r1", planSend(devices, {}, {}, clients), ["d1"], CODE, new Date("2026-12-20T10:00:00Z"));
    const file = await readRepChangesFile(msgs[0]!.data, CODE);
    expect(file.changes).toEqual({});
    expect(file.syncClients).toEqual({ c1: { id: "c1", name: "Demo Customer", phone: "000111" } });
    expect(JSON.stringify(file)).not.toMatch(/creditLimit|defaultCurrency|5000/);
  });

  const accepted = (extra: Partial<RepChangesPayload> = {}) =>
    acceptPayload(payload({ devices: { d1: dev("d1") }, syncClients: { c1: { id: "c1", name: "Demo Customer", phone: "000111", creditLimit: 5, balance: 100, repSegments: [] } as never }, syncDeviceClients: { d1: "c1" }, ...extra }), "r1");

  it("acceptance reads only name and phone; a link to a customer that is not in the file or a device that is not there is dropped", () => {
    const a = accepted();
    expect(a.ok && a.clients).toEqual({ c1: { id: "c1", name: "Demo Customer", phone: "000111" } });
    const b = accepted({ syncDeviceClients: { d1: "c1", dX: "c1", d1b: "cX" } });
    expect(b.ok && b.deviceClients).toEqual({ d1: "c1" });
    const c = acceptPayload(payload({ devices: { d1: dev("d1") }, syncClients: { "bad id!": { id: "bad id!", name: "x" } } }), "r1");
    expect(c.ok && c.clients).toEqual({});
  });

  it("a new device with its new customer: the customer is created (the rep's) and linked to that device", () => {
    const a = accepted();
    if (!a.ok) throw new Error("not accepted");
    const plan = planIncoming({ ...a, sessions: { d1: IN("a") } }, [], new Set(), {}, "r1", {});
    expect(plan.customers.creates).toEqual([{ id: "c1", name: "Demo Customer", phone: "000111" }]);
    expect(plan.customers.links).toEqual([{ deviceId: "d1", clientId: "c1" }]);
    expect(JSON.stringify(plan.customers)).not.toMatch(/creditLimit|balance/);
  });

  it("a new device with its customer but no session is installed bare WITH its customer (his Dec 20 2026 ask)", () => {
    const a = accepted();
    if (!a.ok) throw new Error("not accepted");
    const plan = planIncoming({ ...a, sessions: {} }, [], new Set(), {}, "r1", {});
    expect(plan.plan.install.map((d) => d.bare)).toEqual([true]);
    expect(plan.customers.creates).toHaveLength(1);
    expect(plan.customers.links).toEqual([{ deviceId: "d1", clientId: "c1" }]);
  });

  it("an existing customer of this rep changes in name / phone only where the operator did not change it since; his value stays with a notice", () => {
    const a = accepted({ syncClients: { c1: { id: "c1", name: "Rep Edit", phone: "555" } } });
    if (!a.ok) throw new Error("not accepted");
    const owner = [acct("d1", { representativeId: "r1", clientId: "c1" })];
    const ownerClients = { c1: { id: "c1", name: "Demo Customer", phone: "000111", repSegments: [{ repId: "r1" }] } };
    const base: RepSyncBase = { "client:c1": { name: "Demo Customer", phone: "000111" } };
    const ok = planIncoming({ ...a, sessions: { d1: IN("a") } }, owner, new Set(["d1"]), base, "r1", ownerClients);
    expect(ok.customers.patches).toEqual([{ id: "c1", name: "Demo Customer", patch: { name: "Rep Edit", phone: "555" } }]);
    const mineChanged = { c1: { ...ownerClients.c1, phone: "MINE" } };
    const kept = planIncoming({ ...a, sessions: { d1: IN("a") } }, owner, new Set(["d1"]), base, "r1", mineChanged);
    expect(kept.customers.patches).toEqual([{ id: "c1", name: "Demo Customer", patch: { name: "Rep Edit" } }]);
    expect(kept.customers.conflicts).toEqual([{ name: "Demo Customer", field: "الرقم" }]);
  });

  it("a customer that is the operator's own or another rep's is refused; a device that already has a customer keeps it", () => {
    const a = accepted();
    if (!a.ok) throw new Error("not accepted");
    const owner = [acct("d1", { representativeId: "r1", clientId: "cMine" })];
    const own = planIncoming({ ...a, sessions: { d1: IN("a") } }, owner, new Set(), {}, "r1", { c1: { id: "c1", name: "His own", repSegments: [] } });
    expect(own.customers.patches).toEqual([]);
    expect(own.customers.rejected[0]!.reason).toContain("ليس لهذا المندوب");
    const other = planIncoming({ ...a, sessions: { d1: IN("a") } }, owner, new Set(), {}, "r1", { c1: { id: "c1", name: "Other", repSegments: [{ repId: "r2" }] } });
    expect(other.customers.rejected).toHaveLength(1);
    const linked = planIncoming({ ...a, sessions: { d1: IN("a") } }, owner, new Set(), {}, "r1", { c1: { id: "c1", name: "Demo Customer", repSegments: [{ repId: "r1" }] } });
    expect(linked.customers.links).toEqual([]);
  });

  it("money in the file is still refused WHOLE even next to a customer", () => {
    expect(accepted({ changes: { [LEDGER_KEY]: { set: { x: [{ id: "e" }] }, removed: [] } } as never }).ok).toBe(false);
    expect(accepted({ changes: { [CLIENTS_KEY]: { set: { c1: { id: "c1", name: "x", creditLimit: 5 } }, removed: [] } } }).ok).toBe(false);
  });
});

describe("📥 one message on the operator's phone", () => {
  const accepted = (devices: Record<string, Record<string, unknown>>, sessions: Record<string, Record<string, string>> = {}) => ({ ok: true as const, devices, sessions, deviceIds: Object.keys(devices), clients: {}, deviceClients: {} });

  it("new + session → installed; signed-out one of his takes the rep's session; his signed-in one keeps its own", () => {
    const owner = [acct("d2", { representativeId: "r1" }), acct("d3", { representativeId: "r1" })];
    const plan = planIncoming(accepted({ d1: dev("d1"), d2: dev("d2"), d3: dev("d3") }, { d1: IN("a"), d2: IN("b"), d3: IN("c") }), owner, new Set(["d3"]), {}, "r1");
    expect(plan.plan.install.map((d) => d.id)).toEqual(["d1"]);
    expect(plan.plan.lend.map((d) => d.ownerId)).toEqual(["d2"]);
    expect(plan.plan.keep.map((d) => d.id)).toEqual(["d3"]);
  });

  it("🚫➡️✅ a new device with no session is KEPT (marked «بلا جلسة»), never dropped; a trashed one never returns and says why", () => {
    const owner = [acct("d4", { representativeId: "r1", deletedAt: "2026-12-01T00:00:00Z" })];
    const plan = planIncoming(accepted({ d1: dev("d1"), d4: dev("d4") }, { d4: IN("x") }), owner, new Set(), {}, "r1");
    expect(plan.plan.install).toEqual([{ id: "d1", name: "Demo d1", bare: true }]);
    const out = outcomeOf(plan.plan, plan.edits, plan.customers, plan.foreign, []);
    expect(out.installed).toEqual(["Demo d1"]);
    expect(out.notices.join("|")).toContain("بلا جلسة");
    expect(out.rejected.map((r) => r.name)).toEqual(["Demo d4"]);
    expect(out.rejected[0]!.reason).toContain("محذوفاتك");
    expect(out.refused).toBe(1);
  });

  it("🔢 the count is always complete: arrived = installed + session + unchanged + refused, one line per device with the name and the why", () => {
    const owner = [
      acct("keepIn", { representativeId: "r1" }),
      acct("lendOut", { representativeId: "r1" }),
      acct("trash", { representativeId: "r1", deletedAt: "2026-12-01T00:00:00Z" }),
      acct("other", { representativeId: "r2" }),
      acct("sameMail", { representativeId: "r1", expectedEmail: "same-mail@example.com" }),
    ];
    const devices = {
      newBare: dev("newBare"),
      newIn: dev("newIn"),
      keepIn: dev("keepIn"),
      lendOut: dev("lendOut"),
      trash: dev("trash"),
      other: dev("other"),
      mailMatch: dev("mailMatch", { expectedEmail: "same-mail@example.com", kitNumber: "" }), // (with another KIT it would be a second dish)
    };
    const sessions = { newIn: IN("a"), lendOut: IN("b"), keepIn: IN("c"), mailMatch: IN("d") };
    const plan = planIncoming(accepted(devices, sessions), owner, new Set(["keepIn", "sameMail"]), {}, "r1");
    const out = outcomeOf(plan.plan, plan.edits, plan.customers, plan.foreign, []);
    out.lines = deviceLines(devices, plan.matches, owner, plan.plan, plan.foreign);
    expect(out.lines).toHaveLength(Object.keys(devices).length);
    expect(out.installed.length + out.lent.length + out.kept.length + out.refused).toBe(Object.keys(devices).length);
    expect(out.installed).toEqual(["Demo newBare", "Demo newIn"]);
    expect(out.lines.find((l) => l.includes("mailMatch"))).toContain("نفس الإيميل");
    expect(out.lines.find((l) => l.includes("mailMatch"))).toContain("بلا تغيير");
    expect(out.lines.find((l) => l.includes("newBare"))).toContain("بلا جلسة");
    const entry = logEntryOf("m1", "r1", "2026-12-20T09:00:00Z", "2026-12-20T09:01:00Z", Object.keys(devices).length, out);
    expect(summarizeLog([entry], "r1")!.line).toContain("وصل 7 جهازًا = ثُبّت 2 + أخذ جلسة 1 + بلا تغيير 2 + رُفض 2");
  });

  it("a device the operator has for ANOTHER rep is refused whole (no install, edit or session)", () => {
    const owner = [acct("d5", { representativeId: "r2" })];
    const plan = planIncoming(accepted({ d5: dev("d5", { name: "Hijack" }) }, { d5: IN("x") }), owner, new Set(), {}, "r1");
    expect(plan.plan.install).toEqual([]);
    expect(plan.plan.lend).toEqual([]);
    expect(plan.edits.rejected).toEqual([]);
    expect(plan.customers.creates).toEqual([]);
    expect(outcomeOf(plan.plan, plan.edits, plan.customers, plan.foreign, []).rejected[0]!.reason).toContain("مندوب آخر");
  });

  it("a device he removed from his phone: only a notice - and only for a device the operator still has live", () => {
    const gone = goneDevices(["d1", "d2", "d9"], ["d1"], [{ id: "d2", name: "Demo d2" }]);
    expect(gone).toEqual([{ id: "d2", name: "Demo d2" }]);
    expect(goneDevices(undefined, ["d1"], [{ id: "d2", name: "x" }])).toEqual([]);
    expect(goneDevices(["d1"], [], [{ id: "d1", name: "x" }])).toEqual([]);
  });
});

describe("📋 the rep's card: «آخر مزامنة»", () => {
  const outcome = { installed: ["a", "b"], lent: ["c"], kept: [], edited: ["a"], rejected: [{ name: "e", reason: "بلا جلسة" }], notices: [], refused: 1, lines: [] };

  it("adds up what arrived, how many sessions went in and what was refused and why; the log is capped and keyed by message", () => {
    let log = appendLog([], logEntryOf("m1", "r1", "2026-12-20T09:00:00Z", "2026-12-20T09:01:00Z", 4, outcome));
    log = appendLog(log, logEntryOf("m2", "r1", "2026-12-20T09:02:00Z", "2026-12-20T09:03:00Z", 1, { ...outcome, rejected: [], refused: 0 }));
    log = appendLog(log, logEntryOf("m2", "r1", "2026-12-20T09:02:00Z", "2026-12-20T09:03:00Z", 1, { ...outcome, rejected: [], refused: 0 }));
    expect(log).toHaveLength(2);
    const s = summarizeLog(log, "r1")!;
    expect(s.line).toContain("وصل 5 جهازًا");
    expect(s.line).toContain("رُفض 1");
    expect(s.rejected).toEqual([{ name: "e", reason: "بلا جلسة" }]);
    expect(summarizeLog(log, "other")).toBeNull();
    expect(refusedEntry("m3", "r1", "2026-12-20T10:00:00Z", "يحمل بيانات غير الأجهزة").rejected[0]!.reason).toContain("غير الأجهزة");
  });
});
