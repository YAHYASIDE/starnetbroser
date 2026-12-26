/**
 * 🔔 «هل من جديد؟» without asking: every answer the team's Worker gives to the round a phone makes anyway (every ~8 seconds) carries four
 * numbers - the last record a rep sent (`u`), the last one given to a rep (`w`), the last document: chat, sessions, warnings (`d`), and the
 * last message of the first version's boxes (`b`). The background jobs ask the server for something only when its number moved. In memory:
 * after a restart the first round brings them again. A rep's phone gets one number the same way, with the round of its link: the last document
 * in his own space.
 */

export interface CfHints {
  u: number;
  w: number;
  d: number;
  b: number;
}

export const CF_HINTS_EVENT = "starnet:cf-hints";

let last: { x: CfHints; at: number } | null = null;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** The numbers of one answer (an older Worker sends none: nothing is noted). Tells the page when one moved. */
export function noteCfHints(raw: unknown, now: number = Date.now()): void {
  const x = raw as Partial<CfHints> | null | undefined;
  if (!x || !isNum(x.u) || !isNum(x.d) || !isNum(x.b)) return;
  const next: CfHints = { u: x.u, w: isNum(x.w) ? x.w : 0, d: x.d, b: x.b };
  const moved = !last || last.x.u !== next.u || last.x.w !== next.w || last.x.d !== next.d || last.x.b !== next.b;
  last = { x: next, at: now };
  if (moved && typeof window !== "undefined") window.dispatchEvent(new Event(CF_HINTS_EVENT));
}

/** The numbers, when they are not older than `maxAgeMs`; null = ask the server. */
export function cfHints(maxAgeMs: number, now: number = Date.now()): CfHints | null {
  return last && now - last.at <= maxAgeMs ? last.x : null;
}

let repDocs: { n: number; at: number } | null = null;

/** (A rep's phone) the last document in his space, as the answer of his link's round told it. */
export function noteRepDocs(n: unknown, now: number = Date.now()): void {
  if (!isNum(n)) return;
  const moved = repDocs?.n !== n;
  repDocs = { n, at: now };
  if (moved && typeof window !== "undefined") window.dispatchEvent(new Event(CF_HINTS_EVENT));
}

export function repDocsHint(maxAgeMs: number, now: number = Date.now()): number | null {
  return repDocs && now - repDocs.at <= maxAgeMs ? repDocs.n : null;
}

/** Tests only. */
export function resetCfHints(): void {
  last = null;
  repDocs = null;
}
