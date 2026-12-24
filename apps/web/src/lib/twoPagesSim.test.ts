import { afterEach, describe, expect, it } from "vitest";
import { Disk, holdAnswers, openHiddenPage, openPage, sleep } from "../testkit/disk";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import {
  ACCOUNTS, addOnRep, device, devicesOn, editDevices, joinOffice, linkRep, liveIds, officeData, openOffice, repPhone, repRecord, repRound, settle, sheetOf, signIn, teamRound, teamSync,
} from "../testkit/repTeam";
import type * as Team from "./repLinkTeam";

// 🧪 Whole phones on the app's real storage layer (lib/bigStorage.ts), as on a real phone: the app in front and the hidden page of the background
// service open on the same disk, answers that hang on a slow line, and pages killed at any moment. The Dec 24 2026 review lost a device or a
// sign-in in each of these. Fake data only.
afterEach(() => closeWorld());

const MIN = 60_000;
const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);
const has = (p: FakePhone, id: string) => devicesOn(p).some((d) => d.id === id && !d.deletedAt);
const onDisk = (d: Disk, id: string) => (JSON.parse(d.db.get(ACCOUNTS)!) as { id: string }[]).some((x) => x.id === id);
const reps = (w: World, p: FakePhone, opts: Team.TeamRoundOptions = {}) => w.on(p, async (lib) => (await lib<typeof Team>("repLinkTeam")).runRepTeamRound({ background: !p.app, ...opts }));

/** Two phones of the operator and a rep with 8 devices; 220 more of nobody's: the devices' store is over 100,000 characters, like his. */
async function team(w: World) {
  const devices = [...ids("a", 8).map((id) => device(id, "A")), ...ids("x", 220).map((id) => device(id, undefined))];
  const { main, code } = await openOffice(w, officeData(devices, [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
  const linkA = await linkRep(w, main, "A");
  await teamSync(w, main);
  const second = await joinOffice(w, code, "المسؤول 2");
  const repA = await repPhone(w, "مندوب أ", "A", linkA);
  await settle(w, [main, second], [repA]);
  return { main, second, repA };
}

/** That phone's app opened on a disk, and its hidden page beside it. */
async function bothPages(w: World, front: FakePhone, round: (p: FakePhone) => Promise<unknown>) {
  const disk = new Disk();
  const fp = await openPage(w, front, disk);
  await round(front);
  await sleep(700);
  const { phone: bg, page: bp } = await openHiddenPage(w, front.name, disk);
  await round(bg);
  await sleep(500);
  return { disk, fp, bg, bp };
}

describe("👥 two pages of one phone work at the same time", { timeout: 25_000 }, () => {
  it("the hidden page takes a rep's device on a slow line; he archives one and adds one in the app meanwhile: all of it stays", async () => {
    const w = await openWorld();
    const { main: front, second, repA } = await team(w);
    const { disk, fp, bg, bp } = await bothPages(w, front, (p) => teamRound(w, p));
    addOnRep(repA, "r1", { name: "جهاز المندوب" });
    await repRound(w, repA);
    w.wait(15_000);
    const held = holdAnswers(bg, "/v1/r2/waiting", 2);
    let appInFront = false;
    await teamSync(w, bg);
    const bgRound = reps(w, bg, { stop: () => appInFront });
    await held.arrived;
    appInFront = true;
    w.wait(2_000);
    await fp.store.syncFromOthers();
    editDevices(front, (list) => [...list.map((d) => (d.id === "x001" ? { ...d, archivedAt: w.now().toISOString() } : d)), device("mine1", undefined, { name: "جهاز أضافه المسؤول الآن" })]);
    await sleep(700);
    w.wait(3_000);
    held.free();
    await bgRound;
    await bp.store.flush();
    expect(onDisk(disk, "mine1")).toBe(true);
    w.wait(8_000);
    await fp.store.syncFromOthers();
    expect([has(front, "mine1"), Boolean(devicesOn(front).find((d) => d.id === "x001")?.archivedAt)]).toEqual([true, true]);
    await settle(w, [front, second], [repA], 4);
    for (const p of [front, second]) expect([has(p, "mine1"), has(p, "r1"), Boolean(devicesOn(p).find((d) => d.id === "x001")?.archivedAt)]).toEqual([true, true, true]);
  });

  it("the hidden page's team round hangs, the app takes a rep's device and sends it: the late round wipes it nowhere", async () => {
    const w = await openWorld();
    const { main: front, second, repA } = await team(w);
    const { disk, fp, bg, bp } = await bothPages(w, front, (p) => teamRound(w, p));
    w.wait(15_000);
    editDevices(second, (list) => list.map((d) => (d.id === "x005" ? { ...d, phone: "222" } : d)));
    await teamSync(w, second);
    const heldBg = holdAnswers(bg, "/v1/pull", 1);
    const bgRound = teamSync(w, bg);
    await heldBg.arrived;
    addOnRep(repA, "r1", { name: "جهاز المندوب" }, { id: "c-1", name: "علي" });
    await repRound(w, repA);
    w.wait(2_000);
    await fp.store.syncFromOthers();
    await teamRound(w, front);
    expect(has(front, "r1")).toBe(true);
    await sleep(700);
    w.wait(1_000);
    // its send is on the way too, with a slow answer
    const heldFront = holdAnswers(front, "/v1/push", 1);
    const frontRound = teamSync(w, front);
    await heldFront.arrived;
    w.wait(1_000);
    heldBg.free();
    await bgRound;
    await bp.store.flush();
    expect(onDisk(disk, "r1")).toBe(true);
    w.wait(1_000);
    heldFront.free();
    await frontRound;
    await fp.store.flush();
    w.wait(8_000);
    await fp.store.syncFromOthers();
    expect(has(front, "r1")).toBe(true);
    await settle(w, [front, second], [repA], 4);
    for (const p of [front, second, repA]) expect([p.name, has(p, "r1"), devicesOn(p).find((d) => d.id === "x005")?.phone]).toEqual([p.name, true, p === repA ? undefined : "222"]);
  });

  it("the rep adds a device and signs in while his hidden page's read hangs: both stay on his phone and reach the operator", async () => {
    const w = await openWorld();
    const { main, second, repA: front } = await team(w);
    // his own store is over 100,000 characters too
    editDevices(main, (list) => list.map((d) => (d.representativeId === "A" ? { ...d, alertReason: "م".repeat(14_000) } : d)));
    await settle(w, [main, second], [front], 3);
    const { fp, bg, bp } = await bothPages(w, front, (p) => repRound(w, p));
    editDevices(main, (list) => list.map((d) => (d.id === "a001" ? { ...d, phone: "111" } : d)));
    await settle(w, [main], [], 2);
    const held = holdAnswers(bg, "/v1/r2/pull");
    let appInFront = false;
    const bgRound = repRound(w, bg, { stop: () => appInFront });
    await held.arrived;
    appInFront = true;
    w.wait(2_000);
    await fp.store.syncFromOthers();
    addOnRep(front, "own9", { name: "جهاز أضافه المندوب" }, { id: "c-9", name: "زبون" });
    signIn(w, front, "own9", "t-own9");
    await repRound(w, front, { back: true });
    await sleep(700);
    w.wait(2_000);
    held.free();
    await bgRound;
    await bp.store.flush();
    w.wait(8_000);
    await fp.store.syncFromOthers();
    expect(has(front, "own9")).toBe(true);
    await settle(w, [main, second], [front], 4);
    expect([has(front, "own9"), has(main, "own9"), has(second, "own9")]).toEqual([true, true, true]);
    expect([main, second].map((p) => p.browsers.get("own9")?.ticket)).toEqual(["t-own9", "t-own9"]);
    expect(devicesOn(front).find((d) => d.id === "a001")?.phone).toBe("111");
  });
});

describe("🔌 the page is killed between a save and the disk", { timeout: 25_000 }, () => {
  it("the operator's phone dies while a rep's device is being written: it is not told «taken» and lost - it comes back", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    const disk = new Disk();
    const page = await openPage(w, main, disk);
    await teamRound(w, main);
    await sleep(700);
    addOnRep(repA, "new1", { name: "جهاز جديد" }, { id: "c-1", name: "علي" });
    signIn(w, repA, "new1", "t-new1");
    await repRound(w, repA, { back: true });
    disk.writeMs = 80;
    page.killAfter = { key: ACCOUNTS, ms: 20 };
    await Promise.race([teamRound(w, main), sleep(600)]);
    expect([page.dead, onDisk(disk, "new1")]).toEqual([true, false]);
    disk.writeMs = 0;
    await openPage(w, main, disk);
    w.wait(6 * MIN);
    await settle(w, [main, second], [repA], 4);
    for (const p of [main, second]) expect([has(p, "new1"), p.browsers.get("new1")?.ticket]).toEqual([true, "t-new1"]);
    expect((await sheetOf(w, main, "A")).verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (9)");
  });

  it("a phone of the team dies while a round writes the devices it brought: it asks for them again - and never takes them for deleted", async () => {
    const w = await openWorld();
    const { main, second, repA } = await team(w);
    const disk = new Disk();
    const page = await openPage(w, second, disk);
    await teamRound(w, second);
    await sleep(700);
    w.wait(MIN);
    editDevices(main, (list) => [...list.map((d) => (d.id === "a002" ? { ...d, name: "الاسم الجديد" } : d)), device("new1", "A"), device("new2", "A")]);
    await settle(w, [main], [repA], 3);
    disk.writeMs = 80;
    page.killAfter = { key: ACCOUNTS, ms: 20 };
    await Promise.race([teamSync(w, second), sleep(600)]);
    expect([page.dead, onDisk(disk, "new1")]).toEqual([true, false]);
    disk.writeMs = 0;
    await openPage(w, second, disk);
    w.wait(15_000);
    // the main phone is closed: nobody helps it
    await settle(w, [second], [repA], 3);
    expect([has(second, "new1"), has(second, "new2"), devicesOn(second).find((d) => d.id === "a002")?.name]).toEqual([true, true, "الاسم الجديد"]);
    expect([has(repA, "new1"), devicesOn(repA).find((d) => d.id === "a002")?.name]).toEqual([true, "الاسم الجديد"]);
    await settle(w, [main, second], [repA], 3);
    for (const p of [main, second, repA]) expect([p.name, has(p, "new1"), has(p, "new2")]).toEqual([p.name, true, true]);
  });

  for (const key of ["starnet.repLink", ACCOUNTS, "starnet.repBase", "starnet_device_alerts_v1"])
    for (const ms of [0, 40])
      it(`the rep's phone dies ${ms} ms after «${key}» is saved while a device leaves him: the device and its sign-in are gone in the end, nothing else is`, async () => {
        const w = await openWorld();
        const { main, code } = await openOffice(w, officeData([...ids("a", 4).map((id) => device(id, "A")), device("b001", "B")], [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
        const link = await linkRep(w, main, "A");
        await teamSync(w, main);
        const second = await joinOffice(w, code, "المسؤول 2");
        const rep = await repPhone(w, "مندوب أ", "A", link);
        await settle(w, [main, second], [rep], 3);
        for (const id of ["a002", "a003"]) signIn(w, rep, id, `t-${id}`);
        await settle(w, [main, second], [rep], 2);
        const disk = new Disk();
        const page = await openPage(w, rep, disk);
        await repRound(w, rep);
        await sleep(400);
        editDevices(main, (list) => list.map((d) => (d.id === "a002" ? { ...d, representativeId: "B" } : d)));
        await settle(w, [main, second], [], 2);
        page.killAfter = { key, ms };
        await Promise.race([repRound(w, rep).catch(() => undefined), sleep(500)]);
        await openPage(w, rep, disk);
        w.wait(20_000);
        await settle(w, [main, second], [rep], 3);
        expect(liveIds(rep)).toEqual(["a001", "a003", "a004"]);
        expect([...rep.browsers].filter(([, b]) => b.ticket).map(([id]) => id)).toEqual(["a003"]);
        // (the same sign-in stays where the operator has the device)
        expect(main.browsers.get("a002")?.ticket).toBe("t-a002");
      });
});
