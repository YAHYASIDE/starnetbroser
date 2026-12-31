import type { DeviceReminder } from "@starnet/local-browser-plugin";
import { currentAuthor } from "./authorName";

/**
 * ⏰ «تذكير على الزبون أو الجهاز» (his Dec 28 2026 ask: «تذكير اضيفه على الزبون او الجهاز، احدد تاريخ الذي يظهر فيه
 * التذكير والملاحظة… فوق… يظهر كاشعار على الهاتف ايضا»). His choices: on top of the **home page only**, the **hour picked each
 * time**, and **every operator phone** sees it and rings (never a rep's). From its day on it waits on top of the home page
 * until «✓ تم» (on any phone = done on all) or it is put off.
 *
 * A list of records in its own shared store. Done ones stay as records (who, when). Each phone sets its own alarms from
 * the open ones (lib/reminderAlarms.ts). Pure, plus the small store. The older reminders set inside a device's browser
 * (lib/deviceReminders.ts) stay on the phone that set them.
 */

export type ReminderKind = "client" | "device";

export interface MyReminder {
  id: string;
  kind: ReminderKind;
  /** The customer's / device's id. */
  targetId: string;
  /** Its name when the reminder was written (shown if it is gone since). */
  name: string;
  /** When it rings (ms). */
  at: number;
  note: string;
  createdAt: string;
  /** ✍️ The phone that wrote it. */
  by?: string;
  /** «✓ تم» */
  doneAt?: string;
  doneBy?: string;
  /** 💬 The open conversation it is about (lib/followUps.ts). */
  followId?: string;
}

export const MY_REMINDERS_KEY = "starnet_reminders_v1";
export const MY_REMINDERS_CHANGED = "starnet:my-reminders";
export const MAX_REMINDER_NOTE = 300;
const ID_PREFIX = "mr-";

export const isMyReminder = (id: string): boolean => id.startsWith(ID_PREFIX);

export function loadMyReminders(): MyReminder[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(MY_REMINDERS_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as MyReminder[]).filter((r) => r && typeof r.id === "string" && typeof r.at === "number") : [];
  } catch {
    return [];
  }
}

/** Reads the store fresh, changes it, saves it and tells the open screens. False = the phone's storage refused it. */
export function updateMyReminders(change: (list: MyReminder[]) => MyReminder[]): boolean {
  const before = loadMyReminders();
  const next = change(before);
  if (next === before) return true;
  try {
    window.localStorage.setItem(MY_REMINDERS_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(MY_REMINDERS_CHANGED));
  return true;
}

/** yyyy-mm-dd + hh:mm on this phone's clock → ms; null when one is missing or impossible. */
export function reminderAt(date: string, time: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const at = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  return at.getDate() === Number(d[3]) && at.getHours() === Number(t[1]) ? at.getTime() : null;
}

const two = (n: number) => String(n).padStart(2, "0");

/** ms → the form's date and time. */
export function reminderFields(at: number): { date: string; time: string } {
  const d = new Date(at);
  return { date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` };
}

/** The date `days` from today. */
export function dayFromNow(days: number, now: number): string {
  const d = new Date(now);
  return reminderFields(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime()).date;
}

/** What is missing, or null when it can be saved. */
export function reminderProblem(input: { date: string; time: string; note: string }, now: number): string | null {
  if (!input.date) return "اختر التاريخ";
  if (!input.time) return "اختر الساعة";
  const at = reminderAt(input.date, input.time);
  if (at === null) return "التاريخ أو الساعة غير صحيح";
  if (at <= now) return "هذا الوقت مضى - اختر وقتًا بعد الآن";
  if (!input.note.trim()) return "اكتب الملاحظة";
  return null;
}

function newId(now: number): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 13) : String(Math.floor(Math.random() * 1e9));
  return `${ID_PREFIX}${now}-${random}`;
}

export function addReminder(
  list: MyReminder[],
  input: { kind: ReminderKind; targetId: string; name: string; at: number; note: string; followId?: string },
  now = Date.now(),
  me = currentAuthor(),
): MyReminder[] {
  return [
    ...list,
    {
      id: newId(now),
      kind: input.kind,
      targetId: input.targetId,
      name: input.name.trim(),
      at: input.at,
      note: input.note.trim().slice(0, MAX_REMINDER_NOTE),
      createdAt: new Date(now).toISOString(),
      ...(me ? { by: me } : {}),
      ...(input.followId ? { followId: input.followId } : {}),
    },
  ];
}

export function editReminder(list: MyReminder[], id: string, input: { at: number; note: string }): MyReminder[] {
  return list.map((r) => (r.id === id ? { ...r, at: input.at, note: input.note.trim().slice(0, MAX_REMINDER_NOTE) } : r));
}

export function doneReminder(list: MyReminder[], id: string, now = Date.now(), me = currentAuthor()): MyReminder[] {
  return list.map((r) => (r.id === id && !r.doneAt ? { ...r, doneAt: new Date(now).toISOString(), ...(me ? { doneBy: me } : {}) } : r));
}

/** «↩️ إرجاع»: a «تم» tapped by mistake. */
export function reopenReminder(list: MyReminder[], id: string): MyReminder[] {
  return list.map((r) => {
    if (r.id !== id) return r;
    const { doneAt: _doneAt, doneBy: _doneBy, ...open } = r;
    return open;
  });
}

/** «⏭ غدًا»: tomorrow, at the same hour. */
export function putOffReminder(list: MyReminder[], id: string, now = Date.now()): MyReminder[] {
  return list.map((r) => (r.id === id ? { ...r, at: reminderAt(dayFromNow(1, now), reminderFields(r.at).time) ?? now + 86_400_000 } : r));
}

/** 💬 One conversation has one open reminder: the new one takes the place of the old (`at` null = none any more). */
export function remindFollowUp(list: MyReminder[], input: { kind: ReminderKind; targetId: string; name: string; at: number | null; note: string; followId: string }, now = Date.now()): MyReminder[] {
  const kept = list.filter((r) => r.followId !== input.followId || r.doneAt);
  if (input.at === null) return kept.length === list.length ? list : kept;
  return addReminder(kept, { ...input, at: input.at }, now);
}

export function deleteReminder(list: MyReminder[], id: string): MyReminder[] {
  return list.filter((r) => r.id !== id);
}

/** 🔗 A duplicate device merged into another: its reminders go with it. */
export function moveDeviceReminders(list: MyReminder[], dropId: string, keep: { id: string; name: string }): MyReminder[] {
  if (!list.some((r) => r.kind === "device" && r.targetId === dropId)) return list;
  return list.map((r) => (r.kind === "device" && r.targetId === dropId ? { ...r, targetId: keep.id, name: keep.name } : r));
}

/** The open ones, soonest first. */
export function openReminders(list: MyReminder[]): MyReminder[] {
  return list.filter((r) => !r.doneAt).sort((a, b) => a.at - b.at);
}

export function remindersOf(list: MyReminder[], kind: ReminderKind, targetId: string): { open: MyReminder[]; done: MyReminder[] } {
  const mine = list.filter((r) => r.kind === kind && r.targetId === targetId);
  return { open: openReminders(mine), done: mine.filter((r) => r.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!)) };
}

/** On top of the home page: every open one whose day has come (from the start of its day), the oldest first. */
export function dueReminders(list: MyReminder[], now: number): MyReminder[] {
  const today = new Date(now);
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
  return openReminders(list).filter((r) => r.at < tomorrow);
}

/** As the device's card and «⏰ تذكيراتي» show a reminder (lib/deviceReminders.ts). */
export function asDeviceReminder(r: MyReminder): DeviceReminder {
  return { id: r.id, accountId: r.kind === "device" ? r.targetId : "", device: r.name, at: r.at, note: r.note, fired: false };
}

/** The home page with the due reminders open - where a tap on the notification lands. */
export const DUE_REMINDERS_ROUTE = "/?reminders=1";

export function wantsDueReminders(search: string): boolean {
  return new URLSearchParams(search).get("reminders") === "1";
}

/** Where «فتح» goes: the device on the home page, the customer on the customers' page. */
export function reminderTargetHref(kind: ReminderKind, name: string): string {
  return `${kind === "client" ? "/clients" : "/"}?q=${encodeURIComponent(name)}`;
}

export interface ReminderAlarm {
  id: string;
  at: number;
  /** The notification's title (after «⏰») and text. */
  device: string;
  note: string;
  route: string;
}

/** Android refuses more than a few hundred alarms per app. */
export const MAX_ALARMS = 100;

/** The alarms this phone must hold: the open reminders, soonest first. */
export function reminderAlarms(list: MyReminder[]): ReminderAlarm[] {
  return openReminders(list)
    .slice(0, MAX_ALARMS)
    .map((r) => ({ id: r.id, at: r.at, device: r.name || (r.kind === "client" ? "زبون" : "جهاز"), note: r.note, route: DUE_REMINDERS_ROUTE }));
}
