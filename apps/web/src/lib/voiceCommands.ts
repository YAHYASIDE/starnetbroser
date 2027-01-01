/**
 * 🎙️ A spoken (or typed) command matched to a page of STAR NET. Pure: no phone, no storage.
 * Only opens pages, empty forms and the home sheets (sync chooser, add account). Money is never touched here:
 * nothing is saved, sent or paid by a command - he always confirms a preview first (his Dec 28 2026 phase 1).
 */

/** What a command does once he confirms it - shown in the preview, never more than this:
 * page = opens a page; form = opens an empty form he fills and saves himself; sheet = opens a home sheet
 * (the sync chooser, add account) where he picks the next step. */
export type VoiceEffect = "page" | "form" | "sheet" | "show";

/** What a "show" target shows inside the assistant itself (phase 2, his Dec 28 2026 choices) - read on the phone only. */
export type VoiceView = "codes" | "report";

export interface VoiceTarget {
  route: string;
  label: string;
  /** The words people say for it - matched after `foldArabic`. */
  phrases: string[];
  /** Defaults to "page". */
  effect?: VoiceEffect;
  /** For effect "show": what the assistant shows in its own sheet (`route` is then the page with the full list). */
  view?: VoiceView;
}

export type VoiceCommand =
  | { kind: "open"; route: string; label: string; effect: VoiceEffect; view?: VoiceView }
  | { kind: "unknown"; text: string };

export const VOICE_TARGETS: VoiceTarget[] = [
  { route: "/", label: "الرئيسية", phrases: ["الرئيسية", "الصفحة الرئيسية"] },
  { route: "/clients", label: "الزبائن", phrases: ["الزبائن", "زبائن", "العملاء", "عملاء"] },
  { route: "/contacts", label: "ربط جهات الاتصال", phrases: ["ربط جهات الاتصال", "جهات الاتصال", "أرقام الزبائن"] },
  { route: "/store", label: "المخزن", phrases: ["المخزن", "مخزن", "المتجر"] },
  { route: "/representatives", label: "المندوبون", phrases: ["المندوبين", "المندوبون", "المندوب", "مندوب"] },
  { route: "/reports", label: "التقارير", phrases: ["التقارير", "تقارير"] },
  { route: "/reports?add=expense", label: "إضافة مصروف", phrases: ["أضف مصروف", "اضف مصروف", "مصروف جديد", "مصروف"], effect: "form" },
  { route: "/reminders", label: "التذكيرات", phrases: ["التذكيرات", "تذكيرات"] },
  { route: "/followups", label: "المتابعات", phrases: ["المتابعات", "متابعات", "دعم ستارلينك"] },
  { route: "/transfers", label: "لقطات التحويل", phrases: ["لقطات التحويل", "لقطات البنك"] },
  { route: "/currencies", label: "العملات", phrases: ["العملات", "عملات", "الصرف"] },
  { route: "/archive", label: "الأرشيف", phrases: ["الأرشيف", "أرشيف"] },
  { route: "/trash", label: "المحذوفات", phrases: ["المحذوفات", "سلة المحذوفات"] },
  { route: "/settings", label: "الإعدادات", phrases: ["الإعدادات", "إعدادات"] },
  { route: "/tools", label: "الأدوات", phrases: ["الأدوات", "أدوات"] },
  { route: "/tools#pay", label: "دفعة سريعة", phrases: ["دفعة سريعة"], effect: "form" },
  { route: "/tools#today", label: "خطة اليوم", phrases: ["خطة اليوم"] },
  { route: "/tools#promises", label: "وعود الدفع", phrases: ["وعود الدفع"] },
  { route: "/?action=sync", label: "مزامنة الآن", phrases: ["مزامنة الآن", "مزامنة", "زامن"], effect: "sheet" },
  { route: "/?action=recipes", label: "الوصفات", phrases: ["الوصفات", "وصفاتي"], effect: "sheet" },
  { route: "/?action=add-account", label: "إضافة حساب", phrases: ["إضافة حساب", "أضف حساب", "اضف حساب", "حساب جديد"], effect: "form" },
  {
    route: "/mailboxes",
    label: "آخر الأكواد",
    phrases: ["آخر كود", "اخر كود", "آخر الأكواد", "اخر الاكواد", "الأكواد", "الاكواد", "كود التحقق", "رمز التحقق", "الكود"],
    effect: "show",
    view: "codes",
  },
  {
    route: "/reports#today",
    label: "تقرير اليوم",
    phrases: ["تقرير اليوم", "ملخص اليوم", "تقرير الإشراف", "تقرير الاشراف", "كيف اليوم"],
    effect: "show",
    view: "report",
  },
];

/** Shown when nothing matched: what he can say. */
export const VOICE_EXAMPLES = "الزبائن، مزامنة الآن، آخر كود، تقرير اليوم، كم على محمد، كم في الكاش، من ينتهي غدا، أجهزة حسين، افتح محمد، دفعة 5000 من محمد";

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
  if (best) return openCommand(best.target);
  return { kind: "unknown", text: text.trim() };
}

/** The command a target gives (also for a phrase he taught - lib/voiceLearning.ts). */
export function openCommand(target: VoiceTarget): Extract<VoiceCommand, { kind: "open" }> {
  const effect = target.effect ?? "page";
  return target.view ? { kind: "open", route: target.route, label: target.label, effect, view: target.view } : { kind: "open", route: target.route, label: target.label, effect };
}

/** The preview line shown before anything runs: exactly what «✅ نفّذ» will do, and that nothing is saved. */
export function describeVoiceCommand(command: VoiceCommand): string {
  if (command.kind === "unknown") return command.text ? `ما فهمت «${command.text}». قل مثلًا: ${VOICE_EXAMPLES}.` : "لم يصلني أمر.";
  if (command.effect === "form") return `سأفتح «${command.label}» فارغًا. لن يُحفظ أي شيء حتى تكمله أنت وتضغط حفظ.`;
  if (command.effect === "sheet") return `سأفتح «${command.label}» لتختار أنت الخطوة التالية. لن يبدأ شيء وحده.`;
  if (command.effect === "show") return `سأعرض «${command.label}» هنا من بيانات هاتفك. لا يُرسل شيء لأي مكان.`;
  return `سأفتح صفحة «${command.label}».`;
}

/** 🎤 Why listening did not give a command - the phone's answer (lib/localBrowser.ts `listenVoice`) as Arabic.
 * The recognizer is the phone's OWN, on the phone only: no sound ever leaves the phone, so when the phone has
 * no on-device Arabic recognizer it says so plainly and points at typing - it never pretends to listen. */
export const VOICE_PROBLEMS: Record<string, string> = {
  "offline-unavailable":
    "التعرّف على الكلام داخل الهاتف غير متوفر في هذا الهاتف. لا نرسل صوتك لأي خدمة خارجية، فاكتب الأمر أدناه.",
  "language-unavailable":
    "التعرّف على العربية داخل الهاتف غير منزّل في هذا الهاتف. لا نرسل صوتك لأي خدمة خارجية، فاكتب الأمر أدناه.",
  unavailable: "هذا الهاتف لا يدعم التعرّف على الكلام. اكتب الأمر أدناه.",
  permission: "STAR NET يحتاج إذن الميكروفون. اسمح به من إعدادات التطبيق، ثم اضغط «🎤 ابدأ الاستماع».",
  "no-speech": "ما سمعت شيئًا. اضغط «🎤 ابدأ الاستماع» وتكلم.",
  busy: "المساعد يستمع الآن.",
  stopped: "أوقفت الاستماع.",
  "not-android": "الاستماع يعمل في تطبيق أندرويد فقط. اكتب الأمر أدناه.",
  failed: "تعذر التعرّف على الكلام. اكتب الأمر أدناه.",
};

export function voiceProblem(code: string | undefined): string {
  return VOICE_PROBLEMS[code ?? "failed"] ?? VOICE_PROBLEMS.failed!;
}
