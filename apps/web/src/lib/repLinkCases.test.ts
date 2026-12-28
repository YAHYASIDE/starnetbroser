import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import {
  addOnRep, chipsOf, CLIENTS, device, devicesOn, editDevices, endSignIn, joinOffice, linkRep, liveIds, officeData, openOffice, pairMessageFor, panelOf, paste, read, repPhone, repRecord, repRound, settle, sheetOf, signIn, teamRound,
  teamSync, write, type Device,
} from "../testkit/repTeam";
import type * as Team from "./repLinkTeam";
import type * as Run from "./repSyncRun";

// 🔎 The Dec 24 2026 independent review of the reps' link: each case here lost something, or said something untrue, before its fix. Whole phones,
// the real server code; fake data only.
afterEach(() => closeWorld());

const MIN = 60_000;
const HOUR = 60 * MIN;
const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);
const seats = (p: FakePhone) => [...p.browsers].filter(([, b]) => b.ticket).map(([id, b]) => `${id}=${b.ticket}`).sort();
const one = (p: FakePhone, id: string) => devicesOn(p).find((d) => d.id === id);
/** The reps' round alone, as when the app opens (the team's own round starts seconds later). */
const repsOnly = (w: World, p: FakePhone) => w.on(p, async (lib) => (await lib<typeof Team>("repLinkTeam")).runRepTeamRound({ background: !p.app }));
const repair = (w: World, p: FakePhone, repId: string) => w.on(p, async (lib) => (await lib<typeof Team>("repLinkTeam")).repairRep(repId));

async function office(w: World, reps = 2) {
  const letters = ["A", "B", "C"].slice(0, reps);
  const devices = [...letters.flatMap((r) => ids(r.toLowerCase(), 8).map((id) => device(id, r))), device("x1", undefined)];
  return openOffice(w, officeData(devices, letters.map((r) => repRecord(r, `مندوب ${r}`))));
}

/** The operator's two phones and two linked reps, all settled. */
async function team(w: World) {
  const { main, code } = await office(w);
  const linkA = await linkRep(w, main, "A");
  const linkB = await linkRep(w, main, "B");
  await teamSync(w, main);
  const second = await joinOffice(w, code, "المسؤول 2");
  const repA = await repPhone(w, "مندوب أ", "A", linkA);
  const repB = await repPhone(w, "مندوب ب", "B", linkB);
  await settle(w, [main, second], [repA, repB]);
  return { main, second, repA, repB };
}

/** What would come later comes: the half-hour look, then the next day. */
async function longAfter(w: World, office: FakePhone[], reps: FakePhone[]) {
  for (const pause of [31 * MIN, 25 * HOUR]) {
    w.wait(pause);
    await settle(w, office, reps, 3);
  }
}

describe("🔑 no sign-in is passed over for good", () => {
  it("the day it ships: the reps are linked from the main phone, the operator's other phones are opened later - each gets every sign-in", async () => {
    const w = await openWorld();
    const { main, code } = await office(w, 3);
    const second = await joinOffice(w, code, "المسؤول 2");
    const third = await joinOffice(w, code, "المسؤول 3");
    for (const p of [second, third]) await teamRound(w, p);
    const phones: FakePhone[] = [];
    for (const repId of ["A", "B", "C"]) {
      const phone = w.phone(`هاتف ${repId}`);
      expect(await paste(w, phone, await pairMessageFor(w, main, repId))).toMatchObject({ ok: true });
      phones.push(phone);
      await teamRound(w, main);
      await repRound(w, phone);
      for (const d of devicesOn(phone).slice(0, 5)) signIn(w, phone, d.id, `t-${d.id}`);
      await repRound(w, phone, { back: true });
      w.wait(MIN);
    }
    await settle(w, [main], phones, 2);
    expect(seats(main)).toHaveLength(15);
    // the second phone opens an hour later: the reps' round runs before the team brought it the links
    w.wait(HOUR);
    await repsOnly(w, second);
    w.wait(3_000);
    await settle(w, [main, second], phones, 3);
    // … and the third one's team round runs first
    await settle(w, [main, second, third], phones, 3);
    expect([seats(second), seats(third)]).toEqual([seats(main), seats(main)]);
    for (const repId of ["A", "B", "C"]) expect((await sheetOf(w, second, repId)).verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (8)");
  });

  it("his link is made anew while the operator's second phone is closed: it gets the new phone's sign-ins too", async () => {
    const w = await openWorld();
    const { main, second, repB } = await team(w);
    await w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).revokeRepSync("A"));
    await teamSync(w, main);
    const fresh = w.phone("مندوب أ - هاتف جديد");
    expect((await paste(w, fresh, await pairMessageFor(w, main, "A"))).ok).toBe(true);
    await teamRound(w, main);
    await repRound(w, fresh);
    for (const d of devicesOn(fresh)) signIn(w, fresh, d.id, `n-${d.id}`);
    await repRound(w, fresh, { back: true });
    await settle(w, [main], [fresh, repB], 2);
    expect(seats(main)).toHaveLength(8);
    w.wait(10 * MIN);
    await repsOnly(w, second);
    w.wait(3_000);
    await settle(w, [main, second], [fresh, repB], 3);
    expect(seats(second)).toEqual(seats(main));
    expect((await repair(w, second, "A")).ok).toBe(true);
    expect((await sheetOf(w, second, "A")).verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (8)");
  });

  it("👥 his phone is lost: the new one has his devices, their sign-ins, and his customers on them again - and sends nothing of it back", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    addOnRep(repA, "new1", {}, { id: "rc1", name: "زبون المندوب", phone: "90000001" });
    signIn(w, repA, "new1", "t-new1");
    await settle(w, [main, second], [repA, repB], 4);
    const fresh = w.phone("مندوب أ - هاتف جديد");
    expect((await paste(w, fresh, await pairMessageFor(w, main, "A"))).ok).toBe(true);
    await settle(w, [main, second], [fresh, repB], 3);
    expect(liveIds(fresh)).toEqual(liveIds(repA));
    const back = read<Record<string, { name: string; phone?: string }>>(fresh, CLIENTS, {});
    expect(Object.values(back).map((c) => [c.name, c.phone])).toContainEqual(["زبون المندوب", "90000001"]);
    const on = devicesOn(fresh).find((d) => d.id === "new1")!.clientId as string;
    expect(back[on]!.name).toBe("زبون المندوب");
    // nothing of the operator's own customers came with them, and the operator's list did not grow
    expect(fresh.data.get(CLIENTS)).not.toContain("SECRET-");
    const before = main.data.get(CLIENTS);
    for (let i = 0; i < 14; i++) {
      w.wait(3 * MIN);
      await settle(w, [main, second], [fresh], 1);
    }
    expect(fresh.browsers.get("new1")?.ticket).toBe("t-new1");
    expect(main.data.get(CLIENTS)).toBe(before);
    // he takes the customer off that device: it does not come back by itself
    editDevices(fresh, (list) => list.map((d) => (d.id === "new1" ? { ...d, clientId: undefined } : d)));
    await settle(w, [main, second], [fresh], 3);
    expect(devicesOn(fresh).find((d) => d.id === "new1")!.clientId).toBeUndefined();
  });

  it("the operator's phones hold a dead sign-in; the rep's works, and he did not open the device lately: his takes its place", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    signIn(w, main, "a003", "old-dead", false);
    endSignIn(w, "old-dead");
    signIn(w, repA, "a003", "rep-good", false);
    await settle(w, [main, second], [repA, repB], 4);
    await longAfter(w, [main, second], [repA, repB]);
    expect([main, second].map((p) => p.browsers.get("a003")?.ticket)).toEqual(["rep-good", "rep-good"]);
  });

  it("a device he added twice (the operator had it): his sign-in moves to the operator's record and arrives at once, though the browsers did not answer", async () => {
    const w = await openWorld();
    const { main, repA, repB } = await team(w);
    const old = device("x1", undefined);
    addOnRep(repA, "dup1", { name: "جهاز موجود عند المسؤول", kitNumber: old.kitNumber, expectedEmail: old.expectedEmail });
    editDevices(main, (list) => list.map((d) => (d.id === "x1" ? { ...d, representativeId: "A" } : d)));
    await settle(w, [main], [repB], 2);
    signIn(w, repA, "dup1", "t-dup");
    repA.browsersFail = true;
    await repRound(w, repA, { back: true });
    repA.browsersFail = false;
    await settle(w, [main], [repA, repB], 3);
    expect(liveIds(repA).filter((id) => !id.startsWith("a"))).toEqual(["x1"]);
    expect([seats(repA), seats(main)]).toEqual([["x1=t-dup"], ["x1=t-dup"]]);
  });

  it("a phone whose browsers do not answer for hours: his sign-ins wait there without asking the server again and again, and the newest one enters", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    second.browsersFail = true;
    for (const id of ids("a", 8)) signIn(w, repA, id, `first-${id}`, false);
    await longAfter(w, [main, second], [repA, repB]);
    expect([seats(main).filter((s) => s.startsWith("a")).length, seats(second)]).toEqual([8, []]);
    const asked = () => second.calls.filter((c) => c.path === "/v1/r2/rec").length;
    const before = asked();
    const hours = async (n: number) => {
      for (let i = 0; i < n * 30; i++) {
        await repsOnly(w, second);
        w.wait(2 * MIN);
      }
    };
    await hours(3);
    expect(asked() - before).toBe(0);
    // he signs into one of them again meanwhile; the app is closed and opened: each is fetched once, not at every try
    signIn(w, repA, "a003", "second-a003");
    await settle(w, [main, second], [repA, repB], 2);
    w.restart(second);
    await hours(3);
    expect(asked() - before).toBeLessThanOrEqual(8);
    second.browsersFail = false;
    await hours(1);
    expect(seats(second)).toEqual(ids("a", 8).map((id) => (id === "a003" ? "a003=second-a003" : `${id}=first-${id}`)));
  });
});

describe("📥 what one phone of the operator undoes, the other one's reps get", () => {
  it("archived on the main phone and brought back on the second one - with the main phone closed", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    editDevices(main, (list) => list.map((d) => (d.id === "a003" ? { ...d, archivedAt: w.now().toISOString() } : d)));
    await settle(w, [main, second], [repA, repB], 3);
    expect(liveIds(repA)).not.toContain("a003");
    w.wait(MIN);
    editDevices(second, (list) => list.map(({ archivedAt: _back, ...d }) => (void _back, d as Device)));
    await settle(w, [second], [repA, repB], 3);
    expect(liveIds(repA)).toContain("a003");
    // the main phone opens again: it does not take it away
    await settle(w, [main, second], [repA, repB], 4);
    expect(liveIds(repA)).toContain("a003");
  });

  it("moved to another rep and back, a name changed and changed back: the last word stays on every phone", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    editDevices(main, (list) => list.map((d) => (d.id === "a003" ? { ...d, representativeId: "B" } : d.id === "a004" ? { ...d, name: "اسم خطأ" } : d)));
    await settle(w, [main, second], [repA, repB], 3);
    expect([Boolean(one(repA, "a003")), Boolean(one(repB, "a003")), one(repA, "a004")?.name]).toEqual([false, true, "اسم خطأ"]);
    w.wait(MIN);
    editDevices(second, (list) => list.map((d) => (d.id === "a003" ? { ...d, representativeId: "A" } : d.id === "a004" ? { ...d, name: "Demo a004" } : d)));
    await settle(w, [second], [repA, repB], 3);
    expect([Boolean(one(repA, "a003")), Boolean(one(repB, "a003")), one(repA, "a004")?.name]).toEqual([true, false, "Demo a004"]);
    await settle(w, [main, second], [repA, repB], 3);
    expect([Boolean(one(repA, "a003")), Boolean(one(repB, "a003")), one(repA, "a004")?.name]).toEqual([true, false, "Demo a004"]);
  });

  it("a rep's new device is given to another rep before his phone asked again: it leaves his phone with its sign-in", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    addOnRep(repA, "own1", { name: "جهاز أضافه" }, { id: "c-secret", name: "زبون المندوب أ", phone: "44556677" });
    signIn(w, repA, "own1", "t-own1");
    await repRound(w, repA);
    await settle(w, [main, second], [], 2);
    expect(one(main, "own1")?.representativeId).toBe("A");
    w.wait(MIN);
    editDevices(main, (list) => list.map((d) => (d.id === "own1" ? { ...d, representativeId: "B" } : d)));
    await settle(w, [main, second], [repA, repB], 4);
    expect([Boolean(one(repA, "own1")), repA.browsers.has("own1"), Boolean(one(repB, "own1"))]).toEqual([false, false, true]);
    // his customer is his own business
    expect(JSON.stringify([...repB.data.values()])).not.toContain("44556677");
    await longAfter(w, [main, second], [repA, repB]);
    expect([Boolean(one(repA, "own1")), Boolean(one(repB, "own1"))]).toEqual([false, true]);
    expect((await sheetOf(w, main, "A")).verdict.text).toContain("متطابق");
  });
});

describe("👯 which device is which", () => {
  it("two dishes on one Starlink e-mail are two devices; the same dish twice is one", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    addOnRep(repA, "dish2", { name: "طبق ثانٍ", kitNumber: "KITOTHER99", expectedEmail: "a002@demo.test" }, { id: "c-2", name: "زبون آخر" });
    addOnRep(repA, "dish3", { name: "طبق ثالث", kitNumber: "KITNEW1", expectedEmail: "same@demo.test" });
    addOnRep(repA, "dish4", { name: "طبق رابع", kitNumber: "KITNEW2", expectedEmail: "same@demo.test" });
    const kits = [one(main, "a002")!.kitNumber, "KITOTHER99", "KITNEW1", "KITNEW2"];
    await settle(w, [main, second], [repA, repB], 4);
    for (const p of [main, second, repA]) {
      expect(liveIds(p, p === repA ? undefined : "A")).toEqual([...ids("a", 8), "dish2", "dish3", "dish4"]);
      expect(["a002", "dish2", "dish3", "dish4"].map((id) => one(p, id)?.kitNumber)).toEqual(kits);
    }
  });

  it("a device in the operator's archive that he adds again: not installed twice, both are told, his stays on his phone", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    editDevices(main, (list) => list.map((d) => (d.id === "a003" ? { ...d, archivedAt: w.now().toISOString() } : d)));
    await settle(w, [main, second], [repA, repB], 3);
    const old = device("a003", undefined);
    addOnRep(repA, "again1", { name: "الزبون رجع", kitNumber: old.kitNumber, expectedEmail: old.expectedEmail }, { id: "c-back", name: "زبون رجع" });
    await settle(w, [main, second], [repA, repB], 10);
    expect(liveIds(main, "A")).not.toContain("again1");
    expect((await chipsOf(w, repA)).again1).toContain("في أرشيف المسؤول");
    const sheet = await sheetOf(w, main, "A");
    expect(sheet.lines.find((l) => l.text.includes("لم تُقبل"))?.names?.join()).toMatch(/أرشيف/);
    expect(liveIds(repA)).toContain("again1");
  });
});

describe("✏️ he corrects a device he just added", () => {
  const added = async (w: World) => {
    const t = await team(w);
    addOnRep(t.repA, "own1", { name: "جهاز جديد", kitNumber: "KITWRONG1", expectedEmail: "wrong@demo.test" });
    await repRound(w, t.repA);
    return t;
  };
  const correct = (p: FakePhone) => editDevices(p, (list) => list.map((d) => (d.id === "own1" ? { ...d, kitNumber: "KITRIGHT1", expectedEmail: "right@demo.test", name: "الاسم الصحيح" } : d)));
  const pick = (p: FakePhone) => [one(p, "own1")?.name, one(p, "own1")?.kitNumber, one(p, "own1")?.expectedEmail];

  it("… after the operator's phone took it, or with no internet for an hour: the correction is not lost without a word", async () => {
    for (const offline of [false, true]) {
      const w = await openWorld();
      const { main, second, repA, repB } = await added(w);
      repA.drop = () => offline;
      await settle(w, [main, second], [repB], 2);
      if (offline) w.wait(HOUR);
      correct(repA);
      repA.drop = () => false;
      await settle(w, [main, second], [repA, repB], 4);
      // both phones hold one and the same device - and the operator reads what the rep wrote
      expect(pick(repA)).toEqual(pick(main));
      expect(main.told.concat(second.told).join("\n")).toContain("KITRIGHT1");
    }
  });
});

describe("📣 what the screens say is so", () => {
  it("three days with every phone of the operator closed: his panel says that it waits, not that it arrived", async () => {
    const w = await openWorld();
    const { repA } = await team(w);
    addOnRep(repA, "own1", { name: "جهاز جديد" }, { id: "c-1", name: "علي" });
    await repRound(w, repA);
    w.wait(3 * 24 * HOUR);
    await repRound(w, repA);
    expect((await panelOf(w, repA)).verdict).toMatchObject({ level: "wait" });
    expect((await panelOf(w, repA)).verdict.text).toContain("يصل المسؤول حين يفتح تطبيقه");
    expect((await chipsOf(w, repA)).own1).toContain("ينتظر هاتف المسؤول");
  });

  it("his customer goes on a device with none; one the operator already has a customer on is told, not changed", async () => {
    const w = await openWorld();
    const { main, second, repA, repB } = await team(w);
    write(main, CLIENTS, { ...read<Record<string, unknown>>(main, CLIENTS, {}), "op-cust": { id: "op-cust", name: "زبون المسؤول", createdAt: "2026-10-01T10:00:00.000Z", updatedAt: "2026-10-01T10:00:00.000Z" } });
    editDevices(main, (list) => list.map(({ clientId, ...d }) => ({ ...d, ...(d.id === "a001" ? { clientId: "op-cust" } : d.id === "a002" || !clientId ? {} : { clientId }) }) as Device));
    await settle(w, [main, second], [repA, repB], 2);
    const customer = (id: string, name: string) => ({ id, name, createdAt: "2026-12-24T08:00:00.000Z", updatedAt: "2026-12-24T08:00:00.000Z" });
    write(repA, CLIENTS, { "r-1": customer("r-1", "زبون المندوب ١"), "r-2": customer("r-2", "زبون المندوب ٢") });
    editDevices(repA, (list) => list.map((d) => (d.id === "a001" ? { ...d, clientId: "r-1" } : d.id === "a002" ? { ...d, clientId: "r-2" } : d)));
    await settle(w, [main, second], [repA, repB], 4);
    expect(["a001", "a002"].map((id) => one(main, id)?.clientId)).toEqual(["op-cust", "r-2"]);
    expect(main.told.concat(second.told).join("\n")).toContain("زبون المندوب ١");
  });
});
