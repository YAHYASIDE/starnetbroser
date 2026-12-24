import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import {
  addOnRep, chipsOf, device, devicesOn, editDevices, joinOffice, linkRep, liveIds, officeData, openAll, openOffice, pairMessageFor, panelOf, paste, repPhone, repRecord, repRound, settle, sheetOf, signIn, teamRound, teamSync, write,
} from "../testkit/repTeam";
import { changesWord, devicesWord, extraOf, homeSyncLine, phonePanel, phoneRoundText, repChip, repSheet, repsLines, repTrouble, type RepRow, type RepSheetInput } from "./repLinkSheet";
import type { PhoneLinkView } from "./repLinkPhone";
import type * as Cf from "./cfSync";
import type * as LinkLib from "./deviceLink";
import type * as Team from "./repLinkTeam";
import type { RepLinkView } from "./repLinkTeam";
import type { UpList } from "./repLinkUp";
import type * as Run from "./repSyncRun";
import type { ServerRepInfo } from "./repSyncStore";

const NOW = new Date("2026-12-24T12:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const DAY = 24 * 60;

const server = (over: Partial<ServerRepInfo> = {}): ServerRepInfo => ({ repId: "A", created: ago(5 * DAY), revoked: false, v: 2, seen: ago(2), phone: "p", got: 20, top: 20, topAt: ago(60), state: null, stateAt: null, waiting: 0, ...over });
const view = (over: Partial<RepLinkView> = {}): RepLinkView => ({
  mine: [1, 2, 3].map((n) => ({ id: `d${n}`, name: `جهاز ${n}` })),
  gaps: { missing: [], extra: [], old: [], archived: [], signedIn: 3, signedOut: [], here: 3, there: 3 },
  listAt: ago(3),
  server: server(),
  serverAt: ago(0),
  report: { app: "abc1234", total: 3, unknown: 0, on: true } as unknown as RepLinkView["report"],
  untaken: 0,
  notGiven: 0,
  waitingSessions: 0,
  leave: null,
  left: [],
  ...over,
});
const input = (over: Partial<RepSheetInput> = {}): RepSheetInput => ({ now: NOW, repName: "مندوب أ", cloudflare: true, asked: true, linked: true, server: server(), view: view(), team: {}, commit: "abc1234", archivedHere: 0, extra: [], ...over });
const gaps = (over: Partial<NonNullable<RepLinkView["gaps"]>>) => ({ ...view().gaps!, ...over });

describe("🔄 what the sheet says (the words)", () => {
  it("counts as people say them", () => {
    expect([1, 2, 3, 10, 11, 12, 100, 283, 103].map(devicesWord)).toEqual(["جهاز واحد", "جهازان", "3 أجهزة", "10 أجهزة", "11 جهازًا", "12 جهازًا", "100 جهاز", "283 جهازًا", "103 أجهزة"]);
    expect([1, 2, 5, 14].map(changesWord)).toEqual(["تغيير واحد", "تغييران", "5 تغييرات", "14 تغييرًا"]);
  });

  it("the same devices on both sides: one line that says so, and nothing else to read", () => {
    const s = repSheet(input());
    expect(s.verdict).toEqual({ level: "ok", text: "متطابق: الأجهزة نفسها عندك وعلى هاتفه (3)" });
    expect(s.lines).toEqual([]);
    expect(s.first).toBe("repair");
    expect(s.tiles.map((t) => [t.label, t.value])).toEqual([["عندك", "3"], ["على هاتفه", "3"], ["مسجّل الدخول عنده", "3"], ["آخر اتصال منه", "دقيقتين"]]);
  });

  it("«nothing came from him» is never said: a quiet day of a matched phone is told as it is", () => {
    const s = repSheet(input({ server: server({ seen: ago(26 * 60) }), view: view({ listAt: ago(26 * 60) }) }));
    expect(s.verdict.level).toBe("warn");
    expect(s.verdict.text).toContain("كان متطابقًا عند آخر اتصال (منذ يوم)");
    // his phone says whether it works while the app is closed
    const off = repSheet(input({ server: server({ seen: ago(26 * 60) }), view: view({ report: { ...view().report!, on: false } }) }));
    expect(off.lines.map((l) => l.text).join()).toContain("تتوقف حين يغلق التطبيق");
  });

  it("a device that is on its way is not called missing; one that should be there is", () => {
    const missing = { gaps: gaps({ missing: ["d2"], there: 2 }) };
    // given after his last list
    const way = repSheet(input({ server: server({ topAt: ago(1) }), view: view(missing) }));
    expect(way.verdict).toEqual({ level: "wait", text: "في الطريق إلى هاتفه: جهاز واحد - يصل خلال دقيقة", names: ["جهاز 2"] });
    expect(repSheet(input({ server: server({ top: 21, seen: ago(90) }), view: view(missing) })).verdict.text).toContain("يصل عند اتصاله");
    // he took everything, he sent his list after it, and it is not there
    const real = repSheet(input({ view: view(missing) }));
    expect(real.verdict).toMatchObject({ level: "bad", names: ["جهاز 2"] });
    expect(real.verdict.text).toContain("ينقص هاتفه: جهاز واحد");
    expect(real.first).toBe("repair");
  });

  it("the same devices, and a change of the operator he did not take yet", () => {
    const later = "الأجهزة نفسها على الهاتفين (3) - وآخر تعديلاتك في الطريق إليه";
    expect(repSheet(input({ server: server({ top: 21, topAt: ago(0) }) })).verdict).toEqual({ level: "ok", text: later });
    expect(repSheet(input({ view: view({ notGiven: 1 }) })).verdict.text).toBe(later);
    // he took it: his phone says so before its list does
    expect(repSheet(input({ server: server({ topAt: ago(0) }) })).verdict.text).toContain("متطابق");
  });

  it("his app is old: the update is what he needs, not a new link; never connected or cancelled: the link", () => {
    expect(repSheet(input({ server: server({ v: 1, seen: ago(DAY) }), view: null })).first).toBe("update");
    expect(repSheet(input({ server: server({ v: 1, seen: null }), view: null }))).toMatchObject({ first: "pair", verdict: { level: "bad" } });
    expect(repSheet(input({ server: server({ revoked: true }) }))).toMatchObject({ first: "pair", verdict: { level: "bad" } });
    expect(repSheet(input({ server: null, linked: false })).verdict.text).toContain("غير مربوط بعد");
    expect(repSheet(input({ cloudflare: false })).first).toBe("cloudflare");
  });

  it("many devices would leave at once: that comes before anything else", () => {
    const s = repSheet(input({ view: view({ leave: { n: 90, had: 283, at: ago(5) } }) }));
    expect(s.verdict.text).toBe("90 جهازًا من 283 ستخرج من هاتف مندوب أ دفعة واحدة - تنتظر موافقتك");
    expect(s.verdict.level).toBe("bad");
  });

  it("many devices vanished on the operator's own phone: nothing else is said before he answers", () => {
    const s = repSheet(input({ team: { lost: { n: 300, had: 943 } }, view: view({ gaps: gaps({ extra: ["x1"], there: 4 }) }), extra: [{ id: "x1", own: true }] }));
    expect(s.verdict).toEqual({ level: "bad", text: "اختفت من هاتفك هذا 300 جهاز من 943 دفعة واحدة - لم يخرج شيء من هواتف المندوبين ولا من الفريق. هل حذفتها أنت؟" });
    expect([s.first, s.lines]).toEqual(["lost", []]);
  });

  it("a device he added: on its way for ten minutes, then something to press - and his phone's own when the server never got it", () => {
    const added = (listAt: string, over: Partial<RepSheetInput> = {}) => repSheet(input({ view: view({ listAt, gaps: gaps({ extra: ["x1", "x2"], there: 5 }) }), extra: [{ id: "x1", own: true }, { id: "x2", own: true }], ...over })).verdict;
    expect(added(ago(3))).toEqual({ level: "wait", text: "أجهزتك كلها على هاتفه (3)، وأضاف هو جهازان في الطريق إليك" });
    expect(added(ago(12))).toEqual({ level: "bad", text: "على هاتفه جهازان أضافها هو وليست عندك - اضغط «🔎 قارن وأصلح» لتأخذها" });
    // asked, and the server has nothing of them: no press can bring them
    expect(added(ago(12), { notSent: new Set(["x1", "x2"]) })).toEqual({ level: "wait", text: "أجهزتك كلها على هاتفه (3)، وأضاف هو جهازان لم يرسلها هاتفه بعد - تصل حين يفتح تطبيقه" });
    expect(added(ago(12), { notSent: new Set(["x1"]) }).text).toContain("على هاتفه جهاز واحد أضافها هو");
    // what already waits at the server comes first
    expect(added(ago(12), { server: server({ waiting: 2 }) }).text).toBe("وصل منه تغييران ولم يأخذها هاتفك بعد - اضغط «🔎 قارن وأصلح»");
  });

  it("a device that still has to leave his phone: the two phones are not the same yet, and the sheet does not say they are", () => {
    const left = (over: Partial<RepSheetInput> = {}) => repSheet(input({ view: view({ gaps: gaps({ extra: ["x1"], there: 4 }) }), extra: [{ id: "x1", own: false, name: "منقول", why: "ليس باسمه عندك" }], ...over }));
    expect(left().verdict).toEqual({ level: "wait", text: "أجهزتك كلها على هاتفه (3)، ويخرج منه خلال دقيقة: جهاز واحد" });
    expect(left().lines.find((l) => l.text.includes("أخرجتَها"))!.names).toEqual(["منقول: ليس باسمه عندك"]);
    expect(left({ server: server({ seen: ago(40) }) }).verdict.text).toBe("أجهزتك كلها على هاتفه (3)، ويخرج منه عند اتصاله: جهاز واحد");
    expect(left({ server: server({ seen: ago(3 * DAY) }) }).verdict).toEqual({ level: "warn", text: "أجهزتك كلها على هاتفه (3)، ويخرج منه حين يفتح تطبيقه (آخر اتصال منذ 3 أيام): جهاز واحد" });
  });

  it("the server did not answer: said, and the last known stays", () => {
    const s = repSheet(input({ asked: false }));
    expect(s.verdict.level).toBe("ok");
    expect(s.lines[0]).toMatchObject({ level: "warn" });
    expect(s.lines[0]!.text).toContain("لا اتصال بالخادم الآن");
    expect(repSheet(input({ asked: false, server: null })).verdict.text).toContain("وحالته تظهر حين يعود الاتصال");
  });

  it("each device he added and the operator did not take is named with its reason, from the operator's own list first", () => {
    const list: UpList = { d: { n1: ["", 1, 1], n2: ["", 1, 1], n3: ["", 1, 1], d9: ["ab", 1, 0], n4: ["", 1, 1] } };
    const refused = new Map([["n1", { name: "جديد 1", why: "الجهاز عندك لمندوب آخر" }], ["n3", { name: "جديد 3", why: "في محذوفاتك - قديم" }]]);
    const extra = extraOf(["n1", "n2", "n3", "d9", "n4"], list, [{ id: "n2", name: "جديد 2", deletedAt: ago(5) }, { id: "n3", name: "جديد 3", archivedAt: ago(5) }, { id: "d9", name: "منقول", representativeId: "B" }], refused);
    expect(extra).toEqual([
      { id: "n1", own: true, name: "جديد 1", why: "الجهاز عندك لمندوب آخر" },
      { id: "n2", own: true, name: "جديد 2", why: "في محذوفاتك" },
      { id: "n3", own: true, name: "جديد 3", why: "في أرشيفك" },
      { id: "d9", own: false, name: "منقول", why: "ليس باسمه عندك" },
      { id: "n4", own: true },
    ]);
    const s = repSheet(input({ extra }));
    // the one with no answer yet is on its way to the operator
    expect(s.verdict.text).toBe("أجهزتك كلها على هاتفه (3)، وأضاف هو جهاز واحد في الطريق إليك");
    const no = s.lines.find((l) => l.text.includes("لم تُقبل"))!;
    expect(no.names).toEqual(["جديد 1: الجهاز عندك لمندوب آخر", "جديد 2: في محذوفاتك", "جديد 3: في أرشيفك"]);
    expect(s.lines.find((l) => l.text.includes("أخرجتَها"))!.names).toEqual(["منقول: ليس باسمه عندك"]);
  });
});

describe("🔄 the chip on his card, and all the reps in one place", () => {
  const list = (ids: string[]): UpList => ({ d: Object.fromEntries(ids.map((id) => [id, ["x", 1, 0]])) });
  const row = (over: Partial<RepRow> = {}): RepRow => ({ linked: true, server: server(), list: list(["a", "b", "c"]), listAt: ago(1), here: ["a", "b", "c"], ...over });

  it("the same number of different devices is not «matched»", () => {
    expect(repChip(row(), NOW)).toEqual({ text: "✓ متطابق · منذ دقيقتين", alert: false });
    expect(repChip(row({ here: ["a", "b", "z"] }), NOW)).toEqual({ text: "⚠️ ينقص هاتفه جهاز واحد · منذ دقيقتين", alert: true });
    expect(repChip(row({ here: ["a", "b"] }), NOW).text).toBe("🔄 عندك 2 · عنده 3 · منذ دقيقتين");
    expect(repChip(row({ here: ["a", "b", "c", "d"], server: server({ topAt: ago(0) }) }), NOW)).toEqual({ text: "🔄 في الطريق إليه جهاز واحد · منذ دقيقتين", alert: false });
  });

  it("a device of his that was refused is not waited for, and devices held until the operator agrees are said first", () => {
    const his = row({ list: { d: { a: ["x", 1, 0], b: ["x", 1, 0], no: ["x", 1, 1] } }, here: ["a", "b"] });
    expect(repChip(his, NOW).text).toContain("عندك 2 · عنده 3");
    expect(repChip({ ...his, settled: new Set(["no"]) }, NOW)).toEqual({ text: "✓ متطابق · منذ دقيقتين", alert: false });
    expect(repChip(row({ here: ["a"], leave: 21 }), NOW)).toEqual({ text: "⚠️ 21 جهازًا تنتظر موافقتك لتخرج من هاتفه · منذ دقيقتين", alert: true });
    expect(repsLines([{ name: "أ", ...row({ here: ["a"], leave: 21 }) }], NOW)[0]!.level).toBe("bad");
  });

  it("says what is wrong with his phone when it is not the devices", () => {
    expect(repChip(row({ server: server({ v: 1 }) }), NOW).text).toContain("تطبيقه قديم");
    expect(repChip(row({ server: null, linked: false }), NOW)).toEqual({ text: "🔗 اربط هاتفه", alert: false });
    expect(repChip(row({ server: server({ revoked: true }) }), NOW).alert).toBe(true);
    expect(repChip(row({ server: server({ seen: ago(3 * DAY) }) }), NOW).alert).toBe(true);
    expect(repChip(row({ server: server({ seen: ago(3 * DAY) }) }), NOW).text).toBe("⚠️ لم يتصل هاتفه منذ 3 أيام");
  });
  it("🔔 what needs him over the cards: nothing when all is well, when it is not linked, or when he stopped it himself", () => {
    expect(repTrouble(row(), NOW)).toBeNull();
    expect(repTrouble(row({ server: null, linked: false }), NOW)).toBeNull();
    expect(repTrouble(row({ server: server({ revoked: true }) }), NOW)).toBeNull();
    expect(repTrouble(row({ here: ["a", "b", "z"] }), NOW)).toBe("ينقص هاتفه جهاز واحد");
    expect(repTrouble(row({ server: server({ seen: ago(3 * DAY) }) }), NOW)).toBe("لم يتصل هاتفه منذ 3 أيام");
    expect(repTrouble(row({ server: server({ seen: undefined }) }), NOW)).toContain("لم يتصل بعد");
    expect(repTrouble(row({ server: server({ v: 1 }) }), NOW)).toContain("تطبيقه قديم");
  });

  it("one line per rep, the worst first, the ones with no link counted together", () => {
    const lines = repsLines(
      [
        { name: "متطابق", ...row() },
        { name: "بلا ربط 1", ...row({ server: null, linked: false }) },
        { name: "ناقص", ...row({ here: ["a", "b", "z"] }) },
        { name: "بلا ربط 2", ...row({ server: null, linked: false }) },
        { name: "قديم", ...row({ server: server({ v: 1 }) }) },
      ],
      NOW,
    );
    expect(lines.map((l) => l.level)).toEqual(["bad", "warn", "ok", "info"]);
    expect(lines[0]!.text).toContain("ناقص: ينقص هاتفه جهاز واحد");
    expect(lines[3]!.text).toContain("هواتفهم غير مربوطة: مندوبان");
  });
});

describe("📱 the rep's own panel (the words)", () => {
  const v = (over: Partial<PhoneLinkView> = {}): PhoneLinkView => ({ linked: true, stopped: null, listed: true, wrongCode: false, devices: 283, signedOut: [], left: 0, waiting: 0, unanswered: 0, refused: [], lastOkAt: ago(1), error: null, errorAt: null, ...over });
  it("one answer, and the paste box only when he needs it", () => {
    expect(phonePanel(v(), NOW)).toEqual({ verdict: { level: "ok", text: "متطابق مع المسؤول: 283 جهازًا · منذ دقيقة" }, lines: [], pair: false });
    expect(phonePanel(v({ linked: false }), NOW).pair).toBe(true);
    expect(phonePanel(v({ stopped: "أُلغي ربط هاتفك" }), NOW)).toMatchObject({ pair: true, verdict: { level: "bad", text: "أُلغي ربط هاتفك" } });
    expect(phonePanel(v({ wrongCode: true }), NOW).pair).toBe(true);
    expect(phonePanel(v({ waiting: 2 }), NOW).verdict).toEqual({ level: "wait", text: "ما أضفته في الطريق إلى المسؤول" });
    // on the server, and no phone of the operator took it yet: not «متطابق»
    expect(phonePanel(v({ unanswered: 2 }), NOW).verdict).toEqual({ level: "wait", text: "أُرسل ما أضفته (جهازان) - يصل المسؤول حين يفتح تطبيقه" });
    const offline = phonePanel(v({ waiting: 1, error: "لا اتصال بخادم المزامنة", errorAt: ago(3) }), NOW);
    expect(offline.verdict.text).toBe("لا اتصال بالإنترنت (منذ 3 دقائق) - يُعاد وحده. آخر مزامنة منذ دقيقة");
    expect(offline.pair).toBe(false);
  });
  it("🏠 his home page: one line, and what he must act on before «كل شيء وصل»", () => {
    expect(homeSyncLine(v(), NOW)).toEqual({ level: "ok", text: "كل شيء وصل المسؤول · منذ دقيقة" });
    expect(homeSyncLine(v({ linked: false }), NOW)?.level).toBe("bad");
    // the red banner says these two
    expect(homeSyncLine(v({ stopped: "أُلغي ربط هاتفك" }), NOW)).toBeNull();
    expect(homeSyncLine(v({ wrongCode: true }), NOW)).toBeNull();
    expect(homeSyncLine(v({ waiting: 2 }), NOW)).toEqual({ level: "wait", text: "في الطريق إلى المسؤول: تغييران" });
    expect(homeSyncLine(v({ refused: [{ name: "جهاز", why: "مكرر" }] }), NOW)).toEqual({ level: "warn", text: "لم يُقبل مما أضفته: جهاز واحد - اضغط لترى السبب" });
    expect(homeSyncLine(v({ unanswered: 1 }), NOW)?.level).toBe("wait");
    expect(homeSyncLine(v({ error: "لا اتصال بخادم المزامنة", errorAt: ago(3) }), NOW)?.text).toContain("لا اتصال بالإنترنت");
  });
  it("«زامن الآن» says what it did", () => {
    expect(phoneRoundText({ v2: true, changed: false, sent: 0 })).toBe("✓ لا جديد - كل شيء متطابق");
    expect(phoneRoundText({ v2: true, changed: true, sent: 3 })).toBe("✓ أُرسل 3 تغييرات، ووصلك الجديد من المسؤول");
    expect(phoneRoundText({ v2: true, changed: false, sent: 0, error: "لا اتصال" })).toBe("⚠️ لا اتصال");
  });
});

describe("🔄 the sheet on whole phones (the real server)", () => {
  afterEach(() => closeWorld());
  const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);

  async function office(n = 12) {
    const w = await openWorld();
    const devices = [...ids("a", n).map((id) => device(id, "A")), ...ids("b", 3).map((id) => device(id, "B"))];
    const { main, code } = await openOffice(w, officeData(devices, [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
    return { w, main, code };
  }
  async function linked(n = 12) {
    const o = await office(n);
    const rep = o.w.phone("مندوب أ");
    await paste(o.w, rep, await pairMessageFor(o.w, o.main, "A"));
    await settle(o.w, [o.main], [rep], 3);
    return { ...o, rep };
  }
  const textsOf = async (w: World, p: FakePhone) => {
    const s = await sheetOf(w, p, "A");
    return { ...s, all: [s.verdict, ...s.lines].map((l) => `${l.text} ${(l.names ?? []).join(" ")}`).join("\n") };
  };

  it("from no link to «matched», each step told as it is", async () => {
    const { w, main } = await office();
    expect(await sheetOf(w, main, "A")).toMatchObject({ first: "pair", verdict: { level: "bad" } });
    const text = await pairMessageFor(w, main, "A");
    expect((await sheetOf(w, main, "A")).verdict.text).toContain("لم يتصل أبدًا");
    const rep = w.phone("مندوب أ");
    expect((await panelOf(w, rep)).pair).toBe(true);
    await paste(w, rep, text);
    expect((await panelOf(w, rep)).verdict).toEqual({ level: "wait", text: "هاتفك مربوط - يستلم أجهزتك من المسؤول…" });
    await teamRound(w, main);
    await repRound(w, rep);
    expect((await panelOf(w, rep)).verdict).toEqual({ level: "ok", text: "متطابق مع المسؤول: 12 جهازًا · الآن" });
    // before the operator's phone reads his list
    expect((await sheetOf(w, main, "A")).verdict.text).toContain("قائمة أجهزته لم تصل بعد");
    await teamRound(w, main);
    const s = await sheetOf(w, main, "A");
    expect(s.verdict).toEqual({ level: "ok", text: "متطابق: الأجهزة نفسها عندك وعلى هاتفه (12)" });
    // nobody signed in there yet, and it says so
    expect(s.lines.map((l) => l.text).join()).toContain("بلا تسجيل دخول على هاتفه: 12 جهازًا");
  });

  it("a new device of the operator: on its way, then there", async () => {
    const { w, main, rep } = await linked();
    editDevices(main, (list) => [...list, device("a900", "A", { name: "جهاز جديد" })]);
    await teamRound(w, main);
    const way = await sheetOf(w, main, "A");
    expect(way.verdict).toMatchObject({ level: "wait", names: ["جهاز جديد"] });
    expect(way.verdict.text).toContain("في الطريق إلى هاتفه: جهاز واحد");
    // his phone was off for two days: who has to do what
    w.wait(2 * DAY * 60_000);
    await teamRound(w, main);
    const off = (await sheetOf(w, main, "A")).verdict;
    expect(off.level).toBe("warn");
    expect(off.text).toContain("يفتح تطبيقه فيصله");
    await repRound(w, rep);
    await teamRound(w, main);
    expect((await sheetOf(w, main, "A")).verdict).toEqual({ level: "ok", text: "متطابق: الأجهزة نفسها عندك وعلى هاتفه (13)" });
  });

  it("devices of his that were not accepted: on both phones, by name and with the reason", async () => {
    const { w, main, rep } = await linked();
    // one the operator deleted (it left his phone, and came back with an old backup), one that is another rep's, and a new one
    editDevices(main, (list) => list.map((d) => (d.id === "a012" ? { ...d, name: "محذوف", deletedAt: "2026-12-01T00:00:00.000Z" } : d)));
    await settle(w, [main], [rep], 2);
    expect(liveIds(rep)).not.toContain("a012");
    addOnRep(rep, "a012", { name: "محذوف" });
    addOnRep(rep, "theirs", { name: "لغيره", kitNumber: "KITB001000", expectedEmail: "b001@demo.test" });
    addOnRep(rep, "mine", { name: "جديد لي" });
    expect(Object.values(await chipsOf(w, rep))).toEqual(["⏳ في الطريق إلى المسؤول", "⏳ في الطريق إلى المسؤول", "⏳ في الطريق إلى المسؤول"]);
    await repRound(w, rep);
    expect(Object.values(await chipsOf(w, rep))).toEqual(["⏳ ينتظر هاتف المسؤول", "⏳ ينتظر هاتف المسؤول", "⏳ ينتظر هاتف المسؤول"]);
    await settle(w, [main], [rep], 10);

    const s = await textsOf(w, main);
    expect(s.all).toContain("أضافها هو ولم تُقبل: جهازان");
    expect(s.all).toMatch(/محذوف: في محذوفاتك/);
    expect(s.all).toMatch(/لغيره: الجهاز عندك لمندوب آخر/);
    expect(s.verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (12)");
    const chips = await chipsOf(w, rep);
    expect(Object.keys(chips).sort()).toEqual(["a012", "theirs"]);
    expect(chips.a012).toContain("🚫 لم يقبله المسؤول: الجهاز في محذوفات المسؤول");
    const panel = await panelOf(w, rep);
    expect(panel.lines.map((l) => l.text).join("\n")).toMatch(/لم يقبل المسؤول «لغيره».*\n.*لم يقبل المسؤول «محذوف»/);
  });

  it("the operator took a device back from him: said, until his phone lets it go", async () => {
    const { w, main, rep } = await linked();
    editDevices(main, (list) => list.map((d) => (d.id === "a003" ? { ...d, representativeId: "B" } : d)));
    await teamRound(w, main);
    const s = await textsOf(w, main);
    expect(s.all).toContain("أخرجتَها من أجهزته، وتخرج من هاتفه عند اتصاله: جهاز واحد");
    expect(s.all).toContain("Demo a003: ليس باسمه عندك");
    await settle(w, [main], [rep], 2);
    expect((await textsOf(w, main)).all).not.toContain("أخرجتَها");
    expect(devicesOn(rep).some((d) => d.id === "a003")).toBe(false);
  });

  it("most of his devices leave at once: the sheet asks first, and after «yes» they go", async () => {
    const { w, main, rep } = await linked();
    editDevices(main, (list) => list.map((d) => (d.representativeId === "A" && d.id > "a002" ? { ...d, representativeId: "B" } : d)));
    await settle(w, [main], [rep], 2);
    const s = await sheetOf(w, main, "A");
    expect(s.verdict).toMatchObject({ level: "bad", text: "10 أجهزة من 12 ستخرج من هاتف مندوب أ دفعة واحدة - تنتظر موافقتك" });
    expect(devicesOn(rep)).toHaveLength(12);
    await w.on(main, async (lib) => (await lib<typeof import("./repLinkTeam")>("repLinkTeam")).allowLeave("A"));
    await settle(w, [main], [rep], 2);
    expect((await sheetOf(w, main, "A")).verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (2)");
  });

  it("archived on his phone, archived at the operator, signed out there: each on its own line", async () => {
    const { w, main, rep } = await linked();
    signIn(w, rep, "a001", "t-1");
    editDevices(rep, (list) => list.map((d) => (d.id === "a002" ? { ...d, archivedAt: "2026-12-24T09:00:00.000Z" } : d)));
    editDevices(main, (list) => list.map((d) => (d.id === "a004" ? { ...d, archivedAt: "2026-12-24T09:00:00.000Z" } : d)));
    await settle(w, [main], [rep], 4);
    const s = await textsOf(w, main);
    expect(s.verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (11)");
    expect(s.all).toContain("في أرشيف هاتفه: جهاز واحد");
    expect(s.all).toContain("في أرشيفك من أجهزته: جهاز واحد");
    // 12 - the operator's archived one - the one in his phone's archive - the one he signed into
    expect(s.all).toContain("بلا تسجيل دخول على هاتفه: 9 أجهزة");
    expect(s.tiles.find((t) => t.label === "مسجّل الدخول عنده")!.value).toBe("1");
  });

  it("the operator's second phone: before the team's sync brings his link, and after", async () => {
    const { w, main, code } = await linked();
    const second = await joinOffice(w, code, "المسؤول 2");
    second.data.delete("starnet.repSyncTokens");
    const before = await sheetOf(w, second, "A");
    expect(before).toMatchObject({ first: "none", verdict: { level: "warn" } });
    expect(before.verdict.text).toContain("يصل مع مزامنة الفريق");
    const token = JSON.parse(main.data.get("starnet.repSyncTokens")!) as Record<string, string>;
    write(second, "starnet.repSyncTokens", token);
    await teamSync(w, second);
    await teamRound(w, second);
    expect((await sheetOf(w, second, "A")).verdict).toMatchObject({ level: "ok" });
  });

  it("cancelled: both phones say so, the rep is told once, and his devices stay", async () => {
    const { w, main, rep } = await linked();
    await w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).revokeRepSync("A"));
    expect(await sheetOf(w, main, "A")).toMatchObject({ first: "pair", verdict: { level: "bad" } });
    for (let i = 0; i < 3; i++) {
      await repRound(w, rep);
      w.wait(31 * 60_000);
    }
    expect(await panelOf(w, rep)).toMatchObject({ pair: true, verdict: { level: "bad" } });
    expect(rep.told.filter((t) => t.includes("توقفت المزامنة"))).toHaveLength(1);
    expect(devicesOn(rep)).toHaveLength(12);
  });

  it("his app is the old version: it is told, with the date it last called - and after the update everything matches with no new link", async () => {
    const { w, main } = await office();
    const link = await linkRep(w, main, "A");
    const rep = await repPhone(w, "مندوب أ", "A", link);
    // the first version of the app
    await w.on(rep, async (lib) => (await lib<typeof Run>("repSyncRun")).runRepTick({}));
    await teamRound(w, main);
    const old = await sheetOf(w, main, "A");
    expect(old).toMatchObject({ first: "update", v2: false });
    expect(old.verdict.text).toContain("تطبيق مندوب أ قديم");
    // updated
    await settle(w, [main], [rep], 2);
    expect(await sheetOf(w, main, "A")).toMatchObject({ first: "repair", v2: true, verdict: { level: "ok" } });
  });

  const press = (w: World, p: FakePhone) => w.on(p, async (lib) => (await lib<typeof Team>("repLinkTeam")).repairRep("A"));

  it("«قارن وأصلح» says what it did, and «✓» only when all of it was done", async () => {
    const { w, main, code, rep } = await linked();
    const second = await joinOffice(w, code, "المسؤول 2");
    await settle(w, [main, second], [rep], 2);
    expect(await press(w, main)).toMatchObject({ ok: true, message: "✓ كل شيء مرسل - لا نقص عند الخادم" });
    // two devices more and one that is not his any more
    editDevices(main, (list) => [...list.map((d) => (d.id === "a001" ? { ...d, representativeId: "B" } : d)), device("a101", "A"), device("a102", "A")]);
    await teamSync(w, main);
    expect((await press(w, main)).message).toBe("✓ أُرسل له جهازان · يخرج من هاتفه جهاز واحد - يصل هاتفه عند فتح التطبيق أو خلال دقائق");
    // another phone of the team changed something this one did not read yet
    await teamSync(w, second);
    editDevices(second, (list) => [...list, device("a103", "A")]);
    await teamSync(w, second);
    expect(await press(w, main)).toMatchObject({ ok: false, message: "هذا الهاتف لم يستلم بعد كل تغييرات الفريق - أعد الضغط بعد دقيقة" });
    // … or is at work for him
    await teamSync(w, main);
    w.raw.exec(`UPDATE lease SET holder = 'other', until = '2099-01-01T00:00:00.000Z' WHERE name = 'reps'`);
    expect(await press(w, main)).toMatchObject({ ok: false, message: "هاتف آخر من هواتفك يعمل له الآن - أعد الضغط بعد دقيقة" });
    w.raw.exec("UPDATE lease SET until = '2000-01-01T00:00:00.000Z' WHERE name = 'reps'");
    expect((await press(w, main)).message).toBe("✓ أُرسل له جهاز واحد - يصل هاتفه عند فتح التطبيق أو خلال دقائق");
    await settle(w, [main, second], [rep], 2);
    expect(liveIds(rep)).toEqual([...ids("a", 12).slice(1), "a101", "a102", "a103"]);
  });

  it("the reason of a refusal was forgotten (the log keeps his last lines only): one press, and it is said again", async () => {
    const { w, main, rep } = await linked();
    addOnRep(rep, "theirs", { name: "لغيره", kitNumber: "KITB001000", expectedEmail: "b001@demo.test" });
    await settle(w, [main], [rep], 10);
    expect((await textsOf(w, main)).verdict.text).toContain("متطابق");
    write(main, "starnet_rep_sync_log_v1", { entries: [] });
    await teamSync(w, main);
    w.wait(11 * 60_000);
    expect((await textsOf(w, main)).verdict).toMatchObject({ level: "bad", text: "على هاتفه جهاز واحد أضافها هو وليست عندك - اضغط «🔎 قارن وأصلح» لتأخذها" });
    expect(await press(w, main)).toMatchObject({ ok: true, message: "✓ أُخذ منه تغيير واحد" });
    const s = await textsOf(w, main);
    expect(s.verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (12)");
    expect(s.all).toContain("لغيره: الجهاز عندك لمندوب آخر");
    expect(devicesOn(main).some((d) => d.id === "theirs")).toBe(false);
  });

  it("a device he added that got lost here comes back with its sign-in; one the server never got is his phone's to send", async () => {
    const { w, main, rep } = await linked();
    for (const n of [1, 2]) {
      addOnRep(rep, `x${n}`, { name: `جديد ${n}` });
      signIn(w, rep, `x${n}`, `t-x${n}`);
    }
    await repRound(w, rep);
    for (let i = 0; i < 2; i++) await teamRound(w, main);
    // taken - then this phone's list was written again as it was before (an old screen), and nothing of them had been given back to him
    w.raw.exec("DELETE FROM rep_down WHERE kind = 'dev' AND seq > (SELECT MAX(seq) - 2 FROM rep_down WHERE kind = 'dev')");
    main.data.delete("starnet.repLinkDown");
    editDevices(main, (list) => list.filter((d) => !d.id.startsWith("x")));
    for (const n of [1, 2]) main.browsers.delete(`x${n}`);
    await teamSync(w, main);
    // … and the server has nothing of the second one
    const rows = await openAll(w, main, "rep_up", "A");
    w.raw.exec(`DELETE FROM rep_up WHERE k = '${rows.find((r) => r.name === "dev:x2")!.k}'`);
    w.wait(11 * 60_000);
    expect((await textsOf(w, main)).verdict.text).toContain("على هاتفه جهازان أضافها هو وليست عندك");
    expect(await press(w, main)).toMatchObject({ ok: true, message: "✓ أُخذ منه تغيير واحد. على هاتفه جهاز واحد لم يرسلها بعد - تصل حين يفتح تطبيقه" });
    expect(liveIds(main).filter((id) => id.startsWith("x"))).toEqual(["x1"]);
    expect((await textsOf(w, main)).verdict.text).toContain("وأضاف هو جهاز واحد لم يرسلها هاتفه بعد - تصل حين يفتح تطبيقه");
    await settle(w, [main], [rep], 2);
    expect(main.browsers.get("x1")).toBeTruthy();
    // his app looks at what the server holds of his now and then, and sends what is not there
    w.wait(31 * 60_000);
    await settle(w, [main], [rep], 3);
    expect(liveIds(main).filter((id) => id.startsWith("x"))).toEqual(["x1", "x2"]);
    expect((await textsOf(w, main)).verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (14)");
  });

  it("devices the operator deleted for good are not taken again from his phone", async () => {
    const { w, main, rep } = await linked();
    addOnRep(rep, "x1", { name: "جديد 1" });
    await repRound(w, rep);
    await teamRound(w, main);
    await teamRound(w, main);
    expect(liveIds(main, "A")).toContain("x1");
    // his phone sent its list and went off; the operator removes the device, out of the trash too
    editDevices(main, (list) => list.filter((d) => d.id !== "x1"));
    await teamRound(w, main);
    w.wait(11 * 60_000);
    expect((await textsOf(w, main)).all).toContain("أخرجتَها من أجهزته، وتخرج من هاتفه عند اتصاله: جهاز واحد");
    await press(w, main);
    expect(devicesOn(main).some((d) => d.id === "x1")).toBe(false);
    await settle(w, [main], [rep], 2);
    expect(devicesOn(rep).some((d) => d.id === "x1")).toBe(false);
  });

  it("many devices vanished on the operator's phone: the reps keep theirs, he is asked, and «أعدها» puts everything back", async () => {
    const { w, main, code, rep } = await linked(40);
    const second = await joinOffice(w, code, "المسؤول 2");
    await settle(w, [main, second], [rep], 2);
    editDevices(main, (list) => list.slice(0, 5));
    // he opens the sheet before any round looked: the question is there already - and on the card as soon as the team's round noted it
    expect(await sheetOf(w, main, "A")).toMatchObject({ first: "lost", lost: { n: 38, had: 43 } });
    await teamSync(w, main);
    const chip = await w.on(main, async (lib) => repChip((await lib<typeof Team>("repLinkTeam")).repRow("A", []), w.now()).text);
    expect(chip).toContain("أجهزة اختفت من هاتفك أنت");
    await teamRound(w, main);
    const s = await sheetOf(w, main, "A");
    expect(s.first).toBe("lost");
    expect(s.verdict.text).toContain("اختفت من هاتفك هذا 38 جهازًا من 43 دفعة واحدة");
    expect(await press(w, main)).toMatchObject({ ok: false, message: "اختفت من هذا الهاتف 38 جهازًا من 43 دفعة واحدة، فلا يُرسَل منه للمندوبين شيء حتى تقول إن كنت حذفتها" });
    await settle(w, [main, second], [rep], 2);
    expect([liveIds(rep).length, devicesOn(second).length]).toEqual([40, 43]);
    const back = await w.on(main, async (lib) => {
      const storage = (await lib<typeof LinkLib>("deviceLink")).browserLinkStorage();
      return (await lib<typeof Cf>("cfSync")).bringBackHeld(storage, "starnet_demo_accounts_v1");
    });
    expect(back).toMatchObject({ ok: true, n: 38 });
    expect(await press(w, main)).toMatchObject({ ok: true, message: "✓ كل شيء مرسل - لا نقص عند الخادم" });
    expect((await sheetOf(w, main, "A")).verdict.text).toContain("متطابق: الأجهزة نفسها عندك وعلى هاتفه (40)");
    await settle(w, [main, second], [rep], 2);
    expect([devicesOn(main).length, devicesOn(second).length, liveIds(rep).length]).toEqual([43, 43, 40]);
  });

  it("no internet on the operator's phone: said, with what was last known", async () => {
    const { w, main } = await linked();
    main.drop = () => true;
    const s = await sheetOf(w, main, "A");
    expect(s.verdict.level).toBe("ok");
    expect(s.lines.map((l) => l.text).join()).toContain("لا اتصال بالخادم الآن");
  });
});
