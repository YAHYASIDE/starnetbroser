import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import {
  ACCOUNTS, addOnRep, ALERTS, CLIENTS, CURRENCIES, device, devicesOn, editDevices, endSignIn, joinOffice, linkRep, liveIds, officeData, openAll, openOffice, read, repPhone, repRecord, repRound, REPS, settle, sheetOf, signIn,
  teamRound, teamSync, viewOf, write, type Device,
} from "../testkit/repTeam";
import type * as Down from "./repDownlinkRun";
import type * as Phone from "./repLinkState";
import type * as Run from "./repSyncRun";
import type * as Team from "./repLinkTeam";
import type { RepSyncLogEntry } from "./repSync";

afterEach(() => closeWorld());

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);
const logOf = (phone: FakePhone) => read<{ entries: RepSyncLogEntry[] }>(phone, "starnet_rep_sync_log_v1", { entries: [] }).entries;
const kinds = (phone: FakePhone, path: string) => phone.calls.filter((c) => c.path === path).length;

/** The operator's main phone, his second one, and one or two reps on the new link - all of them settled. */
async function team(w: World, opts: { a?: number; b?: number } = {}) {
  const devices = [...ids("a", opts.a ?? 8).map((id) => device(id, "A")), ...ids("b", opts.b ?? 3).map((id) => device(id, "B")), device("x1", undefined)];
  const { main, code } = await openOffice(w, officeData(devices, [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
  const linkA = await linkRep(w, main, "A");
  const linkB = await linkRep(w, main, "B");
  await teamSync(w, main);
  const second = await joinOffice(w, code, "المسؤول 2");
  const repA = await repPhone(w, "مندوب أ", "A", linkA);
  const repB = await repPhone(w, "مندوب ب", "B", linkB);
  await settle(w, [main, second], [repA, repB]);
  return { main, second, repA, repB, linkA, linkB };
}

describe("🔗 the whole link", () => {
  it("a rep's new phone gets exactly his devices, nothing private, and the operator sees equal counts", async () => {
    const w = await openWorld();
    const mine = ids("a", 283).map((id) => device(id, "A"));
    const others = ids("b", 40).map((id) => device(id, "B"));
    const { main } = await openOffice(w, officeData([...mine, ...others, device("x1", undefined)], [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
    const link = await linkRep(w, main, "A");
    const rep = await repPhone(w, "مندوب أ", "A", link);

    const given = await teamRound(w, main);
    expect(given.error).toBeUndefined();
    // 283 devices, the list, the settings, the rates, the fingerprints, his accounts snapshot
    expect(given.given).toBe(288);

    const got = await repRound(w, rep);
    expect(got).toMatchObject({ v2: true, changed: true });
    expect(got.error).toBeUndefined();
    expect(liveIds(rep)).toEqual(mine.map((d) => d.id));
    // nothing of the operator's own reached his phone, in any key
    for (const [key, value] of rep.data) expect([key, value.includes("SECRET-")]).toEqual([key, false]);
    expect(read<Record<string, { rateFromUsd: number; changes?: unknown }>>(rep, CURRENCIES, {}).MRU).toMatchObject({ rateFromUsd: 40 });
    expect(read<Record<string, { rateFromUsd: number; changes?: unknown }>>(rep, CURRENCIES, {}).MRU!.changes).toBeUndefined();
    expect(Object.keys(read<Record<string, unknown>>(rep, REPS, {}))).toEqual(["A"]);
    expect(Object.keys(read<Record<string, unknown>>(rep, ALERTS, {})).sort()).toEqual(["a001", "a002"]);
    // … nor lies anywhere he could read it
    expect(JSON.stringify(await openAll(w, main, "rep_down", "A"))).not.toContain("SECRET-");

    await teamRound(w, main);
    const view = await viewOf(w, main, "A");
    expect(view!.mine.length).toBe(283);
    expect(view!.gaps).toMatchObject({ here: 283, there: 283, missing: [], extra: [], old: [] });
  });

  it("nothing changed: the operator's phones ask the server for nothing more, the rep's phone asks one small question", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    await settle(w, [main, second], [repA], 4);
    for (const p of [main, second, repA]) p.calls = [];
    // ten minutes of rounds
    for (let i = 0; i < 40; i++) {
      w.wait(15_000);
      for (const p of [main, second]) await teamRound(w, p);
      await repRound(w, repA);
    }
    const others = (p: FakePhone) => p.calls.filter((c) => c.path !== "/v1/pull").map((c) => c.path);
    expect(others(main)).toEqual([]);
    expect(others(second)).toEqual([]);
    expect(repA.calls.filter((c) => c.path !== "/v1/r2/pull").map((c) => c.path)).toEqual([]);
    expect(kinds(repA, "/v1/r2/pull")).toBe(40);
  });

  it("a rep's new device and its customer: installed once, on every phone of the team, and both sides count the same", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    addOnRep(repA, "new1", { name: "جهاز جديد" }, { id: "c-ali", name: "علي", phone: "22200000" });
    const sent = await repRound(w, repA);
    expect(sent.error).toBeUndefined();
    expect(sent.sent).toBeGreaterThan(0);
    await teamRound(w, second);
    await settle(w, [main, second], [repA], 3);

    for (const p of [main, second]) {
      const d = devicesOn(p).filter((x) => x.kitNumber === "KITNEW1000");
      expect(d).toHaveLength(1);
      expect(d[0]).toMatchObject({ id: "new1", representativeId: "A", clientId: "c-ali" });
      const c = read<Record<string, Record<string, unknown>>>(p, CLIENTS, {})["c-ali"]!;
      expect(c).toMatchObject({ name: "علي", phone: "22200000", repSegments: [{ repId: "A" }] });
      expect(JSON.stringify(c)).not.toMatch(/creditLimit|PRIVATE/);
    }
    // what he sent holds his customer's name and phone, and no money of any kind
    const up = JSON.stringify(await openAll(w, main, "rep_up", "A"));
    expect(up).not.toMatch(/creditLimit|PRIVATE-note|amount|balanceDue":[1-9]/);
    // it is the operator's device now: his own list says so too
    expect(read<Phone.RepLinkState>(repA, "starnet.repLink", {} as Phone.RepLinkState).have["dev:new1"]).toBeTruthy();
    const view = await viewOf(w, main, "A");
    expect(view!.gaps).toMatchObject({ here: 9, there: 9, missing: [], extra: [], old: [] });
    // his customer is still on it, on his phone
    expect(devicesOn(repA).find((d) => d.id === "new1")).toMatchObject({ clientId: "c-ali" });
    // one line in the log, not one per phone
    for (const p of [main, second]) expect(logOf(p).filter((e) => e.installed > 0)).toHaveLength(1);
  });

  it("two phones of the team work at the same moment: each device is installed once", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    for (const id of ids("n", 60)) addOnRep(repA, id);
    await repRound(w, repA);
    await Promise.all([teamRound(w, main), teamRound(w, second)]);
    w.wait(15_000);
    await Promise.all([teamRound(w, main), teamRound(w, second)]);
    await settle(w, [main, second], [repA], 3);
    for (const p of [main, second]) {
      expect(liveIds(p, "A")).toEqual([...ids("a", 8), ...ids("n", 60)]);
      expect(devicesOn(p)).toHaveLength(8 + 3 + 1 + 60);
    }
    for (const p of [main, second]) expect(logOf(p).reduce((n, e) => n + e.installed, 0)).toBe(60);
    expect((await viewOf(w, second, "A"))!.gaps).toMatchObject({ here: 68, there: 68, missing: [], extra: [], old: [] });
  });

  it("the app closes in the middle of sending: what went stays, the next opening goes on with the rest", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    for (const id of ids("n", 180)) addOnRep(repA, id);
    // the network dies after the second group (and the app is closed then)
    let puts = 0;
    repA.drop = (c, when) => when === "request" && c.path === "/v1/r2/put" && ++puts > 2;
    const cut = await repRound(w, repA);
    expect(cut.error).toBeTruthy();
    expect(cut.sent).toBe(100);
    w.restart(repA);
    repA.drop = () => false;
    repA.calls = [];
    w.wait(60_000);
    await repRound(w, repA);
    const again = repA.calls.filter((c) => c.path === "/v1/r2/put").flatMap((c) => (c.body as { recs: { kind: string }[] }).recs);
    // the 80 that were left - not the 180 again
    expect(again.filter((r) => r.kind === "dev")).toHaveLength(80);
    await settle(w, [main, second], [repA], 3);
    expect(liveIds(second, "A")).toHaveLength(188);
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 188, there: 188, missing: [], extra: [], old: [] });
  });

  it("an answer lost on the way, on either side: nothing twice, nothing missing", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    for (const id of ids("n", 70)) addOnRep(repA, id);
    // every third answer is lost, on every phone, for a while
    for (const p of [main, second, repA]) {
      let n = 0;
      p.drop = (c, when) => when === "answer" && c.path.startsWith("/v1/r2/") && ++n % 3 === 0;
    }
    for (let i = 0; i < 12; i++) {
      await repRound(w, repA);
      await teamRound(w, i % 2 ? main : second);
      // the phone that did not work reads the team's news
      await teamSync(w, i % 2 ? second : main);
      w.wait(70_000);
    }
    for (const p of [main, second, repA]) p.drop = () => false;
    // a lease whose holder never came back ends by itself
    w.wait(10 * 60_000);
    await settle(w, [main, second], [repA], 4);
    for (const p of [main, second]) {
      expect(liveIds(p, "A")).toEqual([...ids("a", 8), ...ids("n", 70)]);
      expect(devicesOn(p)).toHaveLength(8 + 3 + 1 + 70);
    }
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 78, there: 78, missing: [], extra: [], old: [] });
  });

  it("the main phone is killed while it takes what a rep sent: another phone finishes", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    for (const id of ids("n", 120)) addOnRep(repA, id);
    await repRound(w, repA);
    // it answers one group, then dies (its lease is still held)
    let done = 0;
    main.drop = (c, when) => when === "request" && c.path.startsWith("/v1/r2/") && c.path !== "/v1/r2/lease" && c.path !== "/v1/r2/waiting" && ++done > 1;
    await teamRound(w, main);
    main.drop = () => true;
    w.wait(6 * 60_000);
    await settle(w, [second], [repA], 3);
    expect(liveIds(second, "A").filter((id) => id.startsWith("n"))).toHaveLength(120);
    // it comes back: nothing twice
    main.drop = () => false;
    w.restart(main);
    await settle(w, [main, second], [repA], 3);
    for (const p of [main, second]) expect(devicesOn(p)).toHaveLength(8 + 3 + 1 + 120);
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 128, there: 128, missing: [], extra: [], old: [] });
  });
});

describe("🔑 the sign-ins", () => {
  it("a rep signs in: every phone of the team gets it - never over one that works; a dead one is replaced", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    // the main phone has a working sign-in of a002, and one of a003 that Starlink ended
    signIn(w, main, "a002", "main-2", false);
    signIn(w, main, "a003", "old-3", false);
    endSignIn(w, "old-3");
    for (const id of ["a001", "a002", "a003"]) signIn(w, repA, id, `rep-${id}`);
    repA.browsers.get("a001")!.mail = "box=1";
    await repRound(w, repA);
    await settle(w, [main, second], [repA], 4);
    expect(second.browsers.get("a001")).toEqual({ ticket: "rep-a001", mail: "box=1" });
    expect(second.browsers.get("a002")!.ticket).toBe("rep-a002");
    expect(second.browsers.get("a003")!.ticket).toBe("rep-a003");
    expect(main.browsers.get("a001")!.ticket).toBe("rep-a001");
    expect(main.browsers.get("a002")!.ticket).toBe("main-2");
    // he had just signed in to a003 and ours was dead: replaced at once
    expect(main.browsers.get("a003")!.ticket).toBe("rep-a003");
    // a new sign-in of his while ours still works: ours stays; the day Starlink ends ours, his next one replaces it
    signIn(w, repA, "a003", "rep-a003-b");
    w.wait(11 * 60_000);
    await settle(w, [main, second], [repA], 3);
    expect(main.browsers.get("a003")!.ticket).toBe("rep-a003");
    endSignIn(w, "rep-a003");
    w.wait(4 * 86_400_000);
    signIn(w, repA, "a003", "rep-a003-c");
    await settle(w, [main, second], [repA], 4);
    expect(main.browsers.get("a003")!.ticket).toBe("rep-a003-c");
    expect(second.browsers.get("a003")!.ticket).toBe("rep-a003-c");
    // the working one is still ours
    expect(main.browsers.get("a002")!.ticket).toBe("main-2");
  });

  it("a device signed in here and signed out on the rep's phone: he gets the sign-in, once", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    signIn(w, main, "a004", "main-4", false);
    signIn(w, second, "b001", "second-b1", false);
    w.wait(31 * 60_000);
    await settle(w, [main, second], [repA], 4);
    expect(repA.browsers.get("a004")!.ticket).toBe("main-4");
    // never another rep's device
    expect(repA.browsers.has("b001")).toBe(false);
    // and it does not lie on the server any more once he has it
    expect((await openAll(w, main, "rep_down", "A")).filter((r) => r.kind === "ses" && !r.d)).toEqual([]);
  });

  it("the background page sends the devices and leaves the sign-ins to the app", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    addOnRep(repA, "bg1");
    signIn(w, repA, "bg1", "rep-bg1");
    repA.app = false;
    main.app = false;
    second.app = false;
    await repRound(w, repA);
    await settle(w, [main, second], [repA], 2);
    expect(liveIds(main, "A")).toContain("bg1");
    expect(main.browsers.size).toBe(0);
    repA.app = true;
    main.app = true;
    await settle(w, [main, second], [repA], 3);
    expect(main.browsers.get("bg1")!.ticket).toBe("rep-bg1");
    expect(second.browsers.size).toBe(0);
    second.app = true;
    await settle(w, [main, second], [repA], 2);
    expect(second.browsers.get("bg1")!.ticket).toBe("rep-bg1");
  });

  it("the browsers do not answer: asked again later, nothing lost", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    signIn(w, repA, "a005", "rep-5");
    await repRound(w, repA);
    main.browsersFail = true;
    await settle(w, [main, second], [repA], 2);
    expect(main.browsers.get("a005")).toBeUndefined();
    main.browsersFail = false;
    w.wait(2 * 60_000);
    await settle(w, [main, second], [repA], 2);
    expect(main.browsers.get("a005")!.ticket).toBe("rep-5");
  });
});

describe("📥 what the operator changes", () => {
  it("a device moved to another rep, one deleted, one archived: they leave his phone with their sign-in; the new rep gets his", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    for (const id of ["a001", "a002", "a003", "a004"]) signIn(w, repA, id, `t-${id}`, false);
    write(repA, ACCOUNTS, devicesOn(repA).map((d) => (d.id === "a001" ? { ...d, clientId: "c-his" } : d)));
    write(repA, CLIENTS, { "c-his": { id: "c-his", name: "زبونه", createdAt: "x", updatedAt: "x" } });
    await settle(w, [main, second], [repA, repB], 2);
    w.wait(60_000);
    editDevices(main, (list) => list.map((d) => (d.id === "a001" ? { ...d, representativeId: "B" } : d.id === "a002" ? { ...d, deletedAt: w.now().toISOString() } : d.id === "a003" ? { ...d, archivedAt: w.now().toISOString() } : d)));
    await settle(w, [main, second], [repA, repB], 3);
    expect(liveIds(repA)).toEqual(["a004", "a005", "a006", "a007", "a008"]);
    expect(devicesOn(repA).map((d) => d.id)).not.toContain("a001");
    expect([...repA.browsers.keys()]).toEqual(["a004"]);
    expect(liveIds(repB)).toEqual(["a001", "b001", "b002", "b003"]);
    // his customer did not travel with it, and the old rep's record of the device installed nothing
    expect(devicesOn(repB).find((d) => d.id === "a001")!.clientId).toBeUndefined();
    expect(devicesOn(main).find((d) => d.id === "a001")).toMatchObject({ representativeId: "B" });
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 5, there: 5, missing: [], extra: [], old: [] });
    expect((await viewOf(w, main, "B"))!.gaps).toMatchObject({ here: 4, there: 4, missing: [], extra: [], old: [] });
  });

  it("most of his devices would leave at once: nothing leaves until the operator says yes", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w, { a: 40 });
    w.wait(60_000);
    editDevices(main, (list) => list.map((d) => (d.representativeId === "A" && d.id > "a020" ? { ...d, representativeId: undefined } : d)) as Device[]);
    await settle(w, [main, second], [repA], 3);
    expect(liveIds(repA)).toHaveLength(40);
    const view = await viewOf(w, main, "A");
    expect(view!.leave).toMatchObject({ n: 20, had: 40 });
    expect(main.told.filter((t) => t.includes("🛑"))).toHaveLength(1);
    await w.on(main, async (lib) => (await lib<typeof Team>("repLinkTeam")).allowLeave("A"));
    await settle(w, [main, second], [repA], 3);
    expect(liveIds(repA)).toHaveLength(20);
    expect((await viewOf(w, main, "A"))!.leave).toBeNull();
  });

  it("a changed name, rate and alert reach him; what he records himself stays his", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    write(repA, "starnet_customer_ledger_v1", { a001: [{ id: "e1", amount: 5 }] });
    write(repA, ACCOUNTS, devicesOn(repA).map((d) => (d.id === "a001" ? { ...d, clientId: "c-his" } : d)));
    write(repA, CLIENTS, { "c-his": { id: "c-his", name: "زبونه", createdAt: "x", updatedAt: "x" } });
    w.wait(60_000);
    editDevices(main, (list) => list.map((d) => (d.id === "a001" ? { ...d, name: "اسم جديد" } : d)));
    write(main, CURRENCIES, { ...read<Record<string, object>>(main, CURRENCIES, {}), MRU: { ...read<Record<string, object>>(main, CURRENCIES, {}).MRU, rateFromUsd: 41, updatedAt: w.now().toISOString() } });
    write(main, ALERTS, { ...read<Record<string, unknown>>(main, ALERTS, {}), a005: [{ id: "al-5", text: "لا تجدد", by: "أنا", at: w.now().toISOString() }] });
    await settle(w, [main, second], [repA], 2);
    expect(devicesOn(repA).find((d) => d.id === "a001")).toMatchObject({ name: "اسم جديد", clientId: "c-his" });
    expect(read<Record<string, { rateFromUsd: number }>>(repA, CURRENCIES, {}).MRU!.rateFromUsd).toBe(41);
    expect(read<Record<string, unknown[]>>(repA, ALERTS, {}).a005).toHaveLength(1);
    expect(read<Record<string, unknown[]>>(repA, "starnet_customer_ledger_v1", {})).toEqual({ a001: [{ id: "e1", amount: 5 }] });
  });

  it("an edit of the operator's device on the rep's phone is refused, told once, and undone there", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    editDevices(repA, (list) => list.map((d) => (d.id === "a002" ? { ...d, name: "اسم من عنده", kitNumber: "KITX" } : d)));
    await settle(w, [main, second], [repA], 2);
    expect(devicesOn(main).find((d) => d.id === "a002")).toMatchObject({ name: "Demo a002", kitNumber: "KITA002000" });
    const refused = logOf(main).flatMap((e) => e.rejected).filter((r) => r.reason.includes("مرفوض"));
    expect(refused).toEqual([{ name: "Demo a002", reason: "تعديل بيانات الجهاز (الاسم: كتب «اسم من عنده»، KIT: كتب «KITX») مرفوض - بيانات الجهاز تعدّلها أنت فقط" }]);
    // the next change of the operator's brings his own values back
    w.wait(60_000);
    editDevices(main, (list) => list.map((d) => (d.id === "a002" ? { ...d, phone: "111" } : d)));
    await settle(w, [main, second], [repA], 2);
    expect(devicesOn(repA).find((d) => d.id === "a002")).toMatchObject({ name: "Demo a002", kitNumber: "KITA002000", phone: "111" });
  });

  it("he is in the middle of something: his screens are not written, and it comes when he is done", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    w.wait(60_000);
    editDevices(main, (list) => list.map((d) => (d.id === "a001" ? { ...d, name: "اسم جديد" } : d)));
    await teamRound(w, main);
    await teamRound(w, second);
    addOnRep(repA, "busy1");
    expect((await repRound(w, repA, { idle: () => false })).changed).toBe(false);
    expect(devicesOn(repA).find((d) => d.id === "a001")!.name).toBe("Demo a001");
    // what is his goes out meanwhile
    await settle(w, [main, second], [], 2);
    expect(liveIds(main, "A")).toContain("busy1");
    expect((await repRound(w, repA)).changed).toBe(true);
    expect(devicesOn(repA).find((d) => d.id === "a001")!.name).toBe("اسم جديد");
  });
});

describe("🔁 his renewal requests", () => {
  it("one request: told once on the team's phones, and the answer comes back to him", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    const asked = await w.on(repA, async (lib) => {
      const down = await lib<typeof Down>("repDownlinkRun");
      const link = (await lib<typeof Phone>("repLinkState")).phoneLink()!;
      return down.requestRenewal({ url: link.url, token: link.token }, link.code, "A", "a003");
    });
    expect(asked.ok).toBe(true);
    await repRound(w, repA);
    await settle(w, [main, second], [repA], 3);
    const list = (p: FakePhone) => read<{ requests: { id: string; deviceId: string; state: string }[] }>(p, "starnet_rep_renew_v1", { requests: [] }).requests;
    expect(list(main)).toHaveLength(1);
    expect(list(second)).toEqual(list(main));
    expect([...main.told, ...second.told].filter((t) => t.includes("يطلب تجديد"))).toHaveLength(1);
    await w.on(second, async (lib) => (await lib<typeof Down>("repDownlinkRun")).decideRenewalRequest(list(second)[0]!.id, "rejected", "الدين غير مدفوع", null, {}));
    await teamRound(w, second, { soon: true });
    await settle(w, [main, second], [repA], 2);
    const states = await w.on(repA, async (lib) => (await lib<typeof Down>("repDownlinkRun")).loadRenewStates());
    expect(states.a003).toMatchObject({ state: "rejected", reason: "الدين غير مدفوع" });
    // the record is taken away once it is decided
    expect((await openAll(w, main, "rep_up", "A")).filter((r) => r.kind === "ren" && !r.d)).toEqual([]);
  });
});

describe("🛟 when things go wrong", () => {
  it("a phone that lacks the team's news writes nothing for the reps", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    w.wait(60_000);
    // the second phone changes a rate; the main one changed a device and did not read the team yet
    write(second, CURRENCIES, { ...read<Record<string, object>>(second, CURRENCIES, {}), MRU: { ...read<Record<string, object>>(second, CURRENCIES, {}).MRU, rateFromUsd: 45, updatedAt: w.now().toISOString() } });
    await teamRound(w, second);
    await repRound(w, repA);
    expect(read<Record<string, { rateFromUsd: number }>>(repA, CURRENCIES, {}).MRU!.rateFromUsd).toBe(45);
    // the main phone's round without its team part: it still holds 40
    const round = await w.on(main, async (lib) => (await lib<typeof Team>("repLinkTeam")).runRepTeamRound({ only: "A" }));
    expect(round.given).toBe(0);
    await repRound(w, repA);
    expect(read<Record<string, { rateFromUsd: number }>>(repA, CURRENCIES, {}).MRU!.rateFromUsd).toBe(45);
    await settle(w, [main, second], [repA], 3);
    expect(read<Record<string, { rateFromUsd: number }>>(main, CURRENCIES, {}).MRU!.rateFromUsd).toBe(45);
    expect(read<Record<string, { rateFromUsd: number }>>(repA, CURRENCIES, {}).MRU!.rateFromUsd).toBe(45);
  });

  it("the rep's link is made anew: his old phone stops, the new one gets everything and nothing of his is lost", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    addOnRep(repA, "mine1", {}, { id: "c1", name: "علي" });
    await settle(w, [main, second], [repA], 2);
    await w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).revokeRepSync("A"));
    w.wait(60_000);
    const stopped = await repRound(w, repA);
    expect(stopped.error).toContain("أُلغي ربط هاتفك");
    // nothing was taken off the stopped phone, and it does not ask every few seconds
    expect(liveIds(repA)).toHaveLength(9);
    repA.calls = [];
    for (let i = 0; i < 10; i++) {
      w.wait(15_000);
      await repRound(w, repA);
    }
    expect(repA.calls).toHaveLength(0);
    const link = await linkRep(w, main, "A");
    const fresh = await repPhone(w, "مندوب أ", "A", link);
    await settle(w, [main, second], [fresh], 3);
    expect(liveIds(fresh)).toEqual([...ids("a", 8), "mine1"]);
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 9, there: 9, missing: [], extra: [], old: [] });
    expect((await viewOf(w, second, "A"))!.gaps).toMatchObject({ here: 9, there: 9, missing: [], extra: [], old: [] });
  });

  it("the server's database is made anew: every phone starts from the first record, and all is there again", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    addOnRep(repA, "mine1");
    await settle(w, [main, second], [repA], 3);
    for (const t of ["rep_up", "rep_down", "rep_state", "lease"]) w.raw.exec(`DELETE FROM ${t}`);
    w.raw.exec("DELETE FROM seqs WHERE name IN ('up', 'down')");
    await settle(w, [main, second], [repA], 4);
    w.wait(31 * 60_000);
    await settle(w, [main, second], [repA], 3);
    expect(liveIds(repA)).toEqual([...ids("a", 8), "mine1"]);
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 9, there: 9, missing: [], extra: [], old: [] });
    for (const p of [main, second]) expect(devicesOn(p)).toHaveLength(8 + 3 + 1 + 1);
  });

  it("two phones of the team hold a different rate for good: the rep's does not jump back and forth", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    // the second phone keeps its own value (as a rate pinned there would)
    const force = () => write(second, CURRENCIES, { ...read<Record<string, object>>(second, CURRENCIES, {}), MRU: { ...read<Record<string, object>>(second, CURRENCIES, {}).MRU, rateFromUsd: 50 } });
    const seen: number[] = [];
    let written = 0;
    for (let i = 0; i < 160; i++) {
      w.wait(15_000);
      const before = w.raw.prepare("SELECT n FROM seqs WHERE name = 'down'").all()[0]!.n as number;
      await teamSync(w, main);
      await w.on(main, async (lib) => (await lib<typeof Team>("repLinkTeam")).runRepTeamRound());
      force();
      await w.on(second, async (lib) => (await lib<typeof Team>("repLinkTeam")).runRepTeamRound());
      await repRound(w, repA);
      seen.push(read<Record<string, { rateFromUsd: number }>>(repA, CURRENCIES, {}).MRU!.rateFromUsd);
      written += (w.raw.prepare("SELECT n FROM seqs WHERE name = 'down'").all()[0]!.n as number) - before;
    }
    const jumps = seen.filter((v, i) => i > 0 && v !== seen[i - 1]).length;
    expect(jumps).toBeLessThanOrEqual(2);
    expect(written).toBeLessThan(30);
  });

  it("the rep's phone is full: nothing is counted as taken, and it comes once there is room", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    w.wait(60_000);
    editDevices(main, (list) => list.map((d) => (d.representativeId === "A" ? { ...d, name: `${d.name} ${"x".repeat(4_000)}` } : d)));
    await settle(w, [main, second], [], 2);
    repA.quota = [...repA.data].reduce((n, [k, v]) => n + k.length + v.length, 0) + 2_000;
    const full = await repRound(w, repA);
    expect(full.error).toContain("ممتلئة");
    // the same records are not downloaded again every few seconds: once in five minutes, or when he asks for it
    const asked = () => repA.calls.filter((c) => c.path.startsWith("/v1/r2/pull")).length;
    const before = asked();
    w.wait(15_000);
    expect((await repRound(w, repA)).error).toContain("ممتلئة");
    expect(asked()).toBe(before);
    repA.quota = Infinity;
    w.wait(5 * 60_000);
    await repRound(w, repA);
    expect(devicesOn(repA).every((d) => d.name.length > 4_000)).toBe(true);
  });

  it("the rep's phone is killed while it saves what came: between the devices and the note, or before the disk had them", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    const NOTE = "starnet.repLink";
    const change = async (name: string) => {
      w.wait(60_000);
      editDevices(main, (list) => [...list.map((d) => (d.id === "a002" ? { ...d, name } : d)), device(`new-${name}`, "A")]);
      await settle(w, [main, second], [], 2);
    };
    const nameOn = () => devicesOn(repA).find((d) => d.id === "a002")!.name;
    // the devices were saved, the note of how far it read was not
    const note = repA.data.get(NOTE)!;
    await change("one");
    await repRound(w, repA);
    repA.data.set(NOTE, note);
    w.restart(repA);
    await repRound(w, repA);
    expect(nameOn()).toBe("one");
    expect(liveIds(repA)).toHaveLength(9);
    // the other way: the note is there, the devices are the ones of before (the disk lost the last save)
    const before = new Map(repA.data);
    await change("two");
    await repRound(w, repA);
    const after = repA.data.get(NOTE)!;
    repA.data.clear();
    for (const [k, v] of before) repA.data.set(k, v);
    repA.data.set(NOTE, after);
    w.restart(repA);
    w.wait(31 * 60_000);
    await settle(w, [main, second], [repA], 3);
    expect(liveIds(repA)).toHaveLength(10);
    expect(nameOn()).toBe("two");
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 10, there: 10, missing: [], extra: [], old: [] });
  });

  it("a phone of the team with an older app than another one's leaves the reps to it, and says to update", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    // a later version of the app worked on another phone of the team a moment ago
    w.raw.exec(`UPDATE lease SET holder = 'later', v = 9, v_at = '${w.now().toISOString()}', until = '2000-01-01T00:00:00.000Z' WHERE name = 'reps'`);
    w.wait(10_000);
    addOnRep(repA, "mine1");
    await repRound(w, repA);
    for (const p of [main, second]) await teamRound(w, p);
    expect(devicesOn(main).some((d) => d.id === "mine1")).toBe(false);
    expect((await sheetOf(w, main, "A")).lines.map((n) => n.text).join()).toContain("حدّثه");
    // that phone is not used any more: after a while this one works again
    w.raw.exec("UPDATE lease SET v_at = '2026-01-01T00:00:00.000Z' WHERE name = 'reps'");
    w.wait(60 * 60_000);
    await settle(w, [main, second], [repA], 3);
    expect(devicesOn(main).some((d) => d.id === "mine1")).toBe(true);
    expect((await sheetOf(w, main, "A")).lines.map((n) => n.text).join()).not.toContain("حدّثه");
  });

  it("a device whose record is too big for the server: the others go, and it asks for no request until it changes", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    editDevices(main, (list) => list.map((d) => (d.id === "a001" ? { ...d, alertReason: "م".repeat(700_000) } : d.id === "a002" ? { ...d, name: "اسم جديد" } : d)));
    await settle(w, [main, second], [repA, repB], 3);
    expect(devicesOn(repA).find((d) => d.id === "a002")?.name).toBe("اسم جديد");
    const before = [main, second].map((p) => kinds(p, "/v1/r2/down") + kinds(p, "/v1/r2/lease"));
    for (let i = 0; i < 12; i++) {
      w.wait(15_000);
      for (const p of [main, second]) await teamRound(w, p);
    }
    expect([main, second].map((p) => kinds(p, "/v1/r2/down") + kinds(p, "/v1/r2/lease"))).toEqual(before);
    // made shorter again: it goes
    editDevices(main, (list) => list.map((d) => (d.id === "a001" ? { ...d, alertReason: "قصير", name: "عاد" } : d)));
    await settle(w, [main, second], [repA, repB], 3);
    expect(devicesOn(repA).find((d) => d.id === "a001")?.name).toBe("عاد");
  });

  it("«🔎 قارن وأصلح»: what is missing on the server is given again, at once", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    w.raw.exec("DELETE FROM rep_down WHERE rep_id = 'A' AND kind = 'dev'");
    const got = await w.on(main, async (lib) => (await lib<typeof Team>("repLinkTeam")).repairRep("A"));
    expect(got.ok).toBe(true);
    expect(w.raw.prepare("SELECT COUNT(*) AS n FROM rep_down WHERE rep_id = 'A' AND kind = 'dev' AND data <> ''").all()[0]!.n).toBe(8);
    await settle(w, [main, second], [repA], 2);
    expect(liveIds(repA)).toEqual(ids("a", 8));
    main.drop = () => true;
    expect(await w.on(main, async (lib) => (await lib<typeof Team>("repLinkTeam")).repairRep("A"))).toMatchObject({ ok: false });
  });

  it("the rep restored an old backup: his devices come back by themselves", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    write(repA, ACCOUNTS, devicesOn(repA).slice(0, 3));
    w.restart(repA);
    await settle(w, [main, second], [repA], 2);
    expect(liveIds(repA)).toEqual(ids("a", 8));
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 8, there: 8, missing: [] });
  });

  it("devices he put in his phone's archive are counted as such - not as missing", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    editDevices(repA, (list) => list.map((d) => (d.id === "a007" ? { ...d, archivedAt: w.now().toISOString() } : d)));
    await settle(w, [main, second], [repA], 2);
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 8, there: 7, missing: [], archived: ["a007"] });
  });
});

describe("👯 the same device on both sides", () => {
  it("the rep adds a device the operator has for him already: one stays, with his customer", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    addOnRep(repA, "dup1", { name: "نفس الجهاز", kitNumber: "KITA002000", expectedEmail: "other@demo.test" }, { id: "c-ali", name: "علي" });
    signIn(w, repA, "dup1", "t-dup");
    await settle(w, [main, second], [repA], 3);
    expect(devicesOn(main).filter((d) => d.kitNumber === "KITA002000")).toHaveLength(1);
    expect(logOf(main).flatMap((e) => e.lines ?? []).some((l) => l.includes("نفس الـKIT"))).toBe(true);
    // the next time the operator's device arrives, the two on his phone become one
    w.wait(31 * 60_000);
    editDevices(main, (list) => list.map((d) => (d.id === "a002" ? { ...d, phone: "111" } : d)));
    await settle(w, [main, second], [repA], 3);
    expect(devicesOn(repA).filter((d) => d.kitNumber === "KITA002000")).toMatchObject([{ id: "a002", clientId: "c-ali" }]);
    expect(repA.browsers.get("a002")?.ticket).toBe("t-dup");
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 8, there: 8, missing: [], extra: [] });
  });
});
