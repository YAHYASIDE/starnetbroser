/**
 * 🧠 The assistant learns his words ON THE PHONE (his Dec 28 2026 choice: «أريد محاكيا أحكي له خارج كلاود وأن يتعلم خارج
 * كلاود، كله بدون كلاود»). No AI service, no network: when a command is not understood the assistant asks «ماذا تقصد؟», he
 * picks the place, and once he confirms it with «✅ نفّذ» the words are remembered for next time. Small slips (one letter
 * missing, added or changed in a longer word) are forgiven. Pure: the memory is passed in and returned.
 *
 * Kept in `starnet.assistantLearned` (a phone setting, not business data: not in the backup, not shared with the team).
 */

import { foldArabic, matchVoiceCommand, openCommand, VOICE_TARGETS, type VoiceCommand, type VoiceTarget } from "./voiceCommands";

/** Folded words he said → the route he chose. */
export type LearnedPhrases = Record<string, string>;

export const LEARNED_KEY = "starnet.assistantLearned";
/** A learned phrase longer than this is not a command (a pasted message): it is not remembered. */
export const MAX_LEARNED_LENGTH = 60;
export const MAX_LEARNED = 200;

function targetOf(route: string): VoiceTarget | undefined {
  return VOICE_TARGETS.find((target) => target.route === route);
}

/** Edit distance, stopping early once it passes `limit`. */
export function editDistance(a: string, b: string, limit = 2): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      row.push(value);
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/** Slips allowed in a word: none below 4 letters (too many short words look alike), one from 4. */
function allowedSlips(word: string): number {
  return word.length >= 4 ? 1 : 0;
}

/** True when every word of the phrase is in the text, each within its allowed slips, in order. */
function looselyContains(textWords: string[], phraseWords: string[]): boolean {
  let at = 0;
  for (const word of phraseWords) {
    let found = false;
    while (at < textWords.length) {
      const candidate = textWords[at++]!;
      if (editDistance(candidate, word, 1) <= allowedSlips(word)) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

/** A command with slips forgiven: the longest phrase whose words all appear (nearly) as said. */
export function matchLoosely(text: string): VoiceCommand {
  const words = foldArabic(text).split(" ").filter(Boolean);
  if (words.length === 0) return { kind: "unknown", text: text.trim() };
  let best: { length: number; target: VoiceTarget } | null = null;
  for (const target of VOICE_TARGETS) {
    for (const phrase of target.phrases) {
      const phraseWords = foldArabic(phrase).split(" ");
      const length = phraseWords.join(" ").length;
      if ((!best || length > best.length) && looselyContains(words, phraseWords)) best = { length, target };
    }
  }
  return best ? openCommand(best.target) : { kind: "unknown", text: text.trim() };
}

/**
 * What the assistant understands, in order: the words he taught it, the built-in phrases, then the built-in phrases with
 * small slips forgiven. Never more than opening a place - the preview and «✅ نفّذ» still come after.
 */
export function understand(text: string, learned: LearnedPhrases): VoiceCommand {
  const exact = understandExactly(text, learned);
  return exact.kind === "open" ? exact : matchLoosely(text);
}

/** His taught words, then the built-in phrases - without guessing slips (the assistant asks its questions in between:
 * «كم على محمد» must not become a page by a slip). */
export function understandExactly(text: string, learned: LearnedPhrases): VoiceCommand {
  const folded = foldArabic(text);
  const taught = folded ? learned[folded] : undefined;
  const target = taught ? targetOf(taught) : undefined;
  if (target) return openCommand(target);
  return matchVoiceCommand(text);
}

/** For «ماذا تقصد؟»: the places closest to what he said (shared letters), best first. */
export function suggestTargets(text: string, count = 3): VoiceTarget[] {
  const letters = new Set(foldArabic(text).replace(/\s/g, ""));
  if (letters.size === 0) return [];
  const scored = VOICE_TARGETS.map((target) => {
    let best = 0;
    for (const phrase of target.phrases) {
      const own = new Set(foldArabic(phrase).replace(/\s/g, ""));
      let shared = 0;
      for (const letter of own) if (letters.has(letter)) shared += 1;
      best = Math.max(best, shared / Math.max(own.size, letters.size));
    }
    return { target, best };
  });
  return scored
    .filter((item) => item.best >= 0.34)
    .sort((a, b) => b.best - a.best)
    .slice(0, count)
    .map((item) => item.target);
}

/** Remembers his words for a place, once he has confirmed it. A long text (a pasted message) or empty words are skipped. */
export function learnPhrase(learned: LearnedPhrases, text: string, route: string): LearnedPhrases {
  const folded = foldArabic(text);
  if (!folded || folded.length > MAX_LEARNED_LENGTH || !targetOf(route)) return learned;
  // Words that already mean this place need no memory.
  const already = understand(text, {});
  if (already.kind === "open" && already.route === route) return learned;
  const next: LearnedPhrases = { ...learned, [folded]: route };
  const keys = Object.keys(next);
  if (keys.length > MAX_LEARNED) for (const key of keys.slice(0, keys.length - MAX_LEARNED)) delete next[key];
  return next;
}

export function forgetPhrase(learned: LearnedPhrases, phrase: string): LearnedPhrases {
  const next = { ...learned };
  delete next[phrase];
  return next;
}

/** What he taught, for the list «🧠 ما تعلّمته»: his words and the place's name. */
export function learnedList(learned: LearnedPhrases): { phrase: string; label: string }[] {
  return Object.entries(learned)
    .map(([phrase, route]) => ({ phrase, label: targetOf(route)?.label ?? "" }))
    .filter((item) => item.label);
}

export function parseLearned(raw: string | null): LearnedPhrases {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const out: LearnedPhrases = {};
    for (const [phrase, route] of Object.entries(value as Record<string, unknown>)) {
      if (typeof route === "string" && targetOf(route)) out[phrase] = route;
    }
    return out;
  } catch {
    return {};
  }
}

export function loadLearned(): LearnedPhrases {
  if (typeof window === "undefined") return {};
  try {
    return parseLearned(window.localStorage.getItem(LEARNED_KEY));
  } catch {
    return {};
  }
}

export function saveLearned(learned: LearnedPhrases): void {
  try {
    window.localStorage.setItem(LEARNED_KEY, JSON.stringify(learned));
  } catch {
    // a convenience only
  }
}
