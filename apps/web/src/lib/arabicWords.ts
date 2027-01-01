/**
 * 📄 The pages of STAR NET by their Arabic names (told to «كلاص», lib/klasKnowledge.ts), and Arabic folded for comparing words.
 * Pure: no phone, no storage.
 */

export interface AppPage {
  route: string;
  label: string;
}

export const APP_PAGES: AppPage[] = [
  { route: "/", label: "الرئيسية" },
  { route: "/clients", label: "الزبائن" },
  { route: "/contacts", label: "ربط جهات الاتصال" },
  { route: "/store", label: "المخزن" },
  { route: "/representatives", label: "المندوبون" },
  { route: "/reports", label: "التقارير" },
  { route: "/reports?add=expense", label: "إضافة مصروف" },
  { route: "/reminders", label: "التذكيرات" },
  { route: "/followups", label: "المتابعات" },
  { route: "/transfers", label: "لقطات التحويل" },
  { route: "/currencies", label: "العملات" },
  { route: "/archive", label: "الأرشيف" },
  { route: "/trash", label: "المحذوفات" },
  { route: "/settings", label: "الإعدادات" },
  { route: "/tools", label: "الأدوات" },
  { route: "/tools#pay", label: "دفعة سريعة" },
  { route: "/tools#today", label: "خطة اليوم" },
  { route: "/tools#promises", label: "وعود الدفع" },
  { route: "/?action=sync", label: "مزامنة الآن" },
  { route: "/?action=recipes", label: "الوصفات" },
  { route: "/?action=add-account", label: "إضافة حساب" },
  { route: "/mailboxes", label: "آخر الأكواد" },
  { route: "/reports#today", label: "تقرير اليوم" },
];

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
