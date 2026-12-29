/**
 * 🧠 What a command asks for, understood ON THE PHONE without any AI (his Dec 29 2026 choices: search by name, money
 * questions, device questions, and preparing a payment - «بدون ذكاء اصطناعي»). Plain word patterns, with Hassaniya
 * words («شحال»، «منهو»، «اعل»…) and Arabic or Indian digits. Pure: what is said → an intent; the answers come from the
 * records (lib/assistantAnswers.ts) and nothing is saved by a command - a payment only opens its form, filled.
 */

import { foldArabic } from "./voiceCommands";

export type AssistantCurrency = "MRU" | "USD" | "SIFA";

export type DeviceQuestion = "today" | "tomorrow" | "week" | "expired" | "stopped" | "signedOut" | "restricted";

export type AssistantIntent =
  | { kind: "till" }
  | { kind: "todayIn" }
  | { kind: "debtors" }
  | { kind: "owe"; name: string }
  | { kind: "devices"; which: DeviceQuestion }
  | { kind: "repDevices"; name: string }
  | { kind: "payment"; amount: number; currency?: AssistantCurrency; name: string }
  | { kind: "find"; name: string };

/** Folded like the commands, plus the Hassaniya letters (گ ڭ → ق، ڤ → ف) and every digit as 0-9. */
export function foldCommand(text: string): string {
  const digits = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[گڭ]/g, "ق")
    .replace(/ڤ/g, "ف")
    // 5,000 / 5.000 / 5 000 → 5000 (a thousands mark between digits)
    .replace(/(\d)[,.٬ ](?=\d{3}(?!\d))/g, "$1")
    // 2.5 keeps its point through the folding (which drops punctuation) as «x»
    .replace(/(\d)[.٫](\d)/g, "$1x$2");
  return foldArabic(digits);
}

/** One of these words, as a whole word (JS `\b` is ASCII-only, so Arabic needs spaces or the text's edges). */
function words(list: string): string {
  return `(?:^| )(?:${list})(?= |$)`;
}
const has = (folded: string, list: string) => new RegExp(words(list)).test(folded);

/** The currency a word names, as the app's code. */
const CURRENCY_WORDS: [string, AssistantCurrency][] = [
  ["اوقيه|اواق|الاوقيه|اوقيات|بالاوقيه|mru|um", "MRU"],
  ["دولار|دولارات|الدولار|بالدولار|usd", "USD"],
  ["سيفا|سيفه|بالسيفا|cfa|xof", "SIFA"],
];
const ALL_CURRENCY_WORDS = CURRENCY_WORDS.map(([list]) => list).join("|");

function currencyIn(folded: string): AssistantCurrency | undefined {
  for (const [list, code] of CURRENCY_WORDS) if (has(folded, list)) return code;
  return undefined;
}

/** The first amount said: digits, times a thousand / a million when the word follows («5 الاف»، «2 مليون»), or «الف»/«الفين». */
export function amountIn(folded: string): number | undefined {
  const m = folded.match(/(\d+(?:x\d+)?)(?: ?(الف|الاف|مليون|ملايين|k)(?= |$))?/);
  if (m) {
    const base = Number(m[1]!.replace("x", "."));
    const unit = m[2];
    const factor = !unit ? 1 : unit === "مليون" || unit === "ملايين" ? 1_000_000 : 1000;
    return Number.isFinite(base) && base > 0 ? base * factor : undefined;
  }
  if (has(folded, "الفين")) return 2000;
  if (has(folded, "الف")) return 1000;
  return undefined;
}

/** The text without these words (whole words only). */
function without(folded: string, list: string): string {
  return ` ${folded} `
    .replace(new RegExp(` (?:${list})(?= )`, "g"), " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FILLER =
  "من|عن|ل|الي|الى|يا|الزبون|زبون|العميل|المندوب|مندوب|الجهاز|جهاز|حساب|افتح|روح|وين|اين|فين|ابحث|دور|اعطني|عطني|بغيت|نبغي|اريد|ابغي|هو|هي|ذاك|ذيك|الان|دابا|اليوم|لي|شوف|اعرض|اظهر|ورني|وريني|عرض";
// Never «على»: folded it is «علي», a name (Ali).

/** The name left once the question's words, the filler and the digits are taken out. */
function cleanName(text: string): string {
  return without(text.replace(/\d+(?:x\d+)?/g, " "), FILLER);
}

/** The intent of a command, or null when it asks for none of these (then the page commands and «ماذا تقصد؟» apply). */
export function parseIntent(text: string): AssistantIntent | null {
  const f = foldCommand(text);
  if (!f) return null;

  // 💵 a payment to prepare: an amount AND a pay word («دفعه 5000 من محمد»، «محمد دفع 5000»، «استلمت 5 الاف من علي»)
  const PAY = "دفعه|دفع|دفعت|يدفع|سدد|تسديد|استلمت|استلام|قبضت|اقبض|خلص|خلصني|وصلني|تحصيل|سجل دفعه";
  const amount = amountIn(f);
  if (amount && has(f, PAY)) {
    const name = cleanName(without(f, `${PAY}|الف|الاف|مليون|ملايين|k|${ALL_CURRENCY_WORDS}`));
    if (name) return { kind: "payment", amount, currency: currencyIn(f), name };
  }

  const HOW_MUCH = "كم|شحال|قداش|بكم|اشحال";
  // 🏦 the till
  if (has(f, "الكاش|كاش|الصندوق|الخزنه|الخزينه|السيوله|فلوسي") || /(?:^| )(?:كم|شحال) (?:عندي|معي)(?= |$)/.test(f)) {
    return { kind: "till" };
  }

  // 📥 what came in today
  if (has(f, "دخل|تحصل|حصلت|جمعت|المداخيل|المدخول|قبضت|تحصيل|دخلت") && has(f, "اليوم|ليوم|النهار|لنهار")) return { kind: "todayIn" };

  // 💳 how much X owes («كم على محمد»، «شحال اعل محمد»، «دين محمد»، «رصيد محمد»)
  const owe = f.match(new RegExp(`(?:^| )(?:${HOW_MUCH}) (?:باقي )?(?:علي|على|اعل|اعلي|عند|عليه|عليها|لي عند|لنا عند) (.+)$`));
  if (owe) {
    const name = cleanName(owe[1]!);
    if (name) return { kind: "owe", name };
  }
  const oweWord = f.match(/(?:^| )(?:دين|ديون|رصيد|باقي|حساب) (.+)$/);
  if (oweWord && !has(f, "المدينين|المديونين|الزبائن|الكل")) {
    const name = cleanName(oweWord[1]!);
    if (name) return { kind: "owe", name };
  }

  // ⏳ who owes
  if (has(f, "المدينين|المديونين|المدينون|الديون|ديون|عليهم|الديانه|الدين")) return { kind: "debtors" };

  // 📡 device questions
  const renew = has(f, "ينتهي|تنتهي|ينتهوا|ينتهون|يتجدد|تتجدد|يتجددون|تجديد|التجديد|التجديدات|تجديدات|تخلص|يخلص|يكمل|ينقطع|يقطع");
  if (renew && has(f, "اليوم|ليوم")) return { kind: "devices", which: "today" };
  if (renew && has(f, "غدا|غدوه|بكره|بكرا|غدوا|الغد|غد")) return { kind: "devices", which: "tomorrow" };
  if (renew && has(f, "الاسبوع|اسبوع|السمانه|السيمانه")) return { kind: "devices", which: "week" };
  if (has(f, "المنتهيه|منتهيه|انتهت|المتاخره|متاخره|فاتت|المنتهي|منتهي")) return { kind: "devices", which: "expired" };
  if (has(f, "الموقوفه|موقوفه|الموقفه|متوقفه|المتوقفه|موقوف|الموقوف|موقف")) return { kind: "devices", which: "stopped" };
  if (has(f, "خرج|خرجت|الخارجه|خارجه|خرجوا|طلع|طلعت") || f.includes("تسجيل الدخول") || f.includes("سجل الدخول")) {
    return { kind: "devices", which: "signedOut" };
  }
  if (has(f, "مقيده|المقيده|مقيد|المقيد|محظوره|الحظر")) return { kind: "devices", which: "restricted" };
  if (renew) return { kind: "devices", which: "week" };

  // 👥 a rep's devices («اجهزه حسين»، «اجهزة المندوب علي»)
  const rep = f.match(/^(?:.* )?(?:اجهزه|اجهزت|جهازات|اجهزة) (.+)$/);
  if (rep) {
    const name = cleanName(rep[1]!);
    if (name) return { kind: "repDevices", name };
  }

  // 🔎 open someone / something by name («افتح محمد»، «وين جهاز النخيل»، «ابحث عن 0012»)
  const find = f.match(/^(?:افتح|روح|وين|اين|فين|ابحث|دور|اظهر|اعرض|عرض|ورني|وريني|شوف|اعطني|عطني) (.+)$/);
  if (find) {
    const name = without(find[1]!, "عن|ل|الي|الى|الزبون|زبون|العميل|المندوب|مندوب|الجهاز|جهاز|حساب|لي");
    if (name) return { kind: "find", name };
  }
  return null;
}
