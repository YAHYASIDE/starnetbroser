/**
 * 🧠 «كلاص»'s own memory, on this phone (his Dec 29 2026 ask: «يتعلم هو أيضًا في ذاكرته الخاصة لكي نستغني عن كلاود»):
 *  - facts he teaches («تذكّر أن…») - read by Claude with every command;
 *  - skills: a command Claude worked out once (which tools, with which words of the command) is kept as a pattern
 *    («كم على {1}» → find_customer {1}). The next command of that shape runs here at once, with no Claude.
 * Phone-only settings keys (`starnet.klas*`): not in the backup, never sent anywhere but in the commands he gives.
 * Pure (load/save aside).
 */

import { foldArabic } from "./voiceCommands";

export const KLAS_FACTS_KEY = "starnet.klasFacts";
export const KLAS_SKILLS_KEY = "starnet.klasSkills";
export const MAX_FACTS = 200;
export const MAX_SKILLS = 300;
const MAX_FACT_LENGTH = 300;

export interface KlasFact {
  id: string;
  text: string;
  at: string;
}

export interface KlasCall {
  tool: string;
  /** Argument values; a string may hold «{1}», «{2}»… - the words taken from the command. */
  args: Record<string, unknown>;
}

export interface KlasSkill {
  /** The folded command with its varying words as {1}, {2}… */
  template: string;
  calls: KlasCall[];
  learnedAt: string;
  /** How many times it ran without Claude. */
  uses: number;
}

/** Folded like the commands, and without his calling name («يا كلاص»). */
export function foldKlas(text: string): string {
  return foldArabic(text)
    .replace(/^(?:يا )?(?:كلاص|كلاس|klas|klass)(?: |$)/, "")
    .trim();
}

/** Words that start an order to do something (write, send, record, remind, prepare…): these go to «كلاص» even when
 * the rest reads like a question («اكتب لسالم أن اشتراكه ينتهي غدًا» is a message, not «من ينتهي غدًا»). */
const ACTION_STARTS = ["اكتب", "ارسل", "ابعث", "راسل", "سجل", "ذكرني", "اضف", "زيد", "تذكر", "اعلم ان", "جهز", "حضر", "اعمل", "قل ل", "بلغ", "نفذ", "احسب", "قارن", "لخص", "رتب"];

export function wantsKlas(text: string): boolean {
  const folded = foldKlas(text).replace(/[ًٌٍَُِّْ]/g, "");
  return ACTION_STARTS.some((w) => folded === w || folded.startsWith(`${w} `) || (w.endsWith(" ل") && folded.startsWith(w)) || folded.startsWith(`${w}ي `) || folded.startsWith(`${w}ه `));
}

// ───────────── facts ─────────────

export function addFact(list: KlasFact[], text: string, now = new Date()): KlasFact[] {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_FACT_LENGTH);
  if (!clean || list.some((f) => f.text === clean)) return list;
  const fact = { id: `f${now.getTime()}${Math.floor(Math.random() * 1000)}`, text: clean, at: now.toISOString() };
  return [...list, fact].slice(-MAX_FACTS);
}

export function forgetFact(list: KlasFact[], id: string): KlasFact[] {
  return list.filter((f) => f.id !== id);
}

// ───────────── skills ─────────────

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A skill from a command and the calls Claude made for it: every string argument found word for word in the command
 * becomes a slot. Null when the calls are not a reusable shape (none, too many, or a slot-free command whose calls carry
 * words the command doesn't have - that answer depended on the conversation).
 */
export function skillFrom(command: string, calls: KlasCall[], now = new Date()): KlasSkill | null {
  const folded = foldKlas(command);
  if (!folded || calls.length === 0 || calls.length > 4) return null;
  const slots: string[] = [];
  const slotOf = (value: string): string | null => {
    const v = foldKlas(value);
    if (!v || v.length < 2 || !(` ${folded} `).includes(` ${v} `)) return null;
    let i = slots.indexOf(v);
    if (i < 0) {
      slots.push(v);
      i = slots.length - 1;
    }
    return `{${i + 1}}`;
  };
  let foreign = false;
  const templCalls: KlasCall[] = calls.map((c): KlasCall => ({
    tool: c.tool,
    args: Object.fromEntries(
      Object.entries(c.args).map(([k, v]) => {
        if (typeof v !== "string") return [k, v];
        const slot = slotOf(v);
        if (slot) return [k, slot];
        if (foldKlas(v) && /[\p{L}]/u.test(v) && k !== "currency" && k !== "method" && k !== "which" && k !== "kind" && k !== "route") foreign = true;
        return [k, v];
      }),
    ),
  }));
  if (foreign || slots.length > 3) return null;
  // longest first, so «محمد الامين» is replaced before «محمد»
  let template = folded;
  slots
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.length - a.s.length)
    .forEach(({ s, i }) => {
      // the last place it is said (the name comes after the question's words: «كم على علي»)
      const padded = ` ${template} `;
      const at = padded.lastIndexOf(` ${s} `);
      template = (padded.slice(0, at) + ` {${i + 1}} ` + padded.slice(at + s.length + 2)).trim();
    });
  // amounts in the command become slots too («دفعة 5000 من {1}» works for any amount) - never the digits of a {1}
  const numbers: string[] = Array.from(template.match(/(?<![{\dnx])\d+(?:x\d+)?(?![\d}])/g) ?? []);
  numbers.forEach((n) => {
    const slot = `{n${numbers.indexOf(n) + 1}}`;
    template = template.replace(new RegExp(`(?<![{\\dnx])${n}(?![\\d}])`), slot);
    templCalls.forEach((c) => {
      for (const [k, v] of Object.entries(c.args)) if (typeof v === "number" && String(v) === n) c.args[k] = slot;
    });
  });
  return { template, calls: templCalls, learnedAt: now.toISOString(), uses: 0 };
}

export function learnSkill(list: KlasSkill[], skill: KlasSkill | null): KlasSkill[] {
  if (!skill) return list;
  return [...list.filter((s) => s.template !== skill.template), skill].slice(-MAX_SKILLS);
}

export function forgetSkill(list: KlasSkill[], template: string): KlasSkill[] {
  return list.filter((s) => s.template !== template);
}

/** The calls of the first skill this command fits, with its words put back; null → ask Claude. */
export function matchSkill(list: KlasSkill[], command: string): { skill: KlasSkill; calls: KlasCall[] } | null {
  const folded = foldKlas(command);
  if (!folded) return null;
  // the most specific (fewest slots, longest) first
  const ordered = [...list].sort((a, b) => (a.template.match(/\{/g)?.length ?? 0) - (b.template.match(/\{/g)?.length ?? 0) || b.template.length - a.template.length);
  for (const skill of ordered) {
    const names: string[] = [];
    const pattern = skill.template
      .split(/(\{n?\d+\})/)
      .map((part) => {
        const m = part.match(/^\{(n?\d+)\}$/);
        if (!m) return esc(part);
        names.push(m[1]!);
        return m[1]!.startsWith("n") ? "(\\d+(?:x\\d+)?)" : "(.+?)";
      })
      .join("");
    const found = folded.match(new RegExp(`^${pattern}$`));
    if (!found) continue;
    const values = new Map(names.map((n, i) => [n, found[i + 1]!]));
    const fill = (v: unknown): unknown => {
      if (typeof v !== "string") return v;
      const whole = v.match(/^\{(n?\d+)\}$/);
      if (whole) {
        const got = values.get(whole[1]!);
        return whole[1]!.startsWith("n") ? Number(got?.replace("x", ".")) : got;
      }
      return v.replace(/\{(n?\d+)\}/g, (_, n: string) => values.get(n) ?? "");
    };
    return { skill, calls: skill.calls.map((c) => ({ tool: c.tool, args: Object.fromEntries(Object.entries(c.args).map(([k, v]) => [k, fill(v)])) })) };
  }
  return null;
}

export function usedSkill(list: KlasSkill[], template: string): KlasSkill[] {
  return list.map((s) => (s.template === template ? { ...s, uses: s.uses + 1 } : s));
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
const isSkill = (v: unknown): v is KlasSkill => !!v && typeof (v as KlasSkill).template === "string" && Array.isArray((v as KlasSkill).calls);

export const loadFacts = () => load(KLAS_FACTS_KEY, isFact);
export const saveFacts = (list: KlasFact[]) => save(KLAS_FACTS_KEY, list);
export const loadSkills = () => load(KLAS_SKILLS_KEY, isSkill);
export const saveSkills = (list: KlasSkill[]) => save(KLAS_SKILLS_KEY, list);
const isWay = (v: unknown): v is KlasWay => !!v && typeof (v as KlasWay).task === "string" && Array.isArray((v as KlasWay).steps);
export const loadWays = () => load(KLAS_WAYS_KEY, isWay);
export const saveWays = (list: KlasWay[]) => save(KLAS_WAYS_KEY, list);
