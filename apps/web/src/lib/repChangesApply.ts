"use client";

import { WrongPasswordError } from "./backupCrypto";
import { loadDemoAccounts, saveDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { replaceWithNew } from "./deviceMerge";
import { loadDeviceNotes, mergeDeviceNotes, saveDeviceNotes } from "./deviceNotes";
import { moveDeviceFollowUps, updateFollowUps } from "./followUps";
import { moveDeviceReminders, updateMyReminders } from "./myReminders";
import { getAccountEntries, loadLedgerStore, saveLedgerStore } from "./ledgerStore";
import { exportAccountSessions, importAccountSessions } from "./localBrowser";
import { loadAllocationStore, saveAllocationStore } from "./paymentAllocationStore";
import { loadPreviousDebts, savePreviousDebts } from "./previousDebt";
import {
  applyRepChangeSet,
  autoInstallPlan,
  changeSetOf,
  describeItems,
  isItemWaiting,
  sessionDeviceIds,
  sessionsFor,
  listRepChangeItems,
  trashedDevicesOfRep,
  ownerReviewView,
  PAIRING_REP,
  readRepChangesFile,
  repChangesFileRep,
  withDecision,
  type RepChangeItem,
  type RepChangesPayload,
  type RepDecisions,
} from "./repChanges";
export { REP_INBOX_EVENT, repInboxCount } from "./repInbox";
import { sendRepCopy } from "./repCopySend";
import { hasDevicesList } from "./repDevices";
import { loadRepDevicesInbox, saveRepDevicesInbox, withDevicesFile } from "./repDevicesInbox";
import { loadRepInbox, saveRepInbox, type RepInboxFile } from "./repInbox";
import { findRepeatedItems, repeatNoticeText } from "./repRepeats";
import { repDeviceCode, repPhoneKey, setRepPhoneKey } from "./repDeviceTransfer";
import { ACCOUNTS_CHANGED_EVENT } from "./repMenuRecords";
import { loadRepresentativeStore } from "./repStore";
import { ACCOUNTS_KEY, LEDGER_KEY, readStores } from "./repWorkspace";
import { isDemoMode } from "./settingsStore";
import { REP_INBOX_ROUTE, tellOwner } from "./appEvents";
import { sendRepText } from "./telegram";

export type ReceiveChangesResult = { ok: true; message: string } | { ok: false; message: string };

async function openFile(text: string, repId: string): Promise<RepChangesPayload> {
  const code = repDeviceCode(repId);
  if (!code) throw new Error("no code");
  return readRepChangesFile(text, code);
}

function waiting(payload: RepChangesPayload, decisions: RepDecisions): RepChangeItem[] {
  // 🗑 a device he deleted counts as not there, and one he approved then deleted is offered again (his Nov 2 2026 report)
  const view = ownerReviewView(readStores());
  const list = view[ACCOUNTS_KEY];
  const live = new Set(Array.isArray(list) ? list.map((a) => String((a as { id?: unknown })?.id ?? "")) : []);
  return listRepChangeItems(payload.changes, view).filter((item) => isItemWaiting(item, decisions, live));
}

/**
 * 📥 A rep's «تسجيلاتي» file on the operator's phone (from the reps bot, or opened with STAR NET):
 * kept, still encrypted, for the operator to review item by item - nothing reaches his devices
 * before he approves it. `fromRepId`: the bot chat it came from (the file must be his).
 */
/** Turns the given items down in the rep's decisions (each part by its own hash), so they are not offered again. */
function markRejected(repId: string, list: RepChangeItem[]): void {
  if (list.length === 0) return;
  const inbox = loadRepInbox();
  const decisions = { ...(inbox.decisions[repId] ?? {}) };
  const at = new Date().toISOString();
  for (const item of list) for (const part of item.parts) decisions[`${part.store}|${part.path}`] = { hash: part.hash, decision: "rejected", at };
  saveRepInbox({ ...inbox, decisions: { ...inbox.decisions, [repId]: decisions } });
}

export async function receiveRepChanges(text: string, fromRepId?: string): Promise<ReceiveChangesResult> {
  const fileRep = repChangesFileRep(text);
  if (!fileRep) return { ok: false, message: "هذا ليس ملف تسجيلات مندوب" };
  // 🔗 «ربط هاتفي» before his first copy: who he is comes from his own bot chat only.
  if (fileRep === PAIRING_REP && !fromRepId) return { ok: false, message: "ربط هاتف المندوب يتم عبر بوت المندوبين فقط" };
  const repId = fileRep === PAIRING_REP ? fromRepId! : fileRep;
  if (fromRepId && fromRepId !== repId) return { ok: false, message: "ملف تسجيلات لمندوب آخر - لم يُقبل" };
  const rep = loadRepresentativeStore()[repId];
  if (!rep) return { ok: false, message: "المندوب صاحب الملف غير موجود عندك" };
  if (!repDeviceCode(repId)) return { ok: false, message: `لا يوجد رمز تطبيق للمندوب ${rep.name}` };
  if (!isDemoMode()) return { ok: false, message: "تسجيلات المندوب تعمل مع بيانات الهاتف فقط" };

  let payload: RepChangesPayload;
  try {
    payload = await openFile(text, repId);
  } catch (err) {
    return { ok: false, message: err instanceof WrongPasswordError ? `رمز ${rep.name} لا يفتح الملف - أرسل له رمزه من جديد` : "تعذّر فتح ملف التسجيلات" };
  }
  // 🔗 His copies are bound to the phone that first linked through his bot chat; a file from any
  // other phone (or an old app without the key, once bound) is refused.
  const bound = repPhoneKey(repId);
  if (bound && payload.phoneKey !== bound) {
    await tellOwner(`🔒 وصل ملف باسم المندوب ${rep.name} من هاتف غير هاتفه المربوط - رُفض. إن غيّر هاتفه فعلاً: «🔄 رمز جديد» ثم يربط هاتفه الجديد.`);
    return { ok: false, message: payload.phoneKey ? "هذا الملف من هاتف غير الهاتف المربوط - رُفض" : "حدّث تطبيقك ثم أعد الإرسال" };
  }
  if (!bound && payload.phoneKey && fromRepId) {
    setRepPhoneKey(repId, payload.phoneKey);
    await tellOwner(`🔗 رُبط هاتف المندوب ${rep.name} - نسخه تُفتح على هاتفه فقط من الآن.`);
    const copy = await sendRepCopy(rep, loadDemoAccounts(demoAccounts));
    await sendRepText(repId, `🔗 رُبط هاتفك ✓ - نسخ أجهزتك تُفتح على هذا الهاتف فقط.${copy.ok && copy.via !== "sync" ? "\n📋 وصلتك نسختك - افتحها." : ""}`);
    if (fileRep === PAIRING_REP) return { ok: true, message: `🔗 رُبط هاتف ${rep.name}` };
  }
  if (fileRep === PAIRING_REP) return { ok: true, message: `هاتف ${rep.name} مربوط من قبل` };

  // 🔑 «أجهزتي وجلساتها» (lib/repDevices.ts): kept apart, never installed by itself - he previews it and confirms
  if (hasDevicesList(payload.devices)) {
    const files = withDevicesFile(loadRepDevicesInbox(), { id: payload.id, repId, sentAt: payload.sentAt, receivedAt: new Date().toISOString(), file: text, count: Object.keys(payload.devices).length });
    if (!saveRepDevicesInbox(files)) return { ok: false, message: "ذاكرة الهاتف ممتلئة - لم يُحفظ ملف الأجهزة" };
    await tellOwner(`🔑 المندوب ${rep.name} أرسل ${Object.keys(payload.devices).length} جهازًا مع جلساتها. راجعها في المندوبون ← تسجيلات المندوبين ← «🔑 الأجهزة والجلسات فقط» - لا يدخل أي زبون ولا عملية.`, REP_INBOX_ROUTE);
    await sendRepText(repId, `🔑 وصلت أجهزتك وجلساتها (${Object.keys(payload.devices).length}) - بانتظار تثبيت المسؤول.`);
    return { ok: true, message: `🔑 وصلت أجهزة ${rep.name} (${Object.keys(payload.devices).length}) - راجعها في تسجيلات المندوبين` };
  }

  const inbox = loadRepInbox();
  const current = inbox.files.find((f) => f.repId === repId);
  if (current && current.sentAt >= payload.sentAt) return { ok: false, message: `هذه تسجيلات ${rep.name} وصلت من قبل` };
  // 🔁 an operation already on the device is not added a second time: turned down by itself, the operator and the rep are told
  const allWaiting = waiting(payload, inbox.decisions[repId] ?? {});
  const liveAccounts = loadDemoAccounts(demoAccounts);
  const ledgerStore = loadLedgerStore();
  const repeats = findRepeatedItems(allWaiting, (payload.changes[LEDGER_KEY]?.set ?? {}) as Record<string, unknown>, (id) => getAccountEntries(ledgerStore, id));
  const repeatKeys = new Set(repeats.map((r) => r.key));
  if (repeats.length > 0) {
    markRejected(repId, allWaiting.filter((i) => repeatKeys.has(i.key)));
    const named = repeats.map((r) => ({ accountName: liveAccounts.find((a) => a.id === r.accountId)?.name || "جهاز", entry: r.entry }));
    await tellOwner(repeatNoticeText(rep.name, named), REP_INBOX_ROUTE);
    await sendRepText(repId, `🔁 ${repeats.length} من العمليات التي أرسلتها مسجلة عندنا من قبل، فلم تُضف مرة ثانية.`);
  }
  const items = allWaiting.filter((i) => !repeatKeys.has(i.key));
  // 🗑️ his devices in the operator's trash: a resend never brings them back - only «↩️ استرجاع» (his Nov 14 2026 report)
  const trashed = trashedDevicesOfRep(loadDemoAccounts(demoAccounts), repId, payload.deviceIds);
  if (trashed.length) {
    const names = trashed.map((d) => d.name).join("، ");
    await tellOwner(`🗑️ للمندوب ${rep.name} ${trashed.length} جهاز في المحذوفات عندك ما زالت في هاتفه: ${names}\nإرساله من جديد لا يعيدها - إن أردتها افتح «المحذوفات» واضغط «↩️ استرجاع».`, "/trash");
  }
  if (items.length === 0) {
    const trashLine = trashed.length ? `\n🗑️ حذف المسؤول عنده: ${trashed.map((d) => d.name).join("، ")} - إعادة الإرسال لا تعيدها، أُبلغ المسؤول ليسترجعها إن أرادها.` : "";
    await sendRepText(repId, `✓ وصلت تسجيلاتك - لا شيء جديد فيها (كل شيء ثُبّت أو رُفض من قبل).${trashLine}`);
    return { ok: true, message: `لا جديد في تسجيلات ${rep.name}${trashed.length ? ` - ${trashed.length} من أجهزته في المحذوفات` : ""}` };
  }
  const entry: RepInboxFile = { id: payload.id, repId, sentAt: payload.sentAt, receivedAt: new Date().toISOString(), file: text, pendingCount: items.length };
  // 🔁 read again: markRejected above (and the awaits) wrote the inbox since - saving the copy from before erased the
  // repeats' rejections, so a repeated payment came back «بانتظار» and could be approved twice (Dec 21 2026 audit)
  const fresh = loadRepInbox();
  if (!saveRepInbox({ ...fresh, files: [...fresh.files.filter((f) => f.repId !== repId), entry] })) {
    return { ok: false, message: "ذاكرة الهاتف ممتلئة - لم تُحفظ تسجيلات المندوب" };
  }
  // 🔑 how many of his devices came with their Starlink session (his Nov 2 2026 report: they arrived signed out)
  const keys = sessionsFor(sessionDeviceIds(payload.changes), payload.sessions);
  const keysLine = keys.withSession.length + keys.without.length > 0 ? `\n🔑 جلسات Starlink في الملف: ${keys.withSession.length} من ${keys.withSession.length + keys.without.length}${keys.without.length ? " - افتح الأجهزة الناقصة وسجّل الدخول فيها ثم أعد الإرسال" : ""}` : "";
  // 🤖 his devices go in by themselves (autoInstallPlan); only what's left (money…) waits for the operator
  const plan = autoInstallPlan(items);
  let autoMessage = "";
  if (plan.approve.length + plan.absorb.length > 0) {
    const auto = await decideRepItems(repId, plan.approve, [], [], { absorbKeys: plan.absorb, auto: true });
    if (auto.ok) {
      autoMessage = auto.message;
      await tellOwner(`🤖 أجهزة المندوب ${rep.name} ثُبّتت تلقائيًا: ${describeItems(items.filter((i) => !plan.wait.includes(i)))}\n${auto.message}`);
    }
  }
  const waitingNow = autoMessage ? plan.wait : items;
  if (waitingNow.length === 0) {
    if (keysLine) await sendRepText(repId, keysLine.trim());
    return { ok: true, message: `🤖 ${rep.name}: ${autoMessage}` };
  }
  const what = describeItems(waitingNow);
  await sendRepText(repId, `📥 وصلت تسجيلاتك (${waitingNow.length}): ${what}${keysLine}\n⏳ بانتظار موافقة المسؤول.`);
  await tellOwner(`📝 المندوب ${rep.name} أرسل ${waitingNow.length} تسجيلاً بانتظار موافقتك: ${what}\nراجعها في التطبيق (المندوبون ← تسجيلات المندوبين).`, REP_INBOX_ROUTE);
  return { ok: true, message: `${autoMessage ? `🤖 ${autoMessage}\n` : ""}📝 وصلت تسجيلات ${rep.name} (${waitingNow.length}) - بانتظار موافقتك` };
}

/**
 * 🤖 Files already waiting (sent before the automatic install, or opened on this phone through the team link): their
 * devices go in now, the same way. Run on the main phone (or one with no team link) only, so two phones never
 * install the same file at once. Returns how many items went in.
 */
export async function autoInstallWaitingRepFiles(): Promise<number> {
  if (!isDemoMode()) return 0;
  const inbox = loadRepInbox();
  let done = 0;
  for (const file of inbox.files) {
    let payload: RepChangesPayload;
    try {
      payload = await openFile(file.file, file.repId);
    } catch {
      continue;
    }
    const plan = autoInstallPlan(waiting(payload, loadRepInbox().decisions[file.repId] ?? {}));
    if (plan.approve.length + plan.absorb.length === 0) continue;
    const r = await decideRepItems(file.repId, plan.approve, [], [], { absorbKeys: plan.absorb, auto: true });
    if (r.ok) done += plan.approve.length + plan.absorb.length;
  }
  return done;
}

// ---- reviewing ----

export interface RepInboxView {
  file: RepInboxFile;
  repName: string;
  items: RepChangeItem[];
  /** Why it couldn't be opened (the rep's code changed…). */
  error?: string;
}

/** Every waiting file, opened, with the items still to decide. */
export async function openRepInbox(): Promise<RepInboxView[]> {
  const inbox = loadRepInbox();
  const reps = loadRepresentativeStore();
  const views: RepInboxView[] = [];
  for (const file of inbox.files) {
    const repName = reps[file.repId]?.name ?? "مندوب";
    try {
      const payload = await openFile(file.file, file.repId);
      views.push({ file, repName, items: waiting(payload, inbox.decisions[file.repId] ?? {}) });
    } catch {
      views.push({ file, repName, items: [], error: "رمز المندوب لا يفتح الملف - أرسل له رمزه من جديد ليعيد الإرسال" });
    }
  }
  return views;
}

/**
 * ✅ / ❌ on some of a rep's items: the approved ones are applied inside his scope (new devices get
 * their Starlink sessions and «📱 أضافه المندوب»), every decision is remembered for that exact
 * version, the rep is told, and he gets a fresh copy - his ⏳ marks clear, rejected ones leave.
 */
export async function decideRepItems(
  repId: string,
  approveKeys: string[],
  rejectKeys: string[],
  linkKeys: string[] = [],
  /** 🤖 `absorbKeys`: his new device the operator already has - not installed; it only lends its Starlink session to
   * the operator's device when that one is signed out (autoInstallPlan). `auto`: installed by itself, not by a tap. */
  options: { absorbKeys?: string[]; auto?: boolean } = {},
): Promise<{ ok: boolean; message: string }> {
  const inbox = loadRepInbox();
  const file = inbox.files.find((f) => f.repId === repId);
  const rep = loadRepresentativeStore()[repId];
  if (!file || !rep) return { ok: false, message: "التسجيلات لم تعد موجودة" };
  let payload: RepChangesPayload;
  try {
    payload = await openFile(file.file, repId);
  } catch {
    return { ok: false, message: "رمز المندوب لا يفتح الملف" };
  }
  const decisions = inbox.decisions[repId] ?? {};
  const items = waiting(payload, decisions);
  // A device the operator already has is never installed a second time.
  const approved = items.filter((i) => approveKeys.includes(i.key) && !i.duplicateOf);
  // «🔗 ربط» (his Oct 26 2026 ask «اجعل الربط يضيف الجديد بدل القديم»): the rep's device is installed in
  // place of the operator's old one - the old one's records move onto it and it goes to the trash.
  const linked = items.filter((i) => linkKeys.includes(i.key) && i.duplicateOf && i.accountId && !approveKeys.includes(i.key));
  const rejected = items.filter((i) => rejectKeys.includes(i.key) && !approved.includes(i) && !linked.includes(i));
  const absorbed = items.filter((i) => (options.absorbKeys ?? []).includes(i.key) && i.duplicateOf && i.accountId && !approved.includes(i) && !linked.includes(i) && !rejected.includes(i));
  if (approved.length === 0 && rejected.length === 0 && linked.length === 0 && absorbed.length === 0) return { ok: false, message: "اختر تسجيلاً أولاً" };

  // 🔑 a device he already has keeps everything; it takes the rep's session only when its own is signed out
  let lentSessions = 0;
  if (absorbed.length > 0) {
    const mineIds = [...new Set(absorbed.map((i) => i.duplicateOf!.accountId))];
    const signedIn = new Set(sessionsFor(mineIds, await exportAccountSessions(mineIds)).withSession);
    const lend: Record<string, Record<string, string>> = {};
    for (const item of absorbed) {
      const mine = item.duplicateOf!.accountId;
      const his = payload.sessions[item.accountId!];
      if (signedIn.has(mine) || !his || lend[mine]) continue;
      lend[mine] = his;
      const mail = payload.sessions[`mail:${item.accountId}`];
      if (mail) lend[`mail:${mine}`] = mail;
    }
    const count = Object.keys(lend).filter((k) => !k.startsWith("mail:")).length;
    if (count > 0 && (await importAccountSessions(lend)).ok) lentSessions = count;
  }

  const installed = [...approved, ...linked];
  let sessionNote = "";
  if (installed.length > 0) {
    // 🗑 a device of his trash approved again is installed fresh in its place (only those leave the trash)
    const revive = new Set(installed.map((i) => i.accountId).filter((id): id is string => Boolean(id)));
    const result = applyRepChangeSet(ownerReviewView(readStores(), revive), changeSetOf(payload.changes, installed), repId);
    try {
      for (const [key, value] of Object.entries(result.stores)) window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      return { ok: false, message: "ذاكرة الهاتف ممتلئة - لم يُثبَّت شيء" };
    }
    // 🔑 the session of every device he approved (new or edited) that came with one - his Nov 2 2026 report
    const sessions: Record<string, Record<string, string>> = {};
    const ids = [...new Set([...result.newDeviceIds, ...installed.map((i) => i.accountId).filter((id): id is string => Boolean(id))])];
    // a device he already had keeps his own session when it has one - the rep's only fills an empty one
    const known = ids.filter((id) => !result.newDeviceIds.includes(id));
    const mine = known.length ? await exportAccountSessions(known) : {};
    const signedInHere = new Set(sessionsFor(known, mine).withSession);
    const { withSession: offered, without } = sessionsFor(ids, payload.sessions);
    const withSession = offered.filter((id) => !signedInHere.has(id));
    for (const id of withSession) {
      sessions[id] = payload.sessions[id]!;
      if (payload.sessions[`mail:${id}`]) sessions[`mail:${id}`] = payload.sessions[`mail:${id}`]!;
    }
    let imported = 0;
    if (Object.keys(sessions).length > 0) imported = (await importAccountSessions(sessions)).ok ? withSession.length : 0;
    sessionNote = ids.length ? `🔑 جلسات Starlink: ${imported + signedInHere.size} من ${ids.length}${signedInHere.size ? ` (${signedInHere.size} بقيت جلستك أنت)` : ""}${without.filter((id) => !signedInHere.has(id)).length ? ` - بلا جلسة في ملفه: ${without.filter((id) => !signedInHere.has(id)).length} (يسجّل الدخول عليها في هاتفه ثم يعيد الإرسال)` : ""}` : "";
  }

  if (linked.length > 0) {
    let accounts = loadDemoAccounts(demoAccounts);
    let ledger = loadLedgerStore();
    let allocations = loadAllocationStore();
    let previousDebts = loadPreviousDebts();
    let notes = loadDeviceNotes();
    const at = new Date().toISOString();
    for (const item of linked) {
      const done = replaceWithNew({ accounts, newId: item.accountId!, oldId: item.duplicateOf!.accountId, repId, ledger, allocations, previousDebts, at });
      if (!done) continue;
      ({ accounts, ledger, allocations, previousDebts } = done);
      notes = mergeDeviceNotes(notes, item.duplicateOf!.accountId, item.accountId!);
      const kept = accounts.find((a) => a.id === item.accountId);
      if (kept) updateMyReminders((list) => moveDeviceReminders(list, item.duplicateOf!.accountId, kept));
      if (kept) updateFollowUps((list) => moveDeviceFollowUps(list, item.duplicateOf!.accountId, kept));
    }
    saveDemoAccounts(accounts);
    saveLedgerStore(ledger);
    saveAllocationStore(allocations);
    savePreviousDebts(previousDebts);
    saveDeviceNotes(notes);
  }

  let nextDecisions = withDecision(decisions, installed, "approved");
  nextDecisions = withDecision(nextDecisions, [...rejected, ...absorbed], "rejected");
  const left = items.length - installed.length - rejected.length - absorbed.length;
  const files = left > 0 ? inbox.files.map((f) => (f.repId === repId ? { ...f, pendingCount: left } : f)) : inbox.files.filter((f) => f.repId !== repId);
  saveRepInbox({ files, decisions: { ...inbox.decisions, [repId]: nextDecisions } });
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));

  // A fresh copy: what he sent is now the operator's (approved) or leaves his phone (rejected).
  const copy = await sendRepCopy(rep, loadDemoAccounts(demoAccounts));
  const lines = [
    approved.length ? `✅ ${options.auto ? "ثُبّت" : "ثبّت المسؤول"}: ${describeItems(approved)}` : "",
    absorbed.length ? `📡 مسجّل عند المسؤول من قبل: ${absorbed.map((i) => i.title).join("، ")}${lentSessions ? ` - أُخذت جلستك (${lentSessions})` : ""}` : "",
    linked.length ? `🔗 ثبّت المسؤول جهازك مكان المسجّل عنده من قبل: ${describeItems(linked)}` : "",
    rejected.length ? `❌ رفض: ${rejected.map((i) => (i.duplicateOf ? `${i.title} (مسجّل عند المسؤول من قبل)` : i.title)).join("، ")}` : "",
    left ? `⏳ ما زال ${left} بانتظار المسؤول` : "",
    copy.ok && copy.via !== "sync" ? "📋 وصلتك نسخة جديدة - افتحها." : "",
  ].filter(Boolean);
  await sendRepText(repId, lines.join("\n"));
  const parts = [
    options.auto && approved.length ? `🤖 ثُبّت تلقائيًا ${approved.length}` : approved.length ? `✓ ثُبّت ${approved.length}` : "",
    absorbed.length ? `📡 موجود عندك من قبل ${absorbed.length}${lentSessions ? ` (🔑 أُخذت جلسته ${lentSessions})` : ""}` : "", linked.length ? `🔗 حلّ محل القديم ${linked.length}` : "", rejected.length ? `رُفض ${rejected.length}` : "", left ? `بقي ${left}` : ""].filter(Boolean);
  return { ok: true, message: `${parts.join(" · ")}${sessionNote ? `\n${sessionNote}` : ""}${copy.ok ? "" : ` - لم تُرسل له نسخة جديدة: ${copy.message}`}` };
}
