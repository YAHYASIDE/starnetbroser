/**
 * 🧠 «كلاص»'s own memory, on this phone (his Dec 29 2026 ask: «يتعلم هو أيضًا في ذاكرته الخاصة لكي نستغني عن كلاود»):
 *  - facts he teaches («تذكّر أن…») - read by Claude with every command;
 *  - ways: how a job is done (its presses in order), kept after it did the job.
 * Phone-only settings keys (`starnet.klas*`): not in the backup, never sent anywhere but in the commands he gives.
 * Pure (load/save aside).
 */

import { foldArabic } from "./arabicWords";
import { withoutSeen } from "./klasSeen";

export const KLAS_FACTS_KEY = "starnet.klasFacts";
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
  return [...list, fact].slice(-MAX_FACTS);
}

export function forgetFact(list: KlasFact[], id: string): KlasFact[] {
  return list.filter((f) => f.id !== id);
}

// ───────────── ways: how a job is done on STAR NET's pages ─────────────

export const KLAS_WAYS_KEY = "starnet.klasWays";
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

function save(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // full storage: the memory stays as it was
  }
}

const isFact = (v: unknown): v is KlasFact => !!v && typeof (v as KlasFact).id === "string" && typeof (v as KlasFact).text === "string";

export const loadFacts = () => load(KLAS_FACTS_KEY, isFact);
export const saveFacts = (list: KlasFact[]) => save(KLAS_FACTS_KEY, list);
const isWay = (v: unknown): v is KlasWay => !!v && typeof (v as KlasWay).task === "string" && Array.isArray((v as KlasWay).steps);
export const loadWays = () => load(KLAS_WAYS_KEY, isWay);
export const saveWays = (list: KlasWay[]) => save(KLAS_WAYS_KEY, list);
