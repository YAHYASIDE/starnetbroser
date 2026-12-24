import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import {
  compareList, correctedFields, devicesHere, devName, editedFields, fieldsMark, identityOf, listMembers, lostHere, mayTakeBack, payloadOf, planPut, readUpDevice, reviewHeld, sesName, sessionStep, sessionsToPut, sessionTarget, sessionVersion, splitLeft, tellsFix, upOutcome, wantedDevices, wantedList, wantedRenewals, WHY, withFixes,
  type SentMap, type UpDevice,
} from "./repLinkUp";
import { acceptPayload, planIncoming } from "./repSync";
import { ACCOUNTS_KEY, CLIENTS_KEY, type StoreValues } from "./repWorkspace";

const given = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `جهاز ${id}`, kitNumber: `KIT-${id}`, representativeId: "A", ...over });
const base = (...list: Record<string, unknown>[]): StoreValues => ({ [ACCOUNTS_KEY]: list });
const phone = (accounts: Record<string, unknown>[], clients: Record<string, unknown> = {}): StoreValues => ({ [ACCOUNTS_KEY]: accounts, [CLIENTS_KEY]: clients });
const signed = (ticket: string) => ({ "https://www.starlink.com": `Starlink.Com.Sso=${ticket}; other=1` });

describe("📤 what the rep's phone has to say", () => {
  it("an untouched device of the operator is not sent back; his own goes whole, without money or a link to his customer's record", () => {
    const own = given("mine", { clientId: "c1", renewalPlan: { usd: 90 }, travelRegistrationPrice: 5, wifiPassword: "DemoWifi-1" });
    const got = wantedDevices(phone([given("a1"), own], { c1: { id: "c1", name: "زبون", phone: "22200000", notes: "لي وحدي" } }), base(given("a1")));
    expect(Object.keys(got)).toEqual([devName("mine")]);
    const value = got[devName("mine")]!.value as UpDevice;
    expect(value.device).toMatchObject({ id: "mine", kitNumber: "KIT-mine", wifiPassword: "DemoWifi-1" });
    for (const f of ["renewalPlan", "travelRegistrationPrice", "clientId"]) expect(value.device).not.toHaveProperty(f);
    expect(value.client).toEqual({ id: "c1", name: "زبون", phone: "22200000" });
  });

  it("his customer on a device of the operator: only what names the device goes with it", () => {
    const got = wantedDevices(phone([given("a1", { clientId: "c1" })], { c1: { id: "c1", name: "زبون" } }), base(given("a1")));
    const value = got[devName("a1")]!.value as UpDevice;
    expect(value.g).toBe(1);
    expect(value.edits).toBeUndefined();
    expect(Object.keys(value.device).sort()).toEqual(["id", "kitNumber", "name"]);
  });

  it("an edit of the operator's device is named, never sent as data; what the app fills itself is no edit", () => {
    expect(editedFields(given("a1", { name: "اسم آخر", serviceCountry: "MR", repClientName: "زبون" }), given("a1"))).toEqual(["name"]);
    expect(editedFields(given("a1", { extraEmails: [], phone: "" }), given("a1"))).toEqual([]);
    const got = wantedDevices(phone([given("a1", { name: "اسم آخر" })]), base(given("a1")));
    expect((got[devName("a1")]!.value as UpDevice).edits).toEqual(["name"]);
  });

  it("a Starlink read changes nothing of a device's version; a real change does", () => {
    const of = (over: Record<string, unknown>) => wantedDevices(phone([given("mine", over)]), base())[devName("mine")]!.v;
    expect(of({ balanceDue: 50, dishStatus: "online", lastSuccessfulScanAt: "2026-12-24T01:00:00.000Z" })).toBe(of({}));
    expect(of({ wifiPassword: "DemoWifi-2" })).not.toBe(of({}));
  });

  it("what is on his phone: deleted ones apart, an archived one of the operator's counted as such, one that vanished asked for again", () => {
    const stores = phone([given("a1"), given("a2", { archivedAt: "2026-12-01" }), given("a3", { deletedAt: "2026-12-01" }), given("mine"), given("old", { archivedAt: "2026-12-01" })]);
    const b = base(given("a1"), given("a2"), given("a3"), given("a4"));
    expect(devicesHere(stores, b)).toEqual([{ id: "a1", own: false }, { id: "a2", own: false, archived: true }, { id: "mine", own: true }]);
    expect(lostHere(stores, b)).toEqual(["a3", "a4"]);
  });

  it("only what the server did not confirm goes out, and what is no longer wanted goes away - of the kinds asked about", () => {
    const wanted = wantedDevices(phone([given("m1"), given("m2")]), base());
    const sent: SentMap = { [devName("m1")]: { h: "h1", v: wanted[devName("m1")]!.v }, [devName("gone")]: { h: "h2", v: "x" }, [sesName("m1")]: { h: "h3", v: "t" } };
    expect(planPut(wanted, sent, ["dev"])).toEqual({ put: [devName("m2")], gone: [devName("gone")] });
    expect(planPut(wantedRenewals({ a1: { id: "r1", at: "2026-12-24", state: "sent" }, a2: { id: "r2", at: "2026-12-24", state: "done" } }), {}, ["ren"])).toEqual({ put: ["ren:a1"], gone: [] });
  });

  it("the half-hourly comparison: what is missing or different goes again; a stranger goes away, but never a device nobody handled", () => {
    const keyOf = new Map([[devName("m1"), "k1"], [devName("m2"), "k2"], [sesName("m1"), "k3"]]);
    const sent: SentMap = { [devName("m1")]: { h: "h1", v: "1" }, [devName("m2")]: { h: "h2", v: "1" }, [sesName("m1")]: { h: "h3", v: "1" } };
    const got = reviewHeld(
      [
        { k: "k1", kind: "dev", h: "h1", d: false, done: true },
        { k: "k2", kind: "dev", h: "other", d: false, done: true },
        { k: "k8", kind: "dev", h: "z", d: false, done: false },
        { k: "k9", kind: "ses", h: "z", d: false, done: false },
        { k: "k7", kind: "dev", h: "z", d: false, done: true },
      ],
      sent,
      keyOf,
    );
    expect(got.forget.sort()).toEqual([devName("m2"), sesName("m1")]);
    expect(got.strangers).toEqual([{ k: "k9", kind: "ses" }, { k: "k7", kind: "dev" }]);
  });
});

describe("✏️ a device he corrected after it went out", () => {
  const wrong = given("mine", { kitNumber: "KIT-WRONG" });
  const right = given("mine", { kitNumber: "KIT-RIGHT" });

  it("what he changed since is named; the version that went out, or a field he left empty, is no correction", () => {
    expect(correctedFields(right, wrong, fieldsMark(wrong))).toEqual(["kitNumber"]);
    expect(correctedFields(wrong, given("mine", { kitNumber: "KIT-WRONG", name: "سمّاه المسؤول" }), fieldsMark(wrong))).toEqual([]);
    expect(correctedFields(given("mine", { kitNumber: "" }), wrong, fieldsMark(wrong))).toEqual([]);
  });

  it("goes with the device's record once, and is not repeated when the record itself says it all", () => {
    const fixes = { mine: { f: ["kitNumber"], d: { id: "mine", name: "جهاز mine", kitNumber: "KIT-RIGHT" } } };
    const alone = withFixes({}, fixes)[devName("mine")]!;
    expect(alone.value).toEqual({ device: fixes.mine.d, g: 1, edits: ["kitNumber"] });
    expect(tellsFix(alone.v)).toBe(true);
    // his own again (the operator does not have it): the whole device goes, with the right number
    const whole = wantedDevices(phone([right]), base());
    expect(withFixes(whole, fixes)).toEqual(whole);
    expect(withFixes(whole, undefined)).toBe(whole);
    expect(tellsFix(whole[devName("mine")]!.v)).toBe(false);
  });
});

describe("🧷 may his device's record be taken back from the server", () => {
  it("only for a known reason: the operator has it or answered, or he deleted / archived it - never because it is just not here", () => {
    const stores = phone([given("del", { deletedAt: "2026-12-01" }), given("arc", { archivedAt: "2026-12-01" }), given("live")]);
    const may = (id: string) => mayTakeBack(id, stores, base(given("a1")), { told: { s: "no" } });
    expect(["a1", "told", "del", "arc", "live", "vanished"].map(may)).toEqual([true, true, true, true, false, false]);
  });
});

describe("🔑 which sign-ins go, and when", () => {
  const now = new Date("2026-12-24T10:00:00.000Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  const sentWith = (t: string): SentMap => ({ [sesName("d1")]: { h: "h", v: sessionVersion(signed(t)) } });

  it("the first one, and one after a sign-out, go at once; a ticket renewed by a visit waits a day, by a visit he made ten minutes", () => {
    const pick = (sent: SentMap, at: Record<string, string>, before: Record<string, 0 | 1>, opened: string[] = []) => sessionsToPut({ d1: signed("new") }, sent, at, before, new Set(opened), now);
    expect(pick({}, {}, {})).toMatchObject([{ id: "d1", fresh: false }]);
    expect(pick(sentWith("new"), { d1: ago(9999) }, { d1: 1 })).toEqual([]);
    expect(pick(sentWith("old"), { d1: ago(60) }, { d1: 1 })).toEqual([]);
    expect(pick(sentWith("old"), { d1: ago(25 * 60) }, { d1: 1 })).toMatchObject([{ fresh: false }]);
    expect(pick(sentWith("old"), { d1: ago(5) }, { d1: 1 }, ["d1"])).toEqual([]);
    expect(pick(sentWith("old"), { d1: ago(15) }, { d1: 1 }, ["d1"])).toMatchObject([{ fresh: true }]);
    expect(pick(sentWith("old"), { d1: ago(1) }, { d1: 0 })).toMatchObject([{ fresh: true }]);
    // signed out: nothing to send
    expect(sessionsToPut({ d1: { "https://www.starlink.com": "other=1" } }, {}, {}, {}, new Set(), now)).toEqual([]);
  });

  it("at the operator's: never over a working one - Starlink is asked only when the rep just signed in", () => {
    const step = (mine: string | null, theirs: string, f?: 1) => sessionStep(mine === null ? undefined : signed(mine), { c: signed(theirs), i: {}, ...(f ? { f } : {}) });
    expect(step(null, "t1")).toBe("take");
    expect(step("t1", "t1", 1)).toBe("done");
    expect(step("t1", "t2")).toBe("done");
    expect(step("t1", "t2", 1)).toBe("ask");
    expect(sessionStep(undefined, { c: {}, i: {} })).toBe("done");
  });

  it("it goes to the device it belongs to: the same id, or the same KIT - of this rep only, never a deleted one", () => {
    const list = [given("x1"), given("x2", { representativeId: "B" }), given("x3", { deletedAt: "2026-12-01" }), given("x4", { kitNumber: "KIT-SAME" })] as unknown as StarlinkAccountSummary[];
    expect(sessionTarget("x1", {}, "A", list)).toBe("x1");
    expect(sessionTarget("x2", {}, "A", list)).toBeNull();
    expect(sessionTarget("x3", {}, "A", list)).toBeNull();
    expect(sessionTarget("his-id", identityOf(given("his-id", { kitNumber: "KIT-SAME" })), "A", list)).toBe("x4");
    expect(sessionTarget("his-id", identityOf(given("his-id", { kitNumber: "KIT-NONE" })), "A", list)).toBeNull();
    // in his archive, or two dishes on one e-mail: not there either
    const more = [given("x5", { kitNumber: "KIT-ARCH", archivedAt: "2026-12-01" }), given("x6", { kitNumber: "KIT-0006", expectedEmail: "two@demo.test" })] as unknown as StarlinkAccountSummary[];
    expect(sessionTarget("his-id", identityOf(given("his-id", { kitNumber: "KIT-ARCH" })), "A", more)).toBeNull();
    expect(sessionTarget("his-id", identityOf(given("his-id", { kitNumber: "KIT-0007", expectedEmail: "two@demo.test" })), "A", more)).toBeNull();
  });
});

describe("📋 the list of what his phone holds", () => {
  const list = wantedList([{ id: "b", own: false }, { id: "a", own: true }, { id: "c", own: false, archived: true }], { "dev:b": "0123456789abcdef" }, { b: 1, a: 0 });

  it("per device: the version he has, signed in or not, his own or not, archived", () => {
    expect(list.value).toEqual({ d: { a: ["", 0, 1], b: ["01234567", 1, 0], c: ["", 2, 0, 1] } });
  });

  it("the operator's news alone do not change its members; a device or a sign-in does", () => {
    const again = (v: string, b: 0 | 1) => listMembers(wantedList([{ id: "b", own: false }], { "dev:b": v }, { b }));
    expect(again("1111111111", 1)).toBe(again("2222222222", 1));
    expect(again("1111111111", 1)).not.toBe(again("1111111111", 0));
  });

  it("the two phones compared: each difference on its own list, and the counts", () => {
    expect(compareList(list.value as never, { b: "01234567ffff", c: "x", d: "y" })).toEqual({ missing: ["d"], extra: ["a"], old: ["c"], archived: ["c"], signedIn: 1, signedOut: ["a"], here: 3, there: 2 });
    expect(compareList(null, {})).toBeNull();
  });
});

describe("🚪 at the operator's", () => {
  it("a record that is not one is nothing; a record of another device's id is nothing", () => {
    expect(readUpDevice("dev:a1", { device: { id: "a2" } })).toBeNull();
    expect(readUpDevice("ses:a1", { device: { id: "a1" } })).toBeNull();
    expect(readUpDevice("dev:a1", "x")).toBeNull();
    expect(readUpDevice("dev:a1", { device: { name: "ج" }, g: 1, edits: ["name", 5] })).toEqual({ id: "a1", value: { device: { id: "a1", name: "ج" }, g: 1, edits: ["name"] } });
  });

  it("a record about a device the operator took back from him is answered, never installed anew", () => {
    const rows = [{ id: "a1", value: { device: { id: "a1" }, g: 1 as const } }, { id: "a2", value: { device: { id: "a2" }, g: 1 as const } }, { id: "new", value: { device: { id: "new" } } }];
    const got = splitLeft(rows, [given("a1"), given("a2", { representativeId: "B" })] as unknown as StarlinkAccountSummary[], "A");
    expect(got.rows.map((r) => r.id)).toEqual(["a1", "new"]);
    expect(got.left.a2).toMatchObject({ s: "no" });
  });

  it("one line per device: taken, there already, in the trash, in the archive, another rep's - and the rep is answered on each", () => {
    const owners = [given("same"), given("r-bin", { deletedAt: "2026-12-01" }), given("arc", { archivedAt: "2026-12-01" }), given("his", { representativeId: "B" })] as unknown as StarlinkAccountSummary[];
    const rows = ["new", "same", "bin", "arc", "his"].map((id) => ({ id: `r-${id}`, value: { device: given(`r-${id}`, { kitNumber: `KIT-${id}` }) } }));
    const accepted = acceptPayload(payloadOf(rows, "A", "m1", "2026-12-24T10:00:00.000Z"), "A");
    if (!accepted.ok) throw new Error(accepted.reason);
    const got = upOutcome(rows, planIncoming(accepted, owners, new Set(), {}, "A"), owners);
    expect(got.notes).toEqual({ "r-new": { s: "in" }, "r-same": { s: "ok", as: "same" }, "r-bin": { s: "no", why: WHY.trashed }, "r-arc": { s: "no", why: WHY.archived }, "r-his": { s: "no", why: WHY.foreign } });
    expect(got.outcome.lines).toHaveLength(5);
    expect([got.outcome.installed.length, got.outcome.kept.length, got.outcome.refused, got.outcome.no!.map((d) => d.id).sort()]).toEqual([1, 1, 3, ["r-arc", "r-bin", "r-his"]]);
  });
});
