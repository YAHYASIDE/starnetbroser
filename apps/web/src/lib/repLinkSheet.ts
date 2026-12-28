/**
 * 🔄 What «🔄 مزامنة» on a rep's card says (his Dec 24 2026 «إصلاح شامل… لتكون دقيقة وبدون البوت»). One answer on top - both phones hold the same
 * devices, or what is missing and what to press - then only the lines that matter now. His screenshot said «لم يصلك منه شيء بعد» about a link that
 * worked: here every number comes from the list the rep's phone itself sends (repLinkUp.ts), never from what was sent to it, and «nothing new»
 * is not told as a fault. Pure: the screens gather the facts (repLinkTeam.ts `repLinkView`, repLinkPhone.ts `phoneLinkView`).
 */

import { ageWords } from "./repDownlink";
import type { PhoneLinkView, PhoneRound } from "./repLinkPhone";
import type { RepLinkView, TeamLinkState } from "./repLinkTeam";
import type { UpList } from "./repLinkUp";
import type { ServerRepInfo } from "./repSyncStore";

/** «wait» = on its way by itself: nothing to press, nothing wrong. */
export type SheetLevel = "bad" | "warn" | "wait" | "ok" | "info";
export interface SheetLine {
  level: SheetLevel;
  text: string;
  /** Opened by a tap: the devices it speaks of. */
  names?: string[];
}
export const SHEET_ICON: Record<SheetLevel, string> = { bad: "❌", warn: "⚠️", wait: "⏳", ok: "✓", info: "ℹ️" };

const ORDER: SheetLevel[] = ["bad", "warn", "wait", "ok", "info"];
export const worstFirst = <T extends { level: SheetLevel }>(lines: T[]): T[] => lines.map((l, n) => ({ l, n })).sort((a, b) => ORDER.indexOf(a.l.level) - ORDER.indexOf(b.l.level) || a.n - b.n).map((x) => x.l);

const DAY = 86_400_000;
/** His phone was here a moment ago: what was just given is on its way, not late. */
const FRESH_MS = 10 * 60_000;

/** «جهاز واحد · جهازان · 3 أجهزة · 12 جهازًا · 100 جهاز». */
export function devicesWord(n: number): string {
  if (n === 1) return "جهاز واحد";
  if (n === 2) return "جهازان";
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? "أجهزة" : r >= 11 ? "جهازًا" : "جهاز"}`;
}

/** «تغيير واحد · تغييران · 3 تغييرات · 12 تغييرًا». */
export function changesWord(n: number): string {
  if (n === 1) return "تغيير واحد";
  if (n === 2) return "تغييران";
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? "تغييرات" : r >= 11 ? "تغييرًا" : "تغيير"}`;
}

/** The devices in his own list on his phone (the ones in its archive apart). */
export const listCount = (list: UpList | null | undefined): number | null => (list?.d ? Object.values(list.d).filter((row) => row[3] !== 1).length : null);

// ---------------------------------------------------------------- the operator's sheet

/** A device that is on the rep's phone and not in the operator's list of his. */
export interface ExtraDevice {
  id: string;
  name?: string;
  /** He added it himself (it stays on his phone) - else the operator gave it once, and it goes. */
  own: boolean;
  /** Why the operator does not have it under his name; none = it did not come in yet. */
  why?: string;
}

type Known = { id: string; name?: string; representativeId?: string; deletedAt?: string | null; archivedAt?: string | null };
/** What the operator knows of each of them: his own list first (the truth now), then what he answered when it came (repSync.ts `refusedDevices`). */
export function extraOf(ids: string[], list: UpList | null, accounts: Known[], refused: ReadonlyMap<string, { name: string; why: string }>, left: readonly string[] = []): ExtraDevice[] {
  if (ids.length === 0) return [];
  const byId = new Map(accounts.map((a) => [a.id, a]));
  // (his phone calls it his own until it reads what the operator gave back: a device taken and deleted since is not one he added - unless he added
  // it again and was refused)
  const ours = new Set(left.filter((id) => !refused.has(id)));
  return ids.map((id) => {
    const a = byId.get(id);
    const no = refused.get(id);
    const why = a ? (a.deletedAt ? "في محذوفاتك" : a.archivedAt ? "في أرشيفك" : "ليس باسمه عندك") : no?.why;
    const name = a?.name || no?.name;
    return { id, own: list?.d[id]?.[2] === 1 && !ours.has(id), ...(name ? { name } : {}), ...(why ? { why } : {}) };
  });
}

export interface RepSheetInput {
  now: Date;
  repName: string;
  /** Cloudflare sync is on, on this phone. */
  cloudflare: boolean;
  /** The server answered when the sheet opened. */
  asked: boolean;
  /** His link's token is on this phone. */
  linked: boolean;
  server: ServerRepInfo | null;
  view: RepLinkView | null;
  team: Pick<TeamLinkState, "error" | "errorAt" | "olderAt" | "lost">;
  /** Devices he added that the server has nothing of, as last asked (none = not asked since his list). */
  notSent?: ReadonlySet<string>;
  /** This phone's build. */
  commit: string;
  /** Devices of his that are in the operator's archive. */
  archivedHere: number;
  extra: ExtraDevice[];
}

export interface RepSheet {
  verdict: SheetLine;
  tiles: { label: string; value: string; level: SheetLevel }[];
  lines: SheetLine[];
  /** What the sheet offers first («update» = his phone is linked, only his app is old; «lost» = did he delete what vanished on this phone?). */
  first: "cloudflare" | "pair" | "update" | "repair" | "lost" | "none";
  /** With «lost»: how many of his devices vanished here, of how many. */
  lost?: { n: number; had: number };
  /** His phone speaks the second version. */
  v2: boolean;
}

/** Something was given to him after his phone last sent its list: the list says nothing about it. */
const afterList = (s: ServerRepInfo, listAt: string | null | undefined) => !listAt || Boolean(s.topAt && listAt < s.topAt);
/** Given to him, and his phone did not take it yet - or did not send its list again since. */
const onItsWay = (s: ServerRepInfo, listAt: string | null | undefined) => s.top > s.got || afterList(s, listAt);

export function repSheet(i: RepSheetInput): RepSheet {
  const { now, repName: name, server, view } = i;
  const age = (iso: string) => ageWords(iso, now);
  const since = (iso: string | null | undefined) => (iso ? now.getTime() - Date.parse(iso) : Infinity);
  const v2 = Boolean(server && !server.revoked && server.v >= 2);
  const seen = server?.seen ?? null;
  const lines: SheetLine[] = [];
  const add = (level: SheetLevel, text: string, names?: string[]) => void lines.push({ level, text, ...(names?.length ? { names } : {}) });
  const out = (verdict: SheetLine, first: RepSheet["first"], tiles: RepSheet["tiles"] = []): RepSheet => ({ verdict, tiles, lines: worstFirst(lines), first, v2 });

  if (!i.cloudflare) return out({ level: "bad", text: "مزامنة Cloudflare غير مفعّلة على هذا الهاتف: الإعدادات ← النسخ ← ☁️" }, "cloudflare");
  if (i.team.olderAt && since(i.team.olderAt) < 30 * 60_000) add("bad", "تطبيق هذا الهاتف أقدم من هاتف آخر عندك - حدّثه. حتى تحدّثه تأخذ الهواتف الأخرى عنه");
  if (i.team.error) add("warn", `هذا الهاتف: ${i.team.error}${i.team.errorAt ? ` (${age(i.team.errorAt)})` : ""}`);
  if (!i.asked) add("warn", "لا اتصال بالخادم الآن - هذا آخر ما عُرف");

  if (!server || server.revoked) {
    if (!server && !i.asked && i.linked) return out({ level: "warn", text: `هاتف ${name} مربوط، وحالته تظهر حين يعود الاتصال` }, "repair");
    return out({ level: "bad", text: server?.revoked ? `ربط ${name} ملغى - اربط هاتفه من جديد` : `هاتف ${name} غير مربوط بعد - رسالة واحدة على واتساب تربطه` }, "pair");
  }
  if (!i.linked) return out({ level: "warn", text: `هاتف ${name} مربوط${seen ? ` (آخر اتصال ${age(seen)})` : ""}، لكن ربطه لم يصل هذا الهاتف بعد - يصل مع مزامنة الفريق، وهواتفك الأخرى تعمل معه` }, "none");
  if (!v2) {
    if (!seen) return out({ level: "bad", text: `هاتف ${name} لم يتصل أبدًا - أرسل له رسالة الربط` }, "pair");
    add("info", `آخر اتصال من هاتفه: ${age(seen)}`);
    return out({ level: "warn", text: `تطبيق ${name} قديم - يحدّثه مرة واحدة، وبعدها تعمل المزامنة الجديدة وحدها` }, "update");
  }

  // ---- his phone speaks this version: what it says it holds, against what he has here
  const gaps = view?.gaps ?? null;
  const report = view?.report ?? null;
  const quiet = since(seen) > DAY;
  const here = view?.mine.length ?? 0;
  const nameOf = new Map((view?.mine ?? []).map((d) => [d.id, d.name]));
  const namesOf = (ids: string[]) => ids.map((id) => nameOf.get(id) ?? i.extra.find((x) => x.id === id)?.name ?? "جهاز");
  const onTheWay = Boolean(view && (view.notGiven > 0 || onItsWay(server, view.listAt)));
  const coming = i.extra.filter((x) => x.own && !x.why);
  const refused = i.extra.filter((x) => x.own && x.why);
  const leaving = i.extra.filter((x) => !x.own);
  const tiles: RepSheet["tiles"] = [
    { label: "عندك", value: String(here), level: "info" },
    { label: "على هاتفه", value: gaps ? String(gaps.there) : "؟", level: !gaps ? "info" : gaps.missing.length > 0 || coming.length > 0 ? "warn" : "ok" },
    { label: "مسجّل الدخول عنده", value: gaps ? String(gaps.signedIn) : "؟", level: gaps && gaps.signedOut.length > 0 ? "warn" : gaps ? "ok" : "info" },
    { label: "آخر اتصال منه", value: seen ? age(seen).replace(/^منذ /, "") : "؟", level: quiet ? "warn" : "ok" },
  ];

  // this phone's own devices are in doubt: nothing it says about his is worth reading before that is settled
  if (i.team.lost)
    return {
      ...out({ level: "bad", text: `اختفت من هاتفك هذا ${devicesWord(i.team.lost.n)} من ${i.team.lost.had} دفعة واحدة - لم يخرج شيء من هواتف المندوبين ولا من الفريق. هل حذفتها أنت؟` }, "lost", tiles),
      lost: i.team.lost,
    };
  if (report?.unread) return out({ level: "bad", text: `رمز هاتف ${name} غير رمزه عندك، فلا يفتح ما ترسله - اربط هاتفه من جديد` }, "pair", tiles);
  if (report?.err) add("warn", `على هاتفه: ${report.err}${report.errAt ? ` (${age(report.errAt)})` : ""}`);
  if (quiet && report?.on === false) add("warn", "المزامنة عنده تتوقف حين يغلق التطبيق - يشغّل «🔔 المزامنة تعمل والتطبيق مغلق» في إعداداته");
  if (refused.length > 0) add("info", `أضافها هو ولم تُقبل: ${devicesWord(refused.length)}`, refused.map((x) => `${x.name ?? "جهاز"}: ${x.why}`));
  if (leaving.length > 0) add("info", `أخرجتَها من أجهزته، وتخرج من هاتفه عند اتصاله: ${devicesWord(leaving.length)}`, leaving.map((x) => `${x.name ?? "جهاز"}${x.why ? `: ${x.why}` : ""}`));
  if (gaps && gaps.signedOut.length > 0) add("info", `بلا تسجيل دخول على هاتفه: ${devicesWord(gaps.signedOut.length)} - ما كان منها مسجّل الدخول عندك تصله جلسته وحدها`, namesOf(gaps.signedOut));
  if (gaps && gaps.archived.length > 0) add("info", `في أرشيف هاتفه: ${devicesWord(gaps.archived.length)} - لا يراها في قائمته`, namesOf(gaps.archived));
  if (report && report.unknown > 0) add("info", `لم تُفحص جلستها على هاتفه بعد: ${devicesWord(report.unknown)} - تُفحص حين يفتح تطبيقه`);
  if (view && view.waitingSessions > 0) add("info", `جلسات منه تنتظر هذا الهاتف: ${view.waitingSessions} - تدخل وحدها`);
  if (report?.kept) add("info", "ما كتبه على هاتفه وحده (ملاحظاته ووعود الدفع وزبائنه) محفوظ مشفّرًا - يعود وحده على هاتف جديد");
  if (i.archivedHere > 0) add("info", `في أرشيفك من أجهزته: ${devicesWord(i.archivedHere)} - لا تصله`);
  if (report && report.app !== i.commit) add("info", `نسخة تطبيقه غير نسختك (${report.app.slice(0, 7)}) - يحدّثه من «تحديث التطبيق»`);

  if (view?.leave) return out({ level: "bad", text: `${devicesWord(view.leave.n)} من ${view.leave.had} ستخرج من هاتف ${name} دفعة واحدة - تنتظر موافقتك` }, "repair", tiles);
  // his phone was here lately: what is on its way arrives by itself
  const soon: SheetLevel = quiet ? "warn" : "wait";
  if (!view || !gaps) return out({ level: soon, text: `هاتف ${name} مربوط، وقائمة أجهزته لم تصل بعد - تصل خلال دقائق من فتح تطبيقه` }, "repair", tiles);

  const late = quiet ? ` - يفتح تطبيقه فيصله (آخر اتصال ${age(seen!)})` : since(seen) < FRESH_MS ? " - يصل خلال دقيقة" : " - يصل عند اتصاله";
  if (gaps.missing.length > 0) {
    if (server.waiting > 0) add("warn", `وصل منه ${changesWord(server.waiting)} ولم يأخذها هاتفك بعد - «🔎 قارن وأصلح» يأخذها الآن`);
    if (onTheWay) return out({ level: soon, text: `في الطريق إلى هاتفه: ${devicesWord(gaps.missing.length)}${late}`, names: namesOf(gaps.missing) }, "repair", tiles);
    return out({ level: "bad", text: `ينقص هاتفه: ${devicesWord(gaps.missing.length)} - اضغط «🔎 قارن وأصلح»`, names: namesOf(gaps.missing) }, "repair", tiles);
  }
  if (gaps.old.length > 0) return out({ level: "bad", text: `على هاتفه بيانات أقدم: ${devicesWord(gaps.old.length)} - اضغط «🔎 قارن وأصلح»`, names: namesOf(gaps.old) }, "repair", tiles);
  if (server.waiting > 0) return out({ level: "warn", text: `وصل منه ${changesWord(server.waiting)} ولم يأخذها هاتفك بعد - اضغط «🔎 قارن وأصلح»` }, "repair", tiles);
  if (coming.length > 0) {
    // his phone sends what he added before its list: ten minutes after the list, with nothing waiting, they are not on their way any more
    const lost = coming.filter((x) => !i.notSent?.has(x.id)).length;
    if (lost > 0 && since(view.listAt) >= FRESH_MS) return out({ level: "bad", text: `على هاتفه ${devicesWord(lost)} أضافها هو وليست عندك - اضغط «🔎 قارن وأصلح» لتأخذها` }, "repair", tiles);
    const how = lost > 0 ? "في الطريق إليك" : "لم يرسلها هاتفه بعد - تصل حين يفتح تطبيقه";
    return out({ level: soon, text: `أجهزتك كلها على هاتفه (${here})، وأضاف هو ${devicesWord(coming.length)} ${how}` }, "repair", tiles);
  }
  if (leaving.length > 0) {
    const goes = quiet ? `حين يفتح تطبيقه (آخر اتصال ${age(seen!)})` : since(seen) < FRESH_MS ? "خلال دقيقة" : "عند اتصاله";
    return out({ level: soon, text: `أجهزتك كلها على هاتفه (${here})، ويخرج منه ${goes}: ${devicesWord(leaving.length)}` }, "repair", tiles);
  }
  if (quiet) return out({ level: "warn", text: `كان متطابقًا عند آخر اتصال (${age(seen!)}) - ما أضافه بعدها يصل حين يفتح تطبيقه` }, "repair", tiles);
  // (he took it all when his phone says so, or when his list - it carries the version of each device - came after it)
  if (view.notGiven > 0 || (server.top > server.got && afterList(server, view.listAt))) return out({ level: "ok", text: `الأجهزة نفسها على الهاتفين (${here}) - وآخر تعديلاتك في الطريق إليه` }, "repair", tiles);
  return out({ level: "ok", text: `متطابق: الأجهزة نفسها عندك وعلى هاتفه (${here})` }, "repair", tiles);
}

// ---------------------------------------------------------------- his card, and all the reps in one place

export interface RepRow {
  linked: boolean;
  server: ServerRepInfo | null;
  list: UpList | null;
  listAt: string | null;
  /** The operator's devices of his (not archived, not deleted). */
  here: string[];
  /** Devices held on his phone until the operator says they may leave it. */
  leave?: number;
  /** Many devices vanished on this phone at once: nothing it says about his is worth reading before he answered. */
  vanished?: boolean;
  /** Devices he added himself that the operator has already answered: they stay on his phone, nothing waits. */
  settled?: ReadonlySet<string>;
  /** … and the ones the server has nothing of yet: only his phone can send them. */
  notSent?: ReadonlySet<string>;
}

/** Device by device, not number against number: 283 here and 283 there can be two different lists. */
function compareRow(r: RepRow, now: Date): { text: string; same: boolean; late: boolean } | null {
  if (!r.server || !r.list?.d) return null;
  if (r.vanished) return { text: "أجهزة اختفت من هاتفك أنت", same: false, late: true };
  if (r.leave) return { text: `${devicesWord(r.leave)} تنتظر موافقتك لتخرج من هاتفه`, same: false, late: true };
  const mine = new Set(r.here);
  const missing = r.here.filter((id) => !r.list!.d[id]).length;
  const extra = Object.entries(r.list.d).filter(([id, row]) => row[3] !== 1 && !mine.has(id) && !r.settled?.has(id));
  const way = onItsWay(r.server, r.listAt);
  if (missing > 0) return { text: `${way ? "في الطريق إليه" : "ينقص هاتفه"} ${devicesWord(missing)}`, same: false, late: !way };
  // added by him, sent long ago, and not here (the sheet says the same)
  const lost = r.server.waiting === 0 && now.getTime() - Date.parse(r.listAt ?? "") >= FRESH_MS && extra.some(([id, row]) => row[2] === 1 && !r.notSent?.has(id));
  if (extra.length > 0) return { text: `عندك ${r.here.length} · عنده ${listCount(r.list)}`, same: false, late: lost };
  return { text: `متطابق ${r.here.length}`, same: true, late: false };
}

/** The chip on his card: from what this phone holds already (no request). */
export function repChip(r: RepRow, now: Date): { text: string; alert: boolean } {
  const s = r.server;
  if (s?.revoked) return { text: "🔗 ربطه ملغى", alert: true };
  if (!s) return r.linked ? { text: "🔄 مزامنة", alert: false } : { text: "🔗 اربط هاتفه", alert: false };
  if (!s.seen) return { text: "🔗 هاتفه لم يتصل بعد", alert: true };
  const age = ageWords(s.seen, now);
  if (s.v < 2) return { text: `📲 تطبيقه قديم · ${age}`, alert: true };
  const quiet = now.getTime() - Date.parse(s.seen) > DAY;
  const got = compareRow(r, now);
  if (!got) return { text: `🔄 مربوط · ${age}`, alert: quiet };
  if (quiet && !got.late) return { text: `⚠️ لم يتصل هاتفه ${age}`, alert: true };
  const alert = got.late;
  return { text: `${alert ? "⚠️" : got.same ? "✓" : "🔄"} ${got.same ? "متطابق" : got.text} · ${age}`, alert };
}

/** 🔔 What needs the operator on this rep's phone, for the list over the cards. Null = nothing (not linked, or stopped by him, is no alarm). */
export function repTrouble(r: RepRow, now: Date): string | null {
  const s = r.server;
  if (!s || s.revoked) return null;
  if (!s.seen) return "هاتفه لم يتصل بعد - أرسل له رسالة الربط";
  const got = s.v < 2 ? null : compareRow(r, now);
  if (got?.late) return got.text;
  if (now.getTime() - Date.parse(s.seen) > DAY) return `لم يتصل هاتفه ${ageWords(s.seen, now)}`;
  return s.v < 2 ? "تطبيقه قديم - أرسل له رابط التحديث" : null;
}

/** 🤝 «حالة مزامنة المندوبين»: one line per rep, the worst first. */
export function repsLines(rows: (RepRow & { name: string })[], now: Date): SheetLine[] {
  const lines: SheetLine[] = [];
  let unlinked = 0;
  for (const r of rows) {
    const s = r.server;
    const say = (level: SheetLevel, text: string) => void lines.push({ level, text: `${r.name}: ${text}` });
    if (!s && !r.linked) unlinked += 1;
    else if (!s) say("info", "مربوط");
    else if (s.revoked) say("info", "ربطه ملغى");
    else if (!s.seen) say("bad", "هاتفه لم يتصل بعد - أرسل له رسالة الربط");
    else {
      const age = `آخر اتصال ${ageWords(s.seen, now)}${s.waiting > 0 ? ` · ينتظر هاتفك منه ${changesWord(s.waiting)}` : ""}`;
      const quiet = now.getTime() - Date.parse(s.seen) > DAY;
      const got = compareRow(r, now);
      if (s.v < 2) say("warn", `تطبيقه قديم - يحدّثه مرة واحدة · ${age}`);
      else if (!got) say(quiet ? "warn" : "wait", `قائمته لم تصل بعد · ${age}`);
      else say(got.late ? "bad" : quiet ? "warn" : !got.same || s.waiting > 0 ? "wait" : "ok", `${got.text} · ${age}`);
    }
  }
  const sorted = worstFirst(lines);
  // starts with words, not a digit (a leading number jumps to the wrong side in Arabic text)
  if (unlinked > 0) sorted.push({ level: "info", text: `هواتفهم غير مربوطة: ${unlinked === 1 ? "مندوب واحد" : unlinked === 2 ? "مندوبان" : unlinked <= 10 ? `${unlinked} مندوبين` : `${unlinked} مندوبًا`} - اضغط «🔗 اربط هاتفه» على بطاقته` });
  return sorted;
}

// ---------------------------------------------------------------- the rep's own phone

/** The rep's line about his link, and what is worth telling him under it. */
export function phonePanel(v: PhoneLinkView, now: Date): { verdict: SheetLine; lines: SheetLine[]; pair: boolean } {
  const lines: SheetLine[] = [];
  const last = v.lastOkAt ? ageWords(v.lastOkAt, now) : null;
  // (no server names on his screen)
  const what = v.error?.startsWith("لا اتصال") ? "لا اتصال بالإنترنت" : v.error;
  const error = what ? `${what}${v.errorAt ? ` (${ageWords(v.errorAt, now)})` : ""}` : null;
  if (!v.linked) return { verdict: { level: "bad", text: "هاتفك غير مربوط بالمسؤول - الصق كود الربط الذي أرسله لك" }, lines, pair: true };
  if (v.stopped) return { verdict: { level: "bad", text: v.stopped }, lines, pair: true };
  if (!v.listed) {
    if (error) lines.push({ level: "warn", text: `${error} - يُعاد وحده` });
    // (an operator whose app is not updated yet: the first version of the link goes on meanwhile)
    return v.devices > 0
      ? { verdict: { level: "wait", text: "تعمل المزامنة القديمة حتى يحدّث المسؤول تطبيقه" }, lines, pair: false }
      : { verdict: { level: "wait", text: "هاتفك مربوط - يستلم أجهزتك من المسؤول…" }, lines, pair: false };
  }
  if (v.wrongCode) return { verdict: { level: "bad", text: "رمز هاتفك ليس رمزك عند المسؤول - اطلب منه رسالة ربط جديدة" }, lines, pair: true };
  if (v.waiting > 0) lines.push({ level: "wait", text: `ينتظر الإرسال: ${changesWord(v.waiting)}` });
  for (const r of v.refused) lines.push({ level: "warn", text: `لم يقبل المسؤول «${r.name}»: ${r.why}` });
  if (v.signedOut.length > 0) lines.push({ level: "info", text: `بلا تسجيل دخول على هاتفك: ${devicesWord(v.signedOut.length)}`, names: v.signedOut });
  if (v.left > 0) lines.push({ level: "info", text: `تُقرأ جلسات أجهزتك: بقي ${v.left}` });
  if (error) return { verdict: { level: "warn", text: `${error} - يُعاد وحده${last ? `. آخر مزامنة ${last}` : ""}` }, lines, pair: false };
  if (v.waiting > 0) return { verdict: { level: "wait", text: "ما أضفته في الطريق إلى المسؤول" }, lines, pair: false };
  // (sent is not arrived: nobody took it yet)
  if (v.unanswered > 0) return { verdict: { level: "wait", text: `أُرسل ما أضفته (${devicesWord(v.unanswered)}) - يصل المسؤول حين يفتح تطبيقه` }, lines, pair: false };
  return { verdict: { level: "ok", text: `متطابق مع المسؤول: ${devicesWord(v.devices)}${last ? ` · ${last}` : ""}` }, lines, pair: false };
}

/** 🏠 The one line on his home page. Null = the red banner over it says it already (a link that stopped). */
export function homeSyncLine(v: PhoneLinkView, now: Date): SheetLine | null {
  if (!v.linked) return { level: "bad", text: "هاتفك غير مربوط بالمسؤول - اضغط هنا لتربطه" };
  if (v.stopped || v.wrongCode) return null;
  const { verdict } = phonePanel(v, now);
  // (what he has to do something about first: a refused device never arrives by itself)
  if (v.refused.length > 0 && verdict.level !== "warn") return { level: "warn", text: `لم يُقبل مما أضفته: ${devicesWord(v.refused.length)} - اضغط لترى السبب` };
  if (verdict.level !== "ok") return v.waiting > 0 && verdict.level === "wait" ? { level: "wait", text: `في الطريق إلى المسؤول: ${changesWord(v.waiting)}` } : verdict;
  return { level: "ok", text: `كل شيء وصل المسؤول${v.lastOkAt ? ` · ${ageWords(v.lastOkAt, now)}` : ""}` };
}

/** «🔄 زامن الآن» on his phone: what it did. */
export function phoneRoundText(r: PhoneRound): string {
  if (r.error) return `⚠️ ${r.error}`;
  if (r.skipped === "no-link") return "هاتفك غير مربوط - الصق كود الربط الذي أرسله لك المسؤول";
  if (!r.v2) return "✓ هاتفك مربوط - أجهزتك تصل حين يفتح المسؤول تطبيقه";
  if (r.sent > 0) return `✓ أُرسل ${changesWord(r.sent)}${r.changed ? "، ووصلك الجديد من المسؤول" : ""}`;
  return r.changed ? "✓ وصلك الجديد من المسؤول" : "✓ لا جديد - كل شيء متطابق";
}
