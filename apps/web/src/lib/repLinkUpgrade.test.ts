import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import {
  ACCOUNTS, addOnRep, chipsOf, CLIENTS, device, devicesOn, editDevices, joinOffice, linkRep, liveIds, officeData, openOffice, panelOf, read, repRecord, repRound, settle, sheetOf, signIn, teamRound, teamSync, write,
} from "../testkit/repTeam";
import type * as Copy from "./repCopy";
import type * as Apply from "./repCopyApply";
import type * as CopySend from "./repCopySend";
import type * as Accounts from "./demoAccountStore";
import type * as Down from "./repDownlinkRun";
import type * as Phone from "./repLinkPhone";
import type * as Run from "./repSyncRun";
import type * as Store from "./repSyncStore";
import type * as Transfer from "./repDeviceTransfer";
import type * as Work from "./repWorkspace";

/** 📦➡️🔗 The phones as they are today (Dec 24 2026): a rep who opened a copy file from the bot, whose app spoke the first version of the link. */

afterEach(() => closeWorld());

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);
const SENT = "2026-12-20T09:00:00.000Z";

async function office(n = 8) {
  const w = await openWorld();
  const devices = [...ids("a", n).map((id) => device(id, "A")), ...ids("b", 3).map((id) => device(id, "B"))];
  const { main, code } = await openOffice(w, officeData(devices, [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
  const link = await linkRep(w, main, "A");
  await teamSync(w, main);
  return { w, main, code, link };
}

/** The copy file of the first version, made on the operator's phone and opened on the rep's: with the fields that file really carried. */
async function openCopyFile(w: World, main: FakePhone, rep: FakePhone, link: { code: string; token: string }, sentAt = SENT): Promise<void> {
  const phoneKey = await w.on(rep, async (lib) => {
    const t = await lib<typeof Transfer>("repDeviceTransfer");
    t.saveRepMode({ code: link.code, name: rep.name });
    return t.ensureRepPhoneKey();
  });
  const file = await w.on(main, async (lib) => {
    const c = await lib<typeof Copy>("repCopy");
    const work = await lib<typeof Work>("repWorkspace");
    const accounts = (await lib<typeof Accounts>("demoAccountStore")).loadDemoAccounts([]);
    const copy = c.buildRepCopy({ repId: "A", repName: "مندوب أ", commissionPercent: 10, accounts, ledger: {}, clients: {}, rates: { USD: 1, MRU: 40 }, now: new Date(sentAt) });
    return c.buildRepCopyFile({ ...copy, stores: work.repStoreSlice(work.readStores(), "A"), rejected: {}, sessions: {}, permissions: [], repSync: { url: w.url, token: link.token } }, link.code, phoneKey);
  });
  const got = await w.on(rep, async (lib) => (await lib<typeof Apply>("repCopyApply")).applyRepCopyText(file, link.code));
  if (!got.ok) throw new Error(got.message);
}

/** One round of the first version, on each side. */
const oldRepRound = (w: World, rep: FakePhone) => w.on(rep, async (lib) => (await lib<typeof Run>("repSyncRun")).runRepTick({}));
const oldPull = (w: World, main: FakePhone) => w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).runOwnerPull());

const customerOn = (rep: FakePhone, id: string, client: { id: string; name: string }) => {
  editDevices(rep, (list) => list.map((d) => (d.id === id ? { ...d, clientId: client.id } : d)));
  write(rep, CLIENTS, { ...read<Record<string, unknown>>(rep, CLIENTS, {}), [client.id]: { ...client, createdAt: SENT, updatedAt: SENT } });
};

/** A rep's phone after months with the first version: the bot's copy, his customers, a device that went to the operator over the old box, and
 * one he added that never left. */
async function oldPhone() {
  const o = await office();
  const { w, main, link } = o;
  const rep = w.phone("مندوب أ");
  await openCopyFile(w, main, rep, link);
  customerOn(rep, "a001", { id: "c-one", name: "زبون واحد" });
  customerOn(rep, "a002", { id: "c-two", name: "زبون اثنان" });
  addOnRep(rep, "mine1", { name: "أضفته من قبل" }, { id: "c-three", name: "زبون ثلاثة", phone: "22200003" });
  for (const id of ["a001", "mine1"]) signIn(w, rep, id, `t-${id}`, false);
  await oldRepRound(w, rep);
  await oldPull(w, main);
  expect(liveIds(main, "A")).toEqual([...ids("a", 8), "mine1"]);
  addOnRep(rep, "mine2", { name: "لم يصل بعد" });
  return { ...o, rep };
}

describe("📦➡️🔗 updating the app is enough", () => {
  it("both sides update: the same devices, his customers and sign-ins stay, and what the old copy leaked is gone", async () => {
    const { w, main, rep } = await oldPhone();
    // the old file put the operator's cost on his phone
    expect([...rep.data.values()].join()).toContain("SECRET-cost");
    const link = rep.data.get("starnet_rep_copy_v1");
    expect(link).toBeTruthy();

    await settle(w, [main], [rep], 4);
    const all = [...ids("a", 8), "mine1", "mine2"];
    expect(liveIds(rep)).toEqual(all);
    expect(liveIds(main, "A")).toEqual(all);
    expect(devicesOn(main)).toHaveLength(8 + 3 + 2);
    // his own customers, on his devices
    const his = Object.fromEntries(devicesOn(rep).map((d) => [d.id, d.clientId]));
    expect(his).toMatchObject({ a001: "c-one", a002: "c-two", mine1: "c-three" });
    expect(Object.keys(read<Record<string, unknown>>(rep, CLIENTS, {})).sort()).toEqual(["c-one", "c-three", "c-two"]);
    // his sign-ins, and the operator got them
    expect(rep.browsers.get("a001")!.ticket).toBe("t-a001");
    expect(main.browsers.get("mine1")?.ticket).toBe("t-mine1");
    // nothing private of the operator's stays in any key of his phone
    for (const [key, value] of rep.data) expect([key, value.includes("SECRET-")]).toEqual([key, false]);
    const s = await sheetOf(w, main, "A");
    expect(s.verdict).toEqual({ level: "ok", text: "متطابق: الأجهزة نفسها عندك وعلى هاتفه (10)" });
    expect((await panelOf(w, rep)).verdict.text).toContain("متطابق مع المسؤول: 10 أجهزة");
    expect(await chipsOf(w, rep)).toEqual({});
  });

  it("283 devices over an old copy: nothing is taken for a mass deletion or an edit of his", async () => {
    const { w, main, link } = await office(283);
    const rep = w.phone("مندوب أ");
    await openCopyFile(w, main, rep, link);
    // the operator worked since: a name, a date, two devices gone, five new
    editDevices(main, (list) => [
      ...list.map((d) => (d.id === "a010" ? { ...d, name: "اسم جديد" } : d.id === "a011" ? { ...d, rechargeDate: "2027-02-01" } : d.id === "a012" ? { ...d, representativeId: "B" } : d.id === "a013" ? { ...d, deletedAt: "2026-12-24T07:30:00.000Z" } : d)),
      ...ids("n", 5).map((id) => device(id, "A")),
    ]);
    await settle(w, [main], [rep], 4);
    const want = [...ids("a", 283).filter((id) => id !== "a012" && id !== "a013"), ...ids("n", 5)];
    expect(liveIds(rep)).toEqual(want);
    expect(liveIds(main, "A")).toEqual(want);
    expect(devicesOn(rep).find((d) => d.id === "a010")).toMatchObject({ name: "اسم جديد" });
    expect(main.told.filter((t) => t.includes("مرفوض"))).toEqual([]);
    expect((await sheetOf(w, main, "A")).verdict).toEqual({ level: "ok", text: "متطابق: الأجهزة نفسها عندك وعلى هاتفه (286)" });
    for (const [key, value] of rep.data) expect([key, value.includes("SECRET-")]).toEqual([key, false]);
  });

  it("the rep updates first: the old box goes on, and the new way takes over once the operator's phone is updated", async () => {
    const { w, main, rep } = await oldPhone();
    // his new app, the operator's old one
    expect(await repRound(w, rep)).toMatchObject({ v2: false });
    await oldRepRound(w, rep);
    await oldPull(w, main);
    expect(liveIds(main, "A")).toEqual([...ids("a", 8), "mine1", "mine2"]);
    expect((await panelOf(w, rep)).verdict.text).toContain("تعمل المزامنة القديمة حتى يحدّث المسؤول تطبيقه");
    await settle(w, [main], [rep], 4);
    expect(devicesOn(main)).toHaveLength(8 + 3 + 2);
    expect((await sheetOf(w, main, "A")).verdict).toMatchObject({ level: "ok" });
  });

  it("the operator updates first: a rep with the old app goes on through the old box, and his record waits for his update", async () => {
    const { w, main, rep } = await oldPhone();
    for (let i = 0; i < 3; i++) {
      await teamRound(w, main);
      await oldRepRound(w, rep);
      await oldPull(w, main);
      w.wait(60_000);
    }
    expect(liveIds(main, "A")).toEqual([...ids("a", 8), "mine1", "mine2"]);
    expect(await sheetOf(w, main, "A")).toMatchObject({ first: "update", v2: false });
    await settle(w, [main], [rep], 4);
    expect(devicesOn(main)).toHaveLength(8 + 3 + 2);
    expect((await sheetOf(w, main, "A")).verdict).toMatchObject({ level: "ok" });
  });

  it("one team phone still has the old app: the updated one serves the rep, and nothing is installed twice", async () => {
    const { w, main, code, rep } = await oldPhone();
    const second = await joinOffice(w, code, "المسؤول 2");
    await teamSync(w, second);
    for (let i = 0; i < 4; i++) {
      await teamRound(w, main);
      // the second phone runs the first version only
      await teamSync(w, second);
      await oldPull(w, second);
      await repRound(w, rep);
      w.wait(15_000);
    }
    await teamSync(w, main);
    await teamSync(w, second);
    for (const p of [main, second]) expect(devicesOn(p)).toHaveLength(8 + 3 + 2);
    expect(liveIds(rep)).toEqual([...ids("a", 8), "mine1", "mine2"]);
  });

  it("a copy file opened later (the reserve way) does not undo what the link brought", async () => {
    const { w, main, link, rep } = await oldPhone();
    await settle(w, [main], [rep], 4);
    editDevices(main, (list) => [...list, device("late", "A")]);
    // an older picture of his devices, dated after the last one he opened
    editDevices(main, (list) => list.map((d) => (d.id === "a005" ? { ...d, name: "قبل" } : d)));
    await openCopyFile(w, main, rep, link, w.now().toISOString());
    editDevices(main, (list) => list.map((d) => (d.id === "a005" ? { ...d, name: "بعد" } : d)));
    await settle(w, [main], [rep], 4);
    expect(devicesOn(rep).find((d) => d.id === "a005")).toMatchObject({ name: "بعد" });
    expect(liveIds(rep)).toEqual([...ids("a", 8), "late", "mine1", "mine2"]);
    for (const [key, value] of rep.data) expect([key, value.includes("SECRET-")]).toEqual([key, false]);
    expect((await sheetOf(w, main, "A")).verdict).toMatchObject({ level: "ok" });
  });

  it("what he typed in «📱 أجهزة للإرسال» goes by itself, once", async () => {
    const { w, main, rep } = await oldPhone();
    await w.on(rep, async (lib) =>
      (await lib<typeof Transfer>("repDeviceTransfer")).saveRepModeDevices([
        { id: "typed1", clientName: "زبون قديم", email: "typed1@demo.test", kit: "KITTYPED1", createdAt: SENT },
        { id: "typed2", clientName: "أُرسل ملفًا", createdAt: SENT, sentAt: SENT },
      ]),
    );
    await settle(w, [main], [rep], 5);
    expect(liveIds(main, "A")).toContain("typed1");
    expect(liveIds(main, "A")).not.toContain("typed2");
    expect(devicesOn(main).find((d) => d.id === "typed1")).toMatchObject({ kitNumber: "KITTYPED1", expectedEmail: "typed1@demo.test" });
    expect((await sheetOf(w, main, "A")).verdict).toMatchObject({ level: "ok" });
  });
});

describe("🤖🚫 a rep on the link gets nothing through the bot", () => {
  const send = (w: World, main: FakePhone, opts: { file?: boolean } = {}) =>
    w.on(main, async (lib) => {
      const rep = (await lib<typeof import("./repStore")>("repStore")).loadRepresentativeStore().A!;
      const accounts = (await lib<typeof Accounts>("demoAccountStore")).loadDemoAccounts([]);
      let asked = 0;
      window.addEventListener("starnet:rep-team-now", () => void (asked += 1));
      const got = await (await lib<typeof CopySend>("repCopySend")).sendRepCopy(rep, accounts, opts);
      return { got, asked };
    });

  it("«send his copy» is a round of the link, not a file - unless a file is what the operator asked for", async () => {
    const { w, main, rep } = await oldPhone();
    // not on the link yet: the old way, which needs his phone's key from the bot
    expect((await send(w, main)).got.ok).toBe(false);
    await settle(w, [main], [rep], 3);
    await sheetOf(w, main, "A");
    expect(await send(w, main)).toEqual({ got: { ok: true, devices: 10, via: "sync" }, asked: 1 });
    expect((await send(w, main, { file: true })).got.ok).toBe(false);
  });

  it("the first version's snapshots stop for him once his phone speaks the new one", async () => {
    const { w, main, rep } = await oldPhone();
    const push = () =>
      w.on(main, async (lib) => {
        const cfg = (await lib<typeof import("./cfSync")>("cfSync")).loadCfConfig((await lib<typeof import("./deviceLink")>("deviceLink")).browserLinkStorage())!;
        return (await lib<typeof Down>("repDownlinkRun")).pushInboxes(cfg, (await lib<typeof Store>("repSyncStore")).loadRepSyncTokens(), w.now(), true, true);
      });
    expect(await push()).toEqual(["A"]);
    await settle(w, [main], [rep], 3);
    await sheetOf(w, main, "A");
    expect(await push()).toEqual([]);
  });
});

describe("🚫 the rep is deleted", () => {
  it("his link is cancelled with him - and with no internet, at the first round that has it", async () => {
    const { w, main, rep } = await oldPhone();
    await settle(w, [main], [rep], 2);
    const run = <T>(work: (m: typeof Run) => Promise<T> | T) => w.on(main, async (lib) => work(await lib<typeof Run>("repSyncRun")));
    const { A: _gone, ...others } = read<Record<string, unknown>>(main, "starnet_representatives_v1", {});
    void _gone;
    write(main, "starnet_representatives_v1", others);
    main.drop = () => true;
    await run((m) => m.dropRepLink("A"));
    await run((m) => m.runRepDrops());
    expect((await repRound(w, rep)).error).toBeUndefined();
    main.drop = () => false;
    await run((m) => m.runRepDrops());
    expect(Object.keys(read<Record<string, string>>(main, "starnet.repSyncTokens", {}))).toEqual([]);
    expect(read<string[]>(main, "starnet.repLinkDrop", ["?"])).toEqual([]);
    expect((await repRound(w, rep)).error).toContain("أُلغي ربط هاتفك");
    // his phone keeps what it had: only the link ended
    expect(liveIds(rep)).toHaveLength(10);
  });

  it("a rep who came back meanwhile (a backup) keeps his link", async () => {
    const { w, main } = await oldPhone();
    write(main, "starnet.repLinkDrop", ["A"]);
    await w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).runRepDrops());
    expect(read<string[]>(main, "starnet.repLinkDrop", ["?"])).toEqual([]);
    expect(Object.keys(read<Record<string, string>>(main, "starnet.repSyncTokens", {}))).toEqual(["A"]);
  });
});

describe("📱 what his home page says", () => {
  it("nothing while all is well; the reason when only the operator can fix it", async () => {
    const { w, main, rep } = await oldPhone();
    const trouble = () => w.on(rep, async (lib) => (await lib<typeof Phone>("repLinkPhone")).phoneLinkTrouble());
    expect(await trouble()).toBeNull();
    await settle(w, [main], [rep], 2);
    expect(await trouble()).toBeNull();
    await w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).revokeRepSync("A"));
    await repRound(w, rep);
    expect(await trouble()).toContain("أُلغي ربط هاتفك");
    expect(rep.data.get(ACCOUNTS)).toBeTruthy();
  });
});
