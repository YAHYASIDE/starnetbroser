/**
 * 👥 The team's other phones, one line each, for Settings → «👥 جلسات ودردشة الفريق» (his Dec 24 2026 «نعم، الكل على Cloudflare»): who is on
 * the new system and what sign-ins that phone offers, and who still has the older app - the only thing the operator has to do about it.
 */

import type { DocsWho } from "./docsState";
import { ageWords } from "./repDownlink";
import { devicesWord, worstFirst, type SheetLine } from "./repLinkSheet";

export interface TeamPhonesInput {
  /** The phones on the new system, by id (docsState.ts `teamWho`). */
  who: Record<string, DocsWho>;
  /** This phone's own id: it is in `who` too, and what it offers is never read back - it is not one of «the others». */
  me?: string;
  /** The phones of the older link that did not come to it (`teamWaiting`). */
  waiting: { name: string }[];
  /** By id: how many devices' sign-ins it offers, and when the newest was written (cloudSessions.ts `offersByMember`). */
  offers: Record<string, { count: number; at: number }>;
  /** Until when the older way still reaches the waiting phones (null = it is over). */
  oldUntil: number | null;
  now: number;
}

export function teamPhoneLines({ who, me, waiting, offers, oldUntil, now }: TeamPhonesInput): SheetLine[] {
  const here = Object.entries(who)
    .filter(([id]) => id !== me)
    .map(([id, w]): SheetLine => {
      const has = offers[id];
      const sessions = has?.count ? `عنده جلسات ${devicesWord(has.count)} · آخرها ${ageWords(new Date(has.at).toISOString(), new Date(now))}` : "لم يعرض جلسة بعد";
      return { level: "ok", text: `«${w.name?.trim() || "هاتف بلا اسم"}»: ${sessions}` };
    })
    .sort((a, b) => a.text.localeCompare(b.text, "ar"));
  const late = waiting.map(
    (m): SheetLine => ({
      level: "warn",
      text: `«${m.name}»: حدّث تطبيقه وافتحه مرة. ${oldUntil === null ? "لا تصله الدردشة ولا الجلسات قبل ذلك (إن لم يعد يُستعمل فتجاهله)" : `إلى ذلك الحين يصله كل شيء بالطريق القديم، حتى ${dayOf(oldUntil)}`}`,
    }),
  );
  const lines = worstFirst([...late, ...here]);
  return lines.length > 0 ? lines : [{ level: "info", text: "لم يظهر هاتف آخر من الفريق بعد. حدّث التطبيق على هواتف الفريق وافتحه مرة" }];
}

function dayOf(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}
