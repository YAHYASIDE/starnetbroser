/**
 * 🎙️ A spoken (or typed) command matched to a page of STAR NET. Pure: no phone, no storage.
 * Only opens pages and runs the home actions (sync, add account). Money is never touched here.
 */

export interface VoiceTarget {
  route: string;
  label: string;
  /** The words people say for it - matched after `foldArabic`. */
  phrases: string[];
}

export type VoiceCommand = { kind: "open"; route: string; label: string } | { kind: "unknown"; text: string };

export const VOICE_TARGETS: VoiceTarget[] = [
  { route: "/", label: "الرئيسية", phrases: ["الرئيسية", "الصفحة الرئيسية"] },
  { route: "/clients", label: "الزبائن", phrases: ["الزبائن", "زبائن", "العملاء", "عملاء"] },
  { route: "/store", label: "المخزن", phrases: ["المخزن", "مخزن", "المتجر"] },
  { route: "/representatives", label: "المندوبون", phrases: ["المندوبين", "المندوبون", "المندوب", "مندوب"] },
  { route: "/reports", label: "التقارير", phrases: ["التقارير", "تقارير"] },
  { route: "/reports?add=expense", label: "إضافة مصروف", phrases: ["أضف مصروف", "اضف مصروف", "مصروف جديد", "مصروف"] },
  { route: "/reminders", label: "التذكيرات", phrases: ["التذكيرات", "تذكيرات"] },
  { route: "/currencies", label: "العملات", phrases: ["العملات", "عملات", "الصرف"] },
  { route: "/archive", label: "الأرشيف", phrases: ["الأرشيف", "أرشيف"] },
  { route: "/trash", label: "المحذوفات", phrases: ["المحذوفات", "سلة المحذوفات"] },
  { route: "/settings", label: "الإعدادات", phrases: ["الإعدادات", "إعدادات"] },
  { route: "/tools", label: "الأدوات", phrases: ["الأدوات", "أدوات"] },
  { route: "/tools#pay", label: "دفعة سريعة", phrases: ["دفعة سريعة"] },
  { route: "/tools#today", label: "خطة اليوم", phrases: ["خطة اليوم"] },
  { route: "/tools#promises", label: "وعود الدفع", phrases: ["وعود الدفع"] },
  { route: "/?action=sync", label: "مزامنة الآن", phrases: ["مزامنة الآن", "مزامنة", "زامن"] },
  { route: "/?action=recipes", label: "الوصفات", phrases: ["الوصفات", "وصفاتي"] },
  { route: "/?action=add-account", label: "إضافة حساب", phrases: ["إضافة حساب", "أضف حساب", "اضف حساب", "حساب جديد"] },
];

/** Shown when nothing matched: what he can say. */
export const VOICE_EXAMPLES = "افتح الزبائن، المخزن، المندوبين، مزامنة الآن، أضف مصروف";

/**
 * Arabic folded for matching: no diacritics or tatweel, one alef, ى→ي, ة→ه, no punctuation,
 * single spaces, lower case (Latin letters too).
 */
export function foldArabic(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[،؛؟٫٬]/g, " ")
    .replace(/[^؀-ۿa-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const INDEX = VOICE_TARGETS.flatMap((target) => target.phrases.map((phrase) => ({ phrase: foldArabic(phrase), target })));

/** The page a command asks for. The longest matching phrase wins ("مصروف جديد" over "مصروف"). */
export function matchVoiceCommand(text: string): VoiceCommand {
  const folded = ` ${foldArabic(text)} `;
  let best: { length: number; target: VoiceTarget } | null = null;
  if (folded.trim()) {
    for (const { phrase, target } of INDEX) {
      if (folded.includes(` ${phrase} `) && (!best || phrase.length > best.length)) best = { length: phrase.length, target };
    }
  }
  if (best) return { kind: "open", route: best.target.route, label: best.target.label };
  return { kind: "unknown", text: text.trim() };
}
