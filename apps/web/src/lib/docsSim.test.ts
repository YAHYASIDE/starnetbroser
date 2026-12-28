import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import { device, editDevices, endSignIn, joinOffice, linkRep, officeData, openOffice, read, repPhone, repRecord, settle, signIn, teamSync, write } from "../testkit/repTeam";
import type * as Browsers from "./localBrowser";
import type * as Calls from "./callLink";
import type * as Chat from "./chat";
import type * as ChatIncoming from "./chatIncoming";
import type * as DeviceLink from "./deviceLink";
import type * as Devices from "./demoAccountStore";
import type * as FlagSend from "./flagSend";
import type * as Flags from "./repFlags";
import type * as FlagTrip from "./repFlagLink";
import type * as Outbox from "./chatOutbox";
import type * as Places from "./sessionPlaces";
import type * as Round from "./docsRound";
import type * as Sessions from "./teamSessions";
import type * as State from "./docsState";
import type * as Transport from "./chatTransport";
import type * as Watch from "./alertWatchRun";
import type { CloudWatch } from "./alertWatch";

/** 🗂️ His Dec 24 2026 «نعم، الكل على Cloudflare»: the chat, the reps' warnings, the calls and the team's Starlink sessions, on whole phones and
 * the real server. */

afterEach(() => closeWorld());

const DAY = 24 * 60 * 60_000;
type Lib = <M>(path: string) => Promise<M>;

async function team(w: World, devices = [device("d1", undefined), device("d2", undefined), device("a1", "A")]) {
  const { main, code } = await openOffice(w, officeData(devices, [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
  const link = await linkRep(w, main, "A");
  await teamSync(w, main);
  const second = await joinOffice(w, code, "المسؤول 2");
  const rep = await repPhone(w, "مندوب أ", "A", link);
  await settle(w, [main, second], [rep]);
  return { main, second, rep, code };
}

const look = (w: World, p: FakePhone, o: Parameters<typeof Round.lookAtDocs>[0] = {}) => w.on(p, async (lib) => (await lib<typeof Round>("docsRound")).lookAtDocs(o));
const lookAll = async (w: World, phones: FakePhone[], times = 2) => {
  for (let i = 0; i < times; i++) for (const p of phones) expect((await look(w, p)).ok).toBe(true);
};

/** He writes in a conversation on that phone. */
const say = (w: World, p: FakePhone, conv: string, text: string, over: Partial<Parameters<typeof Chat.newChatMessage>[0]> = {}) =>
  w.on(p, async (lib) => {
    const { newChatMessage } = await lib<typeof Chat>("chat");
    const side = (await lib<typeof ChatIncoming>("chatIncoming")).chatSide();
    const target = (await lib<typeof Transport>("chatTransport")).chatTargets().find((t) => t.conv === conv)!;
    const m = newChatMessage({ conv, from: side.rep ? "rep" : "owner", by: p.name, ...(side.memberId ? { member: side.memberId } : {}), text, ...over })!;
    return { m, sent: await (await lib<typeof Outbox>("chatOutbox")).postChat(target, m) };
  });
const heard = (w: World, p: FakePhone, conv: string) => w.on(p, async (lib) => (await lib<typeof Chat>("chat")).visibleMessages((await lib<typeof Chat>("chat")).loadChat(), conv));
const texts = async (w: World, p: FakePhone, conv: string) => (await heard(w, p, conv)).map((m) => m.text);
/** He opens the conversation: everything up to now is read. */
const reads = (w: World, p: FakePhone, conv: string) =>
  w.on(p, async (lib) => {
    const { readerId } = await lib<typeof Chat>("chat");
    const { chatTargets, sendChatRead } = await lib<typeof Transport>("chatTransport");
    const side = (await lib<typeof ChatIncoming>("chatIncoming")).chatSide();
    await sendChatRead(chatTargets().find((t) => t.conv === conv)!, readerId(conv, side), Date.now(), side.was);
  });
const seenByOthers = (w: World, p: FakePhone, m: Chat.ChatMessage) =>
  w.on(p, async (lib) => {
    const { isReadByOthers, loadChatSeen } = await lib<typeof Chat>("chat");
    return isReadByOthers(m, loadChatSeen(), (await lib<typeof ChatIncoming>("chatIncoming")).chatSide());
  });
const routes = (w: World, p: FakePhone) =>
  w.on(p, async (lib) => Object.fromEntries((await lib<typeof Transport>("chatTransport")).chatTargets().map((t) => [t.conv, [t.cloud ? "cloud" : "", t.fb ? "fb" : ""].filter(Boolean).join("+")])));

const FB = { apiKey: "AIzaFAKE_key_for_tests_0000000000000", projectId: "demo-project", spaceId: "s".repeat(24), key: "b".repeat(64), enabled: false };
/** The phone is on the older Firebase too (as his phones are today: the data on Cloudflare, the sessions and the chat there). */
function onFirebase(p: FakePhone, memberId: string, members: { id: string; name: string }[]): void {
  write(p, "starnet.deviceLink", { ...FB, memberId, name: p.name });
  write(p, "starnet.deviceLinkTeam", { members: members.map((m) => ({ ...m, at: "" })) });
  p.data.set("starnet.teamFirebase", "1");
}

describe("💬 the chat", () => {
  it("the team: a message is on every phone once, told once, and its ✓✓ comes back", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    await lookAll(w, [main, second]);
    const { m, sent } = await say(w, main, "team", "الطبق لا يتصل");
    expect(sent).toBe(true);
    await lookAll(w, [second, main, second]);
    expect(await texts(w, second, "team")).toEqual(["الطبق لا يتصل"]);
    expect(second.told.filter((t) => t.includes("الطبق لا يتصل"))).toHaveLength(1);
    // he is not told of his own
    expect(main.told.filter((t) => t.includes("الطبق لا يتصل"))).toHaveLength(0);
    expect(await seenByOthers(w, main, m)).toBe(false);
    await reads(w, second, "team");
    await lookAll(w, [main]);
    expect(await seenByOthers(w, main, m)).toBe(true);
    // the server holds nothing readable
    expect(JSON.stringify(w.raw.prepare("SELECT * FROM docs").all())).not.toContain("الطبق");
  });

  it("with a rep: both ways, on every phone of the team; what a rep's phone writes is his, whatever it says", async () => {
    const w = await openWorld();
    const { main, second, rep } = await team(w);
    await lookAll(w, [main, second, rep]);
    await say(w, main, "rep:A", "هل وصل الجهاز؟");
    w.wait(1000);
    await say(w, rep, "rep:A", "نعم وصل");
    w.wait(1000);
    // a rep's phone that claims to be the operator
    await say(w, rep, "rep:A", "أنا المسؤول", { from: "owner" });
    await lookAll(w, [main, second, rep]);
    for (const p of [main, second, rep]) expect(await texts(w, p, "rep:A")).toEqual(["هل وصل الجهاز؟", "نعم وصل", "أنا المسؤول"]);
    expect((await heard(w, second, "rep:A")).map((m) => m.from)).toEqual(["owner", "rep", "rep"]);
    expect(rep.told.filter((t) => t.includes("هل وصل"))).toHaveLength(1);
    // the other rep's phones have no way into it: only the team and he hold the key, and the server opens the space to his link alone
    expect(await w.on(rep, async (lib) => (await lib<typeof Transport>("chatTransport")).chatTargets().map((t) => t.conv))).toEqual(["rep:A"]);
  });

  it("no internet: the message waits «⏳» and goes by itself; an answer that was lost on the way does not double it", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    await lookAll(w, [main, second]);
    main.drop = () => true;
    expect((await say(w, main, "team", "الأولى")).sent).toBe(false);
    main.drop = (c, when) => when === "answer" && c.path === "/v1/docs/write";
    w.wait(1000);
    expect((await say(w, main, "team", "الثانية")).sent).toBe(false);
    expect(read<string[]>(main, "starnet.chatUnsent", [])).toHaveLength(2);
    main.drop = () => false;
    await w.on(main, async (lib) => (await lib<typeof Outbox>("chatOutbox")).sendUnsent());
    expect(read<string[]>(main, "starnet.chatUnsent", [])).toEqual([]);
    await lookAll(w, [second]);
    expect(await texts(w, second, "team")).toEqual(["الأولى", "الثانية"]);
  });

  it("the phone is full: the message is not counted as taken, and comes (and is told) once there is room", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    await lookAll(w, [main, second]);
    await say(w, main, "team", "ر".repeat(1500));
    second.quota = [...second.data].reduce((n, [k, v]) => n + k.length + v.length, 0) + 200;
    expect(await look(w, second)).toMatchObject({ ok: false, error: "ذاكرة الهاتف ممتلئة" });
    expect(await texts(w, second, "team")).toEqual([]);
    second.quota = Infinity;
    await lookAll(w, [second]);
    expect(await texts(w, second, "team")).toHaveLength(1);
    expect(second.told.filter((t) => t.includes("ررر"))).toHaveLength(1);
  });

  it("the app installed again: his own messages of the last month are there too", async () => {
    const w = await openWorld();
    const { main, second, code } = await team(w);
    await lookAll(w, [main, second]);
    await say(w, main, "team", "من الرئيسي");
    w.wait(1000);
    await say(w, second, "team", "من الثاني");
    const third = await joinOffice(w, code, "المسؤول 3");
    await lookAll(w, [third]);
    expect(await texts(w, third, "team")).toEqual(["من الرئيسي", "من الثاني"]);
    // the same phone, its chat gone
    second.data.delete("starnet_chat_v1");
    second.data.delete("starnet.docsSeen");
    w.restart(second);
    await lookAll(w, [second]);
    expect(await texts(w, second, "team")).toEqual(["من الرئيسي", "من الثاني"]);
  });

  it("the rep's link is made anew: his old phone hears nothing more, the new one starts with the conversation of the new link", async () => {
    const w = await openWorld();
    const { main, second, rep } = await team(w);
    await lookAll(w, [main, second, rep]);
    await say(w, main, "rep:A", "قبل");
    const link = await linkRep(w, main, "A");
    await teamSync(w, main);
    await teamSync(w, second);
    const fresh = await repPhone(w, "مندوب أ", "A", link);
    await settle(w, [main, second], [fresh]);
    w.wait(1000);
    await say(w, second, "rep:A", "بعد");
    expect((await look(w, rep)).ok).toBe(false);
    expect(await texts(w, rep, "rep:A")).toEqual([]);
    await lookAll(w, [fresh, main]);
    expect(await texts(w, fresh, "rep:A")).toEqual(["بعد"]);
    expect(await texts(w, main, "rep:A")).toEqual(["قبل", "بعد"]);
  });

  it("nothing new: a look is one request, and brings nothing", async () => {
    const w = await openWorld();
    const { main, second, rep } = await team(w);
    await say(w, main, "team", "مرحبا");
    await lookAll(w, [main, second, rep], 3);
    for (const p of [main, second, rep]) {
      p.calls = [];
      expect(await look(w, p)).toMatchObject({ ok: true, came: 0 });
      expect(p.calls.map((c) => c.path)).toEqual([p === rep ? "/v1/r2/docs/read" : "/v1/docs/read"]);
    }
  });
});

describe("🚩 the reps' warnings", () => {
  const warn = (w: World, rep: FakePhone, note: string) =>
    w.on(rep, async (lib) => {
      const f = await lib<typeof Flags>("repFlags");
      f.saveOutbox(f.queueFlag(f.loadOutbox(), f.newRepFlag({ repId: "A", deviceId: "a1", deviceName: "Demo a1", note, level: "urgent" })!));
      return (await lib<typeof FlagSend>("flagSend")).sendWaitingFlags();
    });
  const open = (w: World, p: FakePhone) => w.on(p, async (lib) => (await lib<typeof Flags>("repFlags")).openOwnerFlags((await lib<typeof Flags>("repFlags")).loadOwnerFlags()).map((f) => f.note));

  it("reaches every phone of the team once, and the rep sees «✓ وصل»", async () => {
    const w = await openWorld();
    const { main, second, rep } = await team(w);
    await lookAll(w, [main, second, rep]);
    const got = await warn(w, rep, "الطبق لا يتصل منذ يومين");
    expect(got.sent).toHaveLength(1);
    expect(await w.on(rep, async (lib) => (await lib<typeof Flags>("repFlags")).unsentFlags((await lib<typeof Flags>("repFlags")).loadOutbox()))).toEqual([]);
    await lookAll(w, [main, second], 3);
    for (const p of [main, second]) {
      expect(await open(w, p)).toEqual(["الطبق لا يتصل منذ يومين"]);
      expect(p.told.filter((t) => t.includes("الطبق لا يتصل"))).toHaveLength(1);
    }
  });

  it("without internet it waits; with his link cancelled he is told that he has no way", async () => {
    const w = await openWorld();
    const { main, rep } = await team(w);
    rep.drop = () => true;
    expect((await warn(w, rep, "الأول")).sent).toEqual([]);
    rep.drop = () => false;
    expect((await warn(w, rep, "الثاني")).sent).toHaveLength(2);
    await lookAll(w, [main]);
    expect((await open(w, main)).sort()).toEqual(["الأول", "الثاني"].sort());
    write(rep, "starnet.repLink", { ...read<Record<string, unknown>>(rep, "starnet.repLink", {}), stopped: "2026-12-24T09:00:00.000Z" });
    expect(await warn(w, rep, "الثالث")).toMatchObject({ sent: [], noWay: true });
  });

  it("what is old leaves the server - every phone keeps what it read", async () => {
    const w = await openWorld();
    const { main, second, rep } = await team(w);
    await warn(w, rep, "قديم");
    await say(w, main, "team", "رسالة");
    await lookAll(w, [main, second]);
    const count = (name: string) => w.raw.prepare(`SELECT COUNT(*) AS n FROM docs WHERE col LIKE '%/${name}'`).all()[0]!.n;
    expect([count("flags"), count("chat")]).toEqual([1, 1]);
    w.wait(4 * DAY);
    await lookAll(w, [main]);
    expect([count("flags"), count("chat")]).toEqual([0, 1]);
    w.wait(27 * DAY);
    await lookAll(w, [main]);
    expect(count("chat")).toBe(0);
    expect(await open(w, second)).toEqual(["قديم"]);
    expect(await texts(w, second, "team")).toEqual(["رسالة"]);
  });
});

describe("🔥 while a phone was not updated yet", () => {
  /** main and second updated; «old» still runs the older app: the data on Cloudflare, the chat and the sessions on Firebase alone. */
  async function mixed(w: World) {
    const t = await team(w);
    const members = [{ id: "phone", name: "YAHYA 1" }, { id: "m2", name: "المسؤول 2" }, { id: "m3", name: "المسؤول 3" }];
    onFirebase(t.main, "phone", members);
    onFirebase(t.second, "m2", members);
    for (const p of [t.main, t.second, t.rep]) w.restart(p);
    return t;
  }

  it("what is written goes both ways until every phone came; then over Cloudflare alone, or after two weeks", async () => {
    const w = await openWorld();
    const { main, second, code } = await mixed(w);
    await lookAll(w, [main, second]);
    expect((await routes(w, main)).team).toBe("cloud+fb");
    const { m } = await say(w, main, "team", "للجميع");
    expect([...w.firebase.keys()]).toContain(`starnet/${FB.spaceId}/chat/${m.id}`);
    await lookAll(w, [second]);
    expect(await texts(w, second, "team")).toEqual(["للجميع"]);
    // the third phone installs the update
    const third = await joinOffice(w, code, "المسؤول 3");
    onFirebase(third, "m3", [{ id: "phone", name: "YAHYA 1" }, { id: "m2", name: "المسؤول 2" }, { id: "m3", name: "المسؤول 3" }]);
    w.restart(third);
    await lookAll(w, [third, main, second]);
    for (const p of [main, second, third]) expect((await routes(w, p)).team).toBe("cloud");
    expect(await texts(w, third, "team")).toEqual(["للجميع"]);
  });

  it("a phone that never comes stops holding the older way after two weeks", async () => {
    const w = await openWorld();
    const { main, second } = await mixed(w);
    await lookAll(w, [main, second]);
    w.wait(13 * DAY);
    expect((await routes(w, main)).team).toBe("cloud+fb");
    w.wait(2 * DAY);
    expect((await routes(w, main)).team).toBe("cloud");
  });

  it("a rep who was not linked yet stays reachable the older way; linked and updated, he moves by himself", async () => {
    const w = await openWorld();
    const { main, second, rep } = await team(w);
    const members = [{ id: "phone", name: "YAHYA 1" }, { id: "m2", name: "المسؤول 2" }];
    for (const [p, id] of [[main, "phone"], [second, "m2"]] as const) {
      onFirebase(p, id, members);
      write(p, "starnet.repFlagChannels", { A: { spaceId: "a".repeat(24), key: "c".repeat(64) }, B: { spaceId: "d".repeat(24), key: "e".repeat(64) } });
      w.restart(p);
    }
    await lookAll(w, [main, second]);
    // A's phone did not look yet: his messages must still reach the older app he may have
    expect(await routes(w, main)).toMatchObject({ "rep:A": "cloud+fb", "rep:B": "fb" });
    await lookAll(w, [rep, main, second]);
    expect(await routes(w, main)).toMatchObject({ "rep:A": "cloud", "rep:B": "fb", team: "cloud" });
  });

  it("a rep's warning goes where every phone of the operator looks", async () => {
    const w = await openWorld();
    const { main, rep } = await team(w);
    const channel = { apiKey: FB.apiKey, projectId: FB.projectId, spaceId: "a".repeat(24), key: "c".repeat(64) };
    write(rep, "starnet_rep_copy_v1", { ...read<Record<string, unknown>>(rep, "starnet_rep_copy_v1", {}), flagLink: channel });
    w.restart(rep);
    const send = () =>
      w.on(rep, async (lib) => {
        const f = await lib<typeof Flags>("repFlags");
        f.saveOutbox(f.queueFlag(f.loadOutbox(), f.newRepFlag({ repId: "A", deviceId: "a1", deviceName: "Demo a1", note: `ملاحظة ${f.loadOutbox().length}` })!));
        return (await lib<typeof FlagSend>("flagSend")).sendWaitingFlags();
      });
    const onFb = () => [...w.firebase.keys()].filter((k) => k.includes("/flags/")).length;
    // the operator's phones did not come to the new way yet: Firebase counts as «arrived», Cloudflare holds it for the day they come
    expect((await routes(w, rep))["rep:A"]).toBe("cloud+fb");
    expect((await send()).sent).toHaveLength(1);
    expect(onFb()).toBe(1);
    const old = await w.on(main, async (lib) => (await lib<typeof FlagTrip>("repFlagLink")).pullFlags(FB, { A: channel }));
    expect(old.flags.map((f) => f.note)).toEqual(["ملاحظة 0"]);
    // … and once they came, and had their two weeks, Cloudflare alone
    await lookAll(w, [main, rep]);
    w.wait(15 * DAY);
    expect((await routes(w, rep))["rep:A"]).toBe("cloud");
    expect((await send()).sent).toHaveLength(1);
    expect(onFb()).toBe(1);
    await lookAll(w, [main]);
    expect(await w.on(main, async (lib) => Object.values((await lib<typeof Flags>("repFlags")).loadOwnerFlags()).map((f) => f.note))).toEqual(expect.arrayContaining(["ملاحظة 1"]));
  });
});

describe("👥 who is on the new way", () => {
  it("each phone of the team says so once, with its name; a rep's phone and the operator's know of each other", async () => {
    const w = await openWorld();
    const { main, second, rep } = await team(w);
    await lookAll(w, [main, second, rep, main]);
    const who = await w.on(main, async (lib) => (await lib<typeof State>("docsState")).teamWho());
    expect(Object.values(who).map((x) => x.name)).toEqual(expect.arrayContaining(["المسؤول 2"]));
    expect(await w.on(second, async (lib) => (await lib<typeof State>("docsState")).repOnDocs("A"))).toBe(true);
    expect(await w.on(second, async (lib) => (await lib<typeof State>("docsState")).repOnDocs("B"))).toBe(false);
    expect(await w.on(rep, async (lib) => (await lib<typeof State>("docsState")).ownerOnDocs("A"))).toBe(true);
    for (const p of [main, second, rep]) p.calls = [];
    await lookAll(w, [main, second, rep], 3);
    for (const p of [main, second, rep]) expect(p.calls.filter((c) => c.path.endsWith("/write"))).toEqual([]);
  });
});

/** The sessions' round as DeviceLinkRunner runs it. `touched` = the short one. */
const sessions = (w: World, p: FakePhone, how: { force?: boolean; touched?: string[] } = {}) =>
  w.on(p, async (lib: Lib) => {
    if (how.force) await (await lib<typeof Round>("docsRound")).lookAtDocs({ allSessions: true });
    const { sessionPlaces } = await lib<typeof Places>("sessionPlaces");
    const { runSessionPlaces, sentOverFirebase } = await lib<typeof Sessions>("teamSessions");
    const b = await lib<typeof Browsers>("localBrowser");
    const s = (await lib<typeof DeviceLink>("deviceLink")).browserLinkStorage();
    const accountIds = (await lib<typeof Devices>("demoAccountStore")).loadLiveAccountIds([]);
    const { places, why } = await sessionPlaces(accountIds);
    if (places.length === 0) throw new Error(why);
    const recent = read<Record<string, string>>(p, "starnet.recentDevices", {});
    const offered = sentOverFirebase((k) => s.getSetting(k));
    return runSessionPlaces(
      {
        accountIds,
        exportSessions: (ids, onError) => b.exportAccountSessions(ids, false, { onError }),
        importSessions: (x) => b.importAccountSessions(x),
        checkSession: (id) => b.checkAccountSession(id),
        isFresh: (id) => Boolean(recent[id] || offered[id]),
        getSetting: (k) => s.getSetting(k),
        setSetting: (k, v) => s.setSetting(k, v),
      },
      places,
      how,
    );
  });
const ticket = (p: FakePhone, id: string) => p.browsers.get(id)?.ticket ?? "";
const offeredOn = (w: World) => w.raw.prepare("SELECT id FROM docs WHERE col = 't/sessions'").all().length;

describe("🔐 the team's Starlink sessions", () => {
  it("a sign-in on one phone is on the other after its next look; the server never sees a device's name or a cookie", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    await lookAll(w, [main, second]);
    signIn(w, main, "d1", "ticket-one");
    expect(await sessions(w, main, { touched: ["d1"] })).toMatchObject({ ok: true, sent: 1 });
    await lookAll(w, [second], 1);
    expect(await sessions(w, second, { touched: [] })).toMatchObject({ ok: true, taken: 1 });
    expect(ticket(second, "d1")).toBe("ticket-one");
    const held = JSON.stringify(w.raw.prepare("SELECT * FROM docs WHERE col = 't/sessions'").all());
    expect(held).not.toContain("ticket-one");
    // (the name whole, also inside a document's own text - a phone's random id may end with the same letters)
    expect(held).not.toMatch(/"d1\\*"/);
    // nothing goes back and forth afterwards
    for (const p of [main, second]) p.calls = [];
    for (let i = 0; i < 4; i++) {
      w.wait(30 * 60_000);
      for (const p of [main, second]) {
        await look(w, p);
        await sessions(w, p);
      }
    }
    for (const p of [main, second]) expect(p.calls.filter((c) => c.path === "/v1/docs/write")).toEqual([]);
    expect(offeredOn(w)).toBe(1);
  });

  it("the app closed: the sessions alone are looked at, the chat waits for the app and is told once", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    await lookAll(w, [main, second], 2);
    const alone = () => w.on(second, async (lib) => (await lib<typeof Round>("docsRound")).lookAtSessions());
    second.calls = [];
    expect(await alone()).toBe(true);
    expect(second.calls.filter((c) => c.path.startsWith("/v1/docs"))).toHaveLength(1);
    signIn(w, main, "d1", "ticket-night");
    await sessions(w, main, { touched: ["d1"] });
    const cur = () => read<{ cur: Record<string, number>; top: number }>(second, "starnet.docsSeen", { cur: {}, top: 0 });
    const before = cur();
    expect(await alone()).toBe(true);
    expect(await sessions(w, second, { touched: [] })).toMatchObject({ ok: true, taken: 1 });
    expect(ticket(second, "d1")).toBe("ticket-night");
    // only the sessions' number moved: what else came is still the app's to read
    expect({ ...cur().cur, "t/sessions": 0 }).toEqual({ ...before.cur, "t/sessions": 0 });
    expect(cur().top).toBe(before.top);
    expect((await look(w, second)).ok).toBe(true);
  });

  it("a working session is never written over; one that Starlink ended is replaced by the newer sign-in", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    signIn(w, main, "d1", "first");
    await sessions(w, main, { touched: ["d1"] });
    await lookAll(w, [second], 1);
    await sessions(w, second);
    expect(ticket(second, "d1")).toBe("first");
    // the second phone signs in again: the first one's sign-in still works
    w.wait(60_000);
    signIn(w, second, "d1", "newer");
    await sessions(w, second, { touched: ["d1"] });
    await lookAll(w, [main], 1);
    await sessions(w, main);
    expect(ticket(main, "d1")).toBe("first");
    expect(main.checks).toEqual(["d1"]);
    // not asked again for the same offer
    w.wait(60 * 60_000);
    await sessions(w, main);
    expect(main.checks).toEqual(["d1"]);
    // Starlink ends the first, and the second signs in once more
    endSignIn(w, "first");
    signIn(w, second, "d1", "newest");
    await sessions(w, second, { touched: ["d1"] });
    await lookAll(w, [main], 1);
    await sessions(w, main, { touched: [] });
    expect(ticket(main, "d1")).toBe("newest");
  });

  it("an offer of the very sign-in a phone holds is passed over without opening the device's browser", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    signIn(w, main, "d1", "same");
    signIn(w, second, "d1", "same");
    await sessions(w, main, { touched: ["d1"] });
    w.wait(1000);
    await sessions(w, second, { touched: ["d1"] });
    await lookAll(w, [main, second], 1);
    for (const p of [main, second]) {
      await sessions(w, p);
      expect(p.checks).toEqual([]);
      expect(ticket(p, "d1")).toBe("same");
    }
  });

  it("signed out or deleted on the phone that offered it: it is taken back from the server", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    signIn(w, main, "d1", "t1");
    signIn(w, main, "d2", "t2");
    await sessions(w, main);
    expect(offeredOn(w)).toBe(2);
    main.browsers.set("d1", { ticket: "" });
    editDevices(main, (list) => list.map((d) => (d.id === "d2" ? { ...d, deletedAt: "2026-12-24T09:00:00.000Z" } : d)));
    await sessions(w, main);
    expect(offeredOn(w)).toBe(0);
    // the other phone still has the offer in its notes: it finds nothing, and forgets it
    await lookAll(w, [second], 1);
    expect((await sessions(w, second)).taken).toBe(0);
    expect(ticket(second, "d1")).toBe("");
  });

  it("a sign-in offered over Firebase before the move keeps its age: an old copy written late does not win over a newer one", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    const members = [{ id: "phone", name: "YAHYA 1" }, { id: "m2", name: "المسؤول 2" }];
    onFirebase(main, "phone", members);
    onFirebase(second, "m2", members);
    for (const p of [main, second]) w.restart(p);
    // both offered d1 over Firebase, days apart (the older app's notes)
    const fp = (t: string) => w.on(main, async (lib) => (await lib<typeof Sessions>("teamSessions")).ticketFingerprint({ "https://www.starlink.com": `Starlink.Com.Access.V1=${t}`, "https://www.starlink.com/account": `Starlink.Com.Access.V1=${t}` }));
    signIn(w, main, "d1", "old-dead", false);
    signIn(w, second, "d1", "new-alive", false);
    endSignIn(w, "old-dead");
    write(main, "starnet.teamSessionsSent", { d1: { h: "x", at: Date.now() - 20 * DAY, t: await fp("old-dead") } });
    write(second, "starnet.teamSessionsSent", { d1: { h: "x", at: Date.now() - 2 * DAY, t: await fp("new-alive") } });
    // the phone with the good one is updated first, the one with the dead copy an hour later
    await lookAll(w, [second], 1);
    await sessions(w, second);
    w.wait(60 * 60_000);
    await lookAll(w, [main], 1);
    await sessions(w, main);
    expect(ticket(main, "d1")).toBe("new-alive");
    await lookAll(w, [second], 1);
    await sessions(w, second);
    expect(ticket(second, "d1")).toBe("new-alive");
    expect(second.checks).toEqual([]);
  });

  it("a phone that was not updated gets them over Firebase, and gives its own", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    const members = [{ id: "phone", name: "YAHYA 1" }, { id: "m2", name: "المسؤول 2" }];
    onFirebase(main, "phone", members);
    onFirebase(second, "m2", members);
    for (const p of [main, second]) w.restart(p);
    /** The older app's round: Firebase alone. */
    const oldApp = (p: FakePhone) =>
      w.on(p, async (lib) => {
        const { firebaseSessions, runSessionRound } = await lib<typeof Sessions>("teamSessions");
        const b = await lib<typeof Browsers>("localBrowser");
        const d = await lib<typeof DeviceLink>("deviceLink");
        const s = d.browserLinkStorage();
        return runSessionRound({
          store: firebaseSessions(d.loadLinkConfig(s)!, d.loadTeam(s)),
          accountIds: ["d1", "d2"],
          exportSessions: (ids) => b.exportAccountSessions(ids),
          importSessions: (x) => b.importAccountSessions(x),
          checkSession: (id) => b.checkAccountSession(id),
          getSetting: (k) => s.getSetting(k),
          setSetting: (k, v) => s.setSetting(k, v),
        });
      });
    signIn(w, main, "d1", "from-new-app");
    signIn(w, second, "d2", "from-old-app");
    await oldApp(second);
    await lookAll(w, [main], 1);
    await sessions(w, main);
    expect(ticket(main, "d2")).toBe("from-old-app");
    w.wait(60_000);
    await oldApp(second);
    expect(ticket(second, "d1")).toBe("from-new-app");
    // the second phone installs the update: Firebase is not touched any more
    await lookAll(w, [second, main, second], 1);
    for (const p of [main, second]) p.calls = [];
    for (const p of [main, second]) await sessions(w, p);
    for (const p of [main, second]) expect(p.calls.filter((c) => c.path.includes("/documents/"))).toEqual([]);
  });

  it("«📥 خذ جلسات الفريق» on a phone that lost its browsers: everything the team offers, from whichever phone", async () => {
    const w = await openWorld();
    const { main, second, code } = await team(w);
    signIn(w, main, "d1", "t1");
    signIn(w, second, "d2", "t2");
    for (const p of [main, second]) await sessions(w, p);
    await lookAll(w, [main, second], 1);
    for (const p of [main, second]) await sessions(w, p);
    expect([ticket(main, "d2"), ticket(second, "d1")]).toEqual(["t2", "t1"]);
    main.browsers.clear();
    expect(await sessions(w, main, { force: true })).toMatchObject({ ok: true, taken: 1 });
    expect(ticket(main, "d2")).toBe("t2");
    // a phone that joins later gets what the others offer
    const third = await joinOffice(w, code, "المسؤول 3");
    await teamSync(w, third);
    await lookAll(w, [third], 1);
    expect(await sessions(w, third)).toMatchObject({ ok: true });
    expect(ticket(third, "d2")).toBe("t2");
  });

  it("the server's database is made anew: every phone offers again what it holds", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    signIn(w, main, "d1", "t1");
    await sessions(w, main);
    await lookAll(w, [main, second], 1);
    await sessions(w, second);
    await say(w, main, "team", "قبل");
    await lookAll(w, [main, second], 1);
    w.raw.exec("DELETE FROM docs");
    w.raw.exec("UPDATE seqs SET n = 0 WHERE name LIKE 'docs%'");
    w.wait(60_000);
    await say(w, second, "team", "بعد");
    await lookAll(w, [main, second], 2);
    await sessions(w, main);
    expect(offeredOn(w)).toBeGreaterThan(0);
    expect(await texts(w, main, "team")).toEqual(["قبل", "بعد"]);
    expect(await w.on(main, async (lib) => Object.values((await lib<typeof State>("docsState")).teamWho()).map((x) => x.name))).toContain("المسؤول 2");
  });

  it("the connection drops in the middle: nothing is counted that did not arrive", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    signIn(w, main, "d1", "t1");
    main.drop = (c) => c.path === "/v1/docs/write";
    expect(await sessions(w, main)).toMatchObject({ ok: false });
    main.drop = () => false;
    expect(await sessions(w, main)).toMatchObject({ ok: true, sent: 1 });
    await lookAll(w, [second], 1);
    second.drop = (c) => c.path === "/v1/docs/read";
    expect(await sessions(w, second)).toMatchObject({ taken: 0 });
    second.drop = () => false;
    second.browsersFail = true;
    await sessions(w, second);
    expect(ticket(second, "d1")).toBe("");
    second.browsersFail = false;
    expect(await sessions(w, second)).toMatchObject({ taken: 1 });
    expect(ticket(second, "d1")).toBe("t1");
  });
});

describe("📞 a call over Cloudflare", () => {
  const line = (w: World, p: FakePhone, conv: string, id: string, mine: boolean) =>
    w.on(p, async (lib) => {
      const target = (await lib<typeof Transport>("chatTransport")).chatTargets().find((t) => t.conv === conv)!;
      return (await lib<typeof Calls>("callLink")).callLine(target, id, mine);
    });

  it("rings with the caller's offer, the answer comes back, and the end is seen on both sides", async () => {
    const w = await openWorld();
    const { main, rep } = await team(w);
    const id = "ab".repeat(8);
    const caller = (await line(w, main, "rep:A", id, true))!;
    const callee = (await line(w, rep, "rep:A", id, false))!;
    expect(await w.on(rep, () => callee.look())).toBeNull();
    expect(await w.on(main, () => caller.open("OFFER"))).toBe(true);
    const ringing = await w.on(rep, () => callee.look());
    expect(ringing).toMatchObject({ state: "ringing", offer: "OFFER" });
    const got: Calls.CallDoc[] = [];
    await w.on(main, async () => caller.follow((d) => got.push(d), () => undefined));
    expect(await w.on(rep, () => callee.set({ state: "answered", answer: "ANSWER" }))).toBe(true);
    await w.on(main, async () => {
      caller.hurry();
      await new Promise((r) => setTimeout(r, 60));
    });
    // the answer never erased the offer
    expect(got.at(-1)).toMatchObject({ state: "answered", offer: "OFFER", answer: "ANSWER" });
    expect(await w.on(main, () => caller.set({ state: "ended" }))).toBe(true);
    expect(await w.on(rep, () => callee.look())).toMatchObject({ state: "ended" });
    await w.on(main, async () => caller.close());
    expect(JSON.stringify(w.raw.prepare("SELECT f FROM docs WHERE col = 'r/A/calls'").all())).not.toContain("OFFER");
  });
});

type AlertCfg = { apiKey?: string; team?: { spaceId: string } | null; everyMs?: number; cf?: CloudWatch };

describe("🔴🟡 what the phone's own service watches while the app is closed", () => {
  const watched = async (w: World, p: FakePhone) => {
    await w.on(p, async (lib) => (await lib<typeof Watch>("alertWatchRun")).pushAlertWatch());
    return p.watch ? (JSON.parse(p.watch) as AlertCfg) : null;
  };

  it("one place for the conversations, the warnings and the alerts; a muted conversation is left out", async () => {
    const w = await openWorld();
    const { main, rep } = await team(w);
    await lookAll(w, [main, rep, main]);
    const cfg = (await watched(w, main))!;
    expect(cfg.cf!.cols.map((c) => c.col)).toEqual(["t/alerts", "t/chat", "r/A/flags", "r/A/chat"]);
    expect(cfg.cf).toMatchObject({ url: w.url, path: "/v1/docs/read" });
    expect(cfg.cf!.from).toBeGreaterThan(0);
    expect(cfg.apiKey).toBeUndefined();
    expect(cfg.everyMs).toBe(90_000);
    write(main, "starnet.chatListPrefs", { pinned: [], muted: ["team"], archived: [] });
    expect((await watched(w, main))!.cf!.cols.map((c) => c.col)).toEqual(["t/alerts", "r/A/flags", "r/A/chat"]);
    // a rep's phone watches his own conversation alone
    const his = (await watched(w, rep))!;
    expect(his.cf!.cols.map((c) => [c.col, c.mine])).toEqual([["r/A/chat", "rep"]]);
    expect(his.cf!.path).toMatch(/^\/v1\/r2\/docs\/read\?p=/);
    expect(his.everyMs).toBe(120_000);
  });

  it("the older Firebase is watched too while a phone still writes only there", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    const members = [{ id: "phone", name: "YAHYA 1" }, { id: "m2", name: "المسؤول 2" }];
    for (const [p, id] of [[main, "phone"], [second, "m2"]] as const) {
      onFirebase(p, id, members);
      w.restart(p);
    }
    await lookAll(w, [main], 1);
    expect(await watched(w, main)).toMatchObject({ apiKey: FB.apiKey, team: { spaceId: FB.spaceId } });
    await lookAll(w, [second, main], 1);
    expect((await watched(w, main))!.apiKey).toBeUndefined();
  });

  it("a team alert is written where the others' services look", async () => {
    const w = await openWorld();
    const { main, second } = await team(w);
    await lookAll(w, [main, second]);
    const flag = { id: "f1", repId: "", deviceId: "d1", deviceName: "Demo d1", note: "افحصه", level: "urgent", by: "المسؤول 2", at: Date.now(), receivedAt: Date.now() } as unknown as Flags.OwnerFlag;
    await w.on(second, async (lib) => (await lib<typeof Watch>("alertWatchRun")).announceTeamFlags([flag]));
    const rows = w.raw.prepare("SELECT id, f FROM docs WHERE col = 't/alerts'").all();
    expect(rows).toHaveLength(1);
    expect(String(rows[0]!.f)).not.toContain("افحصه");
  });
});
