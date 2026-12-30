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

/** Words fit to be kept: the passwords it saw or was given are masked. */
export function withoutSeen(text: string): string {
  noteSeenIn(text);
  let out = text;
  for (const s of [...seen].sort((a, b) => b.length - a.length)) out = out.split(s).join("•••");
  return out;
}
