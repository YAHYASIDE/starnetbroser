/**
 * 🔑 The passwords «كلاص» saw while working (his Dec 30 2026 «ومعها كلمات سر الأجهزة»), in this page's memory only: they are masked in everything
 * that stays on the phone - the kept conversation, «ما فعله كلاص», what it learned.
 */

const seen = new Set<string>();
const AFTER_LABEL = /(?:كلمة (?:ال)?(?:سر|مرور)|رمز|كود|password|passcode)[^\n«:：=]{0,24}[:：=«]+\s*«?([^\s«»[\]]{4,60})/giu;

export function noteSeen(value: string | undefined): void {
  const v = value?.trim();
  if (v && v.length > 3 && v !== "•••") seen.add(v);
}

/** Notes what stands after «كلمة المرور:», «كود الواي فاي = …» in a screen's words. */
export function noteSeenIn(text: string): void {
  for (const m of text.matchAll(AFTER_LABEL)) if (/[A-Za-z0-9]/.test(m[1]!)) noteSeen(m[1]);
}

/** Secrets known by their shape, whoever wrote them: an API key, a bot's token, a signed token, a card's number. */
const SHAPES = [/\bsk-[A-Za-z0-9_-]{8,}/g, /\b\d{6,12}:[A-Za-z0-9_-]{30,}/g, /\bAIza[A-Za-z0-9_-]{20,}/g, /\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g];
const CARD = /\b\d(?:[ -]?\d){12,18}\b/g;

function isCard(text: string): boolean {
  const d = text.replace(/\D/g, "");
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const n = Number(d[d.length - 1 - i]);
    sum += i % 2 ? (n > 4 ? n * 2 - 9 : n * 2) : n;
  }
  return d.length >= 13 && d.length <= 19 && sum % 10 === 0;
}

/** Words fit to be kept: the passwords it saw or was given are masked, and what has the shape of a secret. */
export function withoutSeen(text: string): string {
  noteSeenIn(text);
  let out = text;
  for (const shape of SHAPES) out = out.replace(shape, "•••");
  out = out.replace(CARD, (m) => (isCard(m) ? "•••" : m));
  for (const s of [...seen].sort((a, b) => b.length - a.length)) out = out.split(s).join("•••");
  return out;
}
