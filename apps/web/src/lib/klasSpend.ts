/**
 * 💰 What «كلاص» costs him (promised with his Dec 30 2026 «الهاتف كله أولًا»): each step's tokens added up on this phone, today and this month,
 * and a limit for the day he chooses - reached, it stops before the next step. An estimate from the price list; the real bill is Anthropic's.
 */

import { addSpend, NO_SPEND, spendWords, type AgentSpend } from "./agentRefresh";
import { localDay } from "./eveningSummary";

export const KLAS_SPEND_KEY = "starnet.klasSpend";
export const KLAS_LIMIT_KEY = "starnet.klasLimit";
/** $ a day. 0 = no limit. */
export const LIMITS = [1, 2, 5, 10, 0] as const;
const DEFAULT_LIMIT = 2;

/** $ per million tokens of CLAUDE_MODEL: new words, words kept for the next step, words read again, its answer. */
const PRICE = { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 };

export interface StepUsage {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

export function stepCost(u: StepUsage): number {
  return (u.input * PRICE.input + u.cacheWrite * PRICE.cacheWrite + u.cacheRead * PRICE.cacheRead + u.output * PRICE.output) / 1_000_000;
}

export function loadKlasSpend(): AgentSpend {
  try {
    const v = JSON.parse(window.localStorage.getItem(KLAS_SPEND_KEY) ?? "null") as AgentSpend | null;
    return v && typeof v.dayCost === "number" && typeof v.monthCost === "number" ? v : NO_SPEND;
  } catch {
    return NO_SPEND;
  }
}

export function addKlasStep(u: StepUsage, now = new Date()): void {
  try {
    window.localStorage.setItem(KLAS_SPEND_KEY, JSON.stringify(addSpend(loadKlasSpend(), localDay(now), stepCost(u))));
  } catch {
    // storage full: the counter only
  }
}

export function loadKlasLimit(): number {
  try {
    const raw = window.localStorage.getItem(KLAS_LIMIT_KEY);
    const v = raw === null ? DEFAULT_LIMIT : Number(raw);
    return Number.isFinite(v) && v >= 0 ? v : DEFAULT_LIMIT;
  } catch {
    return DEFAULT_LIMIT;
  }
}

export function saveKlasLimit(limit: number): void {
  try {
    window.localStorage.setItem(KLAS_LIMIT_KEY, String(limit));
  } catch {
    // storage full
  }
}

/** Today's money is spent: it does not start another step. */
export function overKlasLimit(now = new Date()): boolean {
  const limit = loadKlasLimit();
  const spend = loadKlasSpend();
  return limit > 0 && spend.day === localDay(now) && spend.dayCost >= limit;
}

export const OVER_LIMIT = "وصل كلاص إلى حد اليوم الذي اخترته. ارفعه من الإعدادات ← 🤖 مساعد Claude، أو أكمل غدًا";

export function klasSpendLine(now = new Date()): string {
  const spend = loadKlasSpend();
  const day = localDay(now);
  return `💰 كلّف كلاص تقريبًا: اليوم ${spendWords(spend.day === day ? spend.dayCost : 0)} · هذا الشهر ${spendWords(spend.month === day.slice(0, 7) ? spend.monthCost : 0)}`;
}
