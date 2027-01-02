/**
 * 🧠 «كلاص»'s own memory, on this phone (his Dec 29 2026 ask: «يتعلم هو أيضًا في ذاكرته الخاصة لكي نستغني عن كلاود»):
 *  - facts he teaches («تذكّر أن…») - read by Claude with every command;
 *  - ways: how a job is done (its presses in order), kept after it did the job.
 * In the backup and on his team's phones (his Jan 2 2027 «لكي لا ينسى كلاص ما علّمته»), never on a rep's. Each is a record by its id, so two phones teaching
 * at once lose nothing. What is about one customer or device is not here: it is a note of theirs (lib/klasNotes.ts). Pure (load/save aside).
 */

import { foldArabic } from "./arabicWords";
import { withoutSeen } from "./klasSeen";

export const KLAS_FACTS_KEY = "starnet_klas_facts_v1";
/** Before Jan 2 2027, on one phone only. */
const OLD_FACTS_KEY = "starnet.klasFacts";
export const MAX_FACTS = 200;
const MAX_FACT_LENGTH = 300;

export interface KlasFact {
  id: string;
  text: string;
  at: string;
}

// ───────────── facts ─────────────

export function addFact(list: KlasFact[], text: string, now = new Date()): KlasFact[] {
  // a secret told by mistake is not kept, nor sent with every next job
  const clean = withoutSeen(text).replace(/\s+/g, " ").trim().slice(0, MAX_FACT_LENGTH);
  if (!clean || list.some((f) => f.text === clean)) return list;
  const fact = { id: `f${now.getTime()}${Math.floor(Math.random() * 1000)}`, text: clean, at: now.toISOString() };
  // full: nothing he taught is dropped alone (factsFull tells him)
  return list.length >= MAX_FACTS ? list : [...list, fact];
}

export const factsFull = (list: KlasFact[]): boolean => list.length >= MAX_FACTS;

/** The short name a fact goes by in a command («#a1b2c»), to change or forget it. */
export const factCode = (f: KlasFact): string => f.id.slice(-5);
export const factByCode = (list: KlasFact[], code: string): KlasFact | undefined => {
  const c = code.replace(/^#/, "").trim();
  return c.length === 5 ? list.find((f) => factCode(f) === c) : undefined;
};

export function forgetFact(list: KlasFact[], id: string): KlasFact[] {
  return list.filter((f) => f.id !== id);
}

// ───────────── ways: how a job is done on STAR NET's pages ─────────────

export const KLAS_WAYS_KEY = "starnet_klas_ways_v1";
const OLD_WAYS_KEY = "starnet.klasWays";
const MOVED_KEY = "starnet.klasMemoryMoved";
export const MAX_WAYS = 60;

/** A job and its presses in order («👆 إضافة زبون»، «✍️ الاسم»…) - never what was typed. Learned after it did the job, or by watching him. */
export interface KlasWay {
  id: string;
  task: string;
  steps: string[];
  at: string;
  /** «شاهدني»: he showed it himself. */
  shown?: boolean;
}

export function addWay(list: KlasWay[], task: string, steps: string[], shown = false, now = new Date()): KlasWay[] {
  const name = task.replace(/\s+/g, " ").trim().slice(0, 80);
  const kept = steps.map((s) => s.replace(/\s+/g, " ").trim().slice(0, 90)).filter(Boolean).slice(0, 40);
  if (!name || kept.length === 0) return list;
  const same = foldArabic(name);
  // what he showed himself is not replaced by what it worked out alone
  if (!shown && list.some((w) => w.shown && foldArabic(w.task) === same)) return list;
  const way: KlasWay = { id: `w${now.getTime()}${Math.floor(Math.random() * 1000)}`, task: name, steps: kept, at: now.toISOString(), ...(shown ? { shown } : {}) };
  return [...list.filter((w) => foldArabic(w.task) !== same), way].slice(-MAX_WAYS);
}

export const forgetWay = (list: KlasWay[], id: string): KlasWay[] => list.filter((w) => w.id !== id);

// ───────────── storage ─────────────

function load<T>(key: string, valid: (v: unknown) => v is T): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(valid) : [];
  } catch {
    return [];
  }
}

function save(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // full storage: the memory stays as it was
    return false;
  }
}

const isFact = (v: unknown): v is KlasFact => !!v && typeof (v as KlasFact).id === "string" && typeof (v as KlasFact).text === "string";


/** What he taught before it was shared comes in once; the old copy stays where it was, unread. */
function moveOld(): void {
  try {
    if (window.localStorage.getItem(MOVED_KEY)) return;
    const join = <T extends { id: string }>(now: T[], old: T[]): T[] => [...old.filter((o) => !now.some((n) => n.id === o.id)), ...now];
    const facts = load(OLD_FACTS_KEY, isFact);
    const ways = load(OLD_WAYS_KEY, isWay);
    const ok = (!facts.length || save(KLAS_FACTS_KEY, join(load(KLAS_FACTS_KEY, isFact), facts))) && (!ways.length || save(KLAS_WAYS_KEY, join(load(KLAS_WAYS_KEY, isWay), ways)));
    if (ok) window.localStorage.setItem(MOVED_KEY, "1");
  } catch {
    // tried again next time
  }
}

export const loadFacts = (): KlasFact[] => {
  moveOld();
  return load(KLAS_FACTS_KEY, isFact);
};
/** Read fresh, changed, saved: what another page or phone taught meanwhile stays. */
export function updateFacts(change: (list: KlasFact[]) => KlasFact[]): KlasFact[] {
  const before = loadFacts();
  const next = change(before);
  return next === before || saveFacts(next) ? next : before;
}
export const saveFacts = (list: KlasFact[]) => save(KLAS_FACTS_KEY, list);
const isWay = (v: unknown): v is KlasWay => !!v && typeof (v as KlasWay).task === "string" && Array.isArray((v as KlasWay).steps);
export const loadWays = (): KlasWay[] => {
  moveOld();
  return load(KLAS_WAYS_KEY, isWay);
};
export function updateWays(change: (list: KlasWay[]) => KlasWay[]): KlasWay[] {
  const before = loadWays();
  const next = change(before);
  return next === before || saveWays(next) ? next : before;
}
export const saveWays = (list: KlasWay[]) => save(KLAS_WAYS_KEY, list);
