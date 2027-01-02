/**
 * 📥 One round of «لقطات التحويل»: the new WhatsApp pictures are read, compared with the bank's notifications, looked at by Claude when in
 * doubt, and he is told - once for each thing. Every step injected (tested with fakes). Settings are this phone's own (`starnet.waShots`):
 * another phone of the team starts it for its own WhatsApp.
 */

import type { RawBankNotice } from "./bankNotices";
import { addReceipt, compareWithBank, makeJudge, moneyIn, needsLook, readShot, statusNow, tellText, twinIds, type BankView, type ShotText, type UsedElsewhere, type WaReceipt } from "./waReceipts";
import type { ShotFile } from "./waShots";
import { withLook, type LookAnswer } from "./waShotLook";

export const SHOTS_SETTINGS_KEY = "starnet.waShots";

export interface ShotsSettings {
  on: boolean;
  /** Pictures saved before this are only learned from (ISO). */
  startedAt: string;
  /** The last picture read: when it was saved (seconds) and its number. */
  after: number;
  afterId: number;
  /** How many still wait, and how many were read in all. */
  left?: number;
  read?: number;
  lastRound?: string;
  /** The money this phone's own bank notifications spoke in so far. */
  here?: ("CFA" | "MRU")[];
  /** Claude's looks today («yyyy-mm-dd|n»). */
  looks?: string;
  /** A picture that failed: its number and how many times. */
  failed?: { id: number; times: number };
}

/** Read first when he turns it on, to know their numbers and learn how true receipts look. */
export const FIRST_DAYS = 7;
export const LOOKS_A_DAY = 40;
const PER_ROUND = 6;
const LOOKS_A_ROUND = 2;

export function startSettings(now: Date, days = FIRST_DAYS): ShotsSettings {
  return { on: true, startedAt: now.toISOString(), after: Math.floor(now.getTime() / 1000) - days * 86_400, afterId: 0, read: 0 };
}

export function loadShotsSettings(): ShotsSettings | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(SHOTS_SETTINGS_KEY) ?? "null") as ShotsSettings | null;
    return v && typeof v.after === "number" && typeof v.startedAt === "string" ? v : null;
  } catch {
    return null;
  }
}

export function saveShotsSettings(s: ShotsSettings): void {
  try {
    window.localStorage.setItem(SHOTS_SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // the next round reads the same pictures again - none is added twice
  }
}

export interface RoundDeps {
  settings(): ShotsSettings | null;
  saveSettings(s: ShotsSettings): void;
  load(): WaReceipt[];
  save(list: WaReceipt[]): void;
  list(after: number, afterId: number, limit: number): Promise<{ items: ShotFile[]; left: number } | null>;
  read(id: number): Promise<ShotText | "gone" | null>;
  /** `mine`: those waiting on this phone; `all`: with the ones «حسابي» already took. */
  bank(): Promise<{ mine: RawBankNotice[]; all: RawBankNotice[]; readerAt: number }>;
  other(): UsedElsewhere;
  myNumbers(): string[];
  phoneId(): string;
  /** Null = no answer (offline, no key): tried again next round. */
  look?(r: WaReceipt, reasons: string[]): Promise<LookAnswer | null>;
  /** A true one the bank confirmed: kept as an example. */
  learn?(r: WaReceipt): Promise<void>;
  tell(text: string): Promise<void>;
  now(): Date;
}

function senderOf(file: ShotFile): WaReceipt["from"] {
  if (file.from.length === 0) return undefined;
  if (file.from.length > 1) return { name: file.from.slice(0, 3).map((f) => f.name || f.phone).join(" أو ") };
  const { name, phone } = file.from[0]!;
  return { ...(name ? { name } : {}), ...(phone ? { phone } : {}) };
}

/** Reads the new pictures into the list. Returns how many still wait. */
async function takeIn(d: RoundDeps, s: ShotsSettings): Promise<ShotsSettings> {
  const got = await d.list(s.after, s.afterId, PER_ROUND);
  if (!got || (got.items.length === 0 && got.left === (s.left ?? 0))) return s;
  let next = { ...s, left: got.left + got.items.length };
  const found: WaReceipt[] = [];
  for (const file of got.items) {
    const text = await d.read(file.id);
    if (!text) {
      const times = next.failed?.id === file.id ? next.failed.times + 1 : 1;
      if (times < 3) {
        next = { ...next, failed: { id: file.id, times } };
        break; // the same one first next time
      }
    } else if (text !== "gone") {
      const at = new Date(file.added * 1000).toISOString();
      const from = senderOf(file);
      const r = readShot(text, at, d.myNumbers(), { shot: file.id, phone: d.phoneId(), ...(from ? { from } : {}), ...(at < s.startedAt ? { old: true } : {}) });
      if (r) found.push(r);
    }
    const { failed: _f, ...rest } = next;
    next = { ...rest, after: file.added, afterId: file.id, left: Math.max(0, (next.left ?? 1) - 1), read: (next.read ?? 0) + 1 };
  }
  if (found.length) d.save(found.reduce(addReceipt, d.load()));
  return next;
}

function looksToday(s: ShotsSettings, day: string): number {
  const [d, n] = (s.looks ?? "").split("|");
  return d === day ? Number(n) || 0 : 0;
}

/** Returns how many pictures still wait (the caller goes on at once then). */
export async function shotsRound(d: RoundDeps): Promise<number> {
  const before = d.settings();
  if (!before?.on) return 0;
  let s = await takeIn(d, before);

  const bankNow = await d.bank();
  const here = [...new Set([...(s.here ?? []), ...moneyIn(bankNow.mine, d.myNumbers()).flatMap((m) => (m.unit ? [m.unit] : []))])];
  if (here.length !== (s.here ?? []).length) s = { ...s, here };
  const view: BankView = { money: moneyIn(bankNow.all, d.myNumbers()), readerAt: bankNow.readerAt, phone: d.phoneId(), here };
  const compare = (withOld: boolean) => {
    const was = d.load();
    const now = compareWithBank(was, view, d.now().getTime(), withOld);
    if (now.some((r, i) => r !== was[i])) d.save(now);
    for (const [i, r] of now.entries()) if (r.paid?.by === "ref" && !was[i]!.paid) learned.push(r);
  };
  const learned: WaReceipt[] = [];
  compare((before.left ?? 1) > 0 || (s.read ?? 0) !== (before.read ?? 0));

  if (d.look) {
    const day = d.now().toISOString().slice(0, 10);
    let asked = looksToday(s, day);
    const list = d.load();
    const j = makeJudge(list, d.other());
    const now = d.now().getTime();
    const doubtful = list
      .filter((r) => !r.old && r.phone === d.phoneId() && now - Date.parse(r.at) < 48 * 3_600_000)
      .map((r) => ({ r, v: statusNow(r, j, now) }))
      .filter(({ r, v }) => needsLook(r, v))
      .slice(0, Math.min(LOOKS_A_ROUND, Math.max(0, LOOKS_A_DAY - asked)));
    for (const { r, v } of doubtful) {
      const answer = await d.look(r, v.reasons);
      if (!answer) break;
      asked += 1;
      s = { ...s, looks: `${day}|${asked}` };
      // what was filled in is on the receipt as it is stored now (he may have marked it meanwhile)
      d.save(d.load().flatMap((x) => (x.id === r.id ? (withLook(x, answer, d.now()) ?? []) : [x])));
    }
    if (doubtful.length) compare(false);
  }
  if (d.learn) for (const r of learned.slice(-3)) await d.learn(r);

  // told once for each thing it became
  const list = d.load();
  const j = makeJudge(list, d.other());
  const now = d.now().getTime();
  const told = new Map<string, WaReceipt["told"]>();
  const twins = twinIds(list);
  for (const r of list) {
    // the phone that has the picture says it - one notification, not one on every phone of the team
    if (r.old || r.phone !== d.phoneId() || twins.has(r.id)) continue;
    const v = statusNow(r, j, now);
    const text = tellText(r, v);
    if (!text) continue;
    told.set(r.id, v.status);
    await d.tell(text);
  }
  if (told.size) d.save(d.load().map((r) => (told.has(r.id) ? { ...r, told: told.get(r.id) } : r)));
  // his switch may have been turned meanwhile
  const latest = d.settings();
  // nothing new: written once in a while only
  const quiet = s === before && d.now().getTime() - Date.parse(before.lastRound ?? "1970") < 5 * 60_000;
  if (latest && !quiet) d.saveSettings({ ...s, on: latest.on, startedAt: latest.startedAt, ...(latest.startedAt !== before.startedAt ? { after: latest.after, afterId: latest.afterId } : {}), lastRound: d.now().toISOString() });
  return s.failed ? 0 : (s.left ?? 0);
}

