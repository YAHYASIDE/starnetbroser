import { currentAuthor } from "./authorName";
import { withoutSeen } from "./klasSeen";
import type { MyReminder } from "./myReminders";

/**
 * 💬 «المتابعات» (his Dec 31 2026 ask: «يرد على العملاء… يرد على دعم الفني… يحفظ بيانات الجهاز الذي كنا نرد عنه ويذكرني اين توقفنا وماذا
 * يقترح»): one file per problem that is still open - with Starlink's support or with a customer. What it is about, what we want, the last
 * thing each side said, whose turn it is, the next step. Written by «كلاص» after a reply (lib/klasReply.ts) or by hand on /followups.
 *
 * Its own shared store (backup + the team). Never holds a password, a login code or a card's number ({@link safeWords}). Its reminder is a
 * normal one (lib/myReminders.ts) carrying `followId`, so it shows on top of the home page and rings like the devices' own. Pure + the store.
 */

export type FollowWith = "support" | "customer";
/** Whose move it is; «done» = closed. */
export type FollowTurn = "us" | "them" | "done";

export interface FollowLine {
  at: string;
  who: "us" | "them";
  text: string;
}

export interface FollowUp {
  id: string;
  with: FollowWith;
  deviceId?: string;
  clientId?: string;
  /** The device's or the person's name when it was written (shown if it is gone since). */
  name: string;
  problem: string;
  /** What we want out of it. */
  goal?: string;
  /** The support's own number for it. */
  ticket?: string;
  lastThem?: string;
  lastUs?: string;
  /** «ماذا يقترح»: the next step. */
  next?: string;
  /** A reply ready to be copied. */
  reply?: string;
  turn: FollowTurn;
  /** What was said, the oldest first. */
  log?: FollowLine[];
  createdAt: string;
  updatedAt: string;
  by?: string;
}

export type FollowInput = Partial<Pick<FollowUp, "with" | "deviceId" | "clientId" | "name" | "problem" | "goal" | "ticket" | "lastThem" | "lastUs" | "next" | "reply" | "turn">>;

export const FOLLOW_UPS_KEY = "starnet_followups_v1";
export const FOLLOW_UPS_CHANGED = "starnet:follow-ups";
export const FOLLOW_UPS_ROUTE = "/followups";
const MAX_LOG = 40;
const MAX_TEXT = 1200;

export const WITH_LABELS: Record<FollowWith, string> = { support: "دعم ستارلينك", customer: "زبون" };
export const TURN_LABELS: Record<FollowTurn, string> = { us: "🟠 دورنا", them: "🔵 ننتظر ردهم", done: "✅ انتهت" };

// ---- the store ----

export function loadFollowUps(): FollowUp[] {
  if (typeof window === "undefined") return [];
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(FOLLOW_UPS_KEY) ?? "[]");
    return Array.isArray(v) ? (v as FollowUp[]).filter((f) => f && typeof f.id === "string" && typeof f.problem === "string") : [];
  } catch {
    return [];
  }
}

/** Reads the store fresh, changes it, saves it and tells the open screens. False = the phone's storage refused it. */
export function updateFollowUps(change: (list: FollowUp[]) => FollowUp[]): boolean {
  const before = loadFollowUps();
  const next = change(before);
  if (next === before) return true;
  try {
    window.localStorage.setItem(FOLLOW_UPS_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(FOLLOW_UPS_CHANGED));
  return true;
}

// ---- the words ----

const CARD = /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g;
const LOGIN_CODE = /((?:رمز|كود|\bcode\b|\botp\b|\bpin\b)[^\d\n]{0,24})\d{3}[ -]?\d{1,5}(?!\d)/giu;

/** A bank card's number checks itself (Luhn); a ticket's or an operation's rarely does. */
function isCard(text: string): boolean {
  const d = text.replace(/\D/g, "");
  if (!/^[2-6]/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const x = Number(d[d.length - 1 - i]);
    sum += i % 2 === 0 ? x : x * 2 > 9 ? x * 2 - 9 : x * 2;
  }
  return sum % 10 === 0;
}

/** Fit to be kept and shared with the team: passwords, login codes and card numbers are masked. */
export function safeWords(text: string | undefined): string {
  return withoutSeen((text ?? "").trim()).replace(CARD, (n) => (isCard(n) ? "••••" : n)).replace(LOGIN_CODE, "$1•••").slice(0, MAX_TEXT);
}

// ---- the changes ----

function newId(now: number): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 13) : String(Math.floor(Math.random() * 1e9));
  return `fu-${now}-${random}`;
}

const TEXTS = ["problem", "goal", "ticket", "lastThem", "lastUs", "next", "reply"] as const;

/**
 * Adds one, or changes the one with this id: only the fields given change, an empty text takes the field away. What each side said
 * last goes in its log too, once.
 */
export function saveFollowUp(list: FollowUp[], input: FollowInput & { id?: string }, now = Date.now(), me = currentAuthor()): { list: FollowUp[]; saved: FollowUp } | null {
  const at = new Date(now).toISOString();
  const old = input.id ? list.find((f) => f.id === input.id) : undefined;
  if (input.id && !old) return null;
  const f: FollowUp = old
    ? { ...old }
    : { id: newId(now), with: input.with ?? (input.deviceId ? "support" : "customer"), name: "", problem: "", turn: "us", createdAt: at, updatedAt: at, ...(me ? { by: me } : {}) };
  if (input.with) f.with = input.with;
  if (input.turn) f.turn = input.turn;
  if (input.name?.trim()) f.name = input.name.trim();
  for (const k of ["deviceId", "clientId"] as const) {
    if (input[k] === undefined) continue;
    if (input[k]) f[k] = input[k];
    else delete f[k];
  }
  const log = [...(f.log ?? [])];
  for (const k of TEXTS) {
    if (input[k] === undefined) continue;
    const text = safeWords(input[k]);
    if (k === "problem") {
      if (text) f.problem = text;
      continue;
    }
    if (text && (k === "lastThem" || k === "lastUs")) {
      const who = k === "lastUs" ? "us" : "them";
      if ([...log].reverse().find((l) => l.who === who)?.text !== text) log.push({ at, who, text });
    }
    if (text) f[k] = text;
    else delete f[k];
  }
  if (!f.problem) return null;
  if (log.length) f.log = log.slice(-MAX_LOG);
  f.updatedAt = at;
  return { list: old ? list.map((x) => (x.id === f.id ? f : x)) : [...list, f], saved: f };
}

export const setTurn = (list: FollowUp[], id: string, turn: FollowTurn, now = Date.now()): FollowUp[] =>
  list.map((f) => (f.id === id && f.turn !== turn ? { ...f, turn, updatedAt: new Date(now).toISOString() } : f));

export const deleteFollowUp = (list: FollowUp[], id: string): FollowUp[] => list.filter((f) => f.id !== id);

/** 🔗 A duplicate device merged into another: its files go with it. */
export function moveDeviceFollowUps(list: FollowUp[], dropId: string, keep: { id: string; name: string }): FollowUp[] {
  return list.some((f) => f.deviceId === dropId) ? list.map((f) => (f.deviceId === dropId ? { ...f, deviceId: keep.id, name: keep.name } : f)) : list;
}

// ---- the questions ----

/** Ours to move first, the longest waiting on top; then theirs; the closed ones last, newest first. */
export function sortFollowUps(list: FollowUp[]): FollowUp[] {
  const rank: Record<FollowTurn, number> = { us: 0, them: 1, done: 2 };
  return [...list].sort((a, b) => rank[a.turn] - rank[b.turn] || (a.turn === "done" ? b.updatedAt.localeCompare(a.updatedAt) : a.updatedAt.localeCompare(b.updatedAt)));
}

export const openFollowUps = (list: FollowUp[]): FollowUp[] => sortFollowUps(list.filter((f) => f.turn !== "done"));

/** Its open reminder, the soonest. */
export const reminderOf = (reminders: MyReminder[], followId: string): MyReminder | undefined =>
  reminders.filter((r) => r.followId === followId && !r.doneAt).sort((a, b) => a.at - b.at)[0];

/** What its reminder says: who it is with and the next step. */
export const reminderNote = (f: FollowUp): string => `💬 ${WITH_LABELS[f.with]}: ${f.next || f.goal || f.problem}`.slice(0, 300);

/** Where its reminder is attached: its device, else its customer. */
export const reminderTarget = (f: FollowUp): { kind: "device" | "client"; targetId: string; name: string } =>
  f.deviceId ? { kind: "device", targetId: f.deviceId, name: f.name } : { kind: "client", targetId: f.clientId ?? "", name: f.name };

/** «أين توقفنا» in one line. */
export function whereStopped(f: FollowUp): string {
  if (f.turn === "done") return "انتهت";
  if (f.turn === "them") return f.lastUs ? `آخر ما قلنا: ${f.lastUs}` : "ننتظر ردهم";
  return f.lastThem ? `آخر ما قالوا: ${f.lastThem}` : "لم نرد بعد";
}

export const followUpHref = (id: string): string => `${FOLLOW_UPS_ROUTE}?id=${encodeURIComponent(id)}`;

export function parseFollowUp(search: string): string | null {
  return new URLSearchParams(search).get("id")?.trim() || null;
}
