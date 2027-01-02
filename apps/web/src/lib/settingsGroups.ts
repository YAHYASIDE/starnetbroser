/**
 * الإعدادات in colored groups: the page opens on a grid of shortcuts and shows one group at a
 * time. Pure - which group a link like "/settings#backup" opens, and the remembered choice.
 */

export type SettingsGroupId = "general" | "alerts" | "sync" | "devices" | "bots" | "backup" | "security";

export interface SettingsGroup {
  id: SettingsGroupId;
  icon: string;
  title: string;
  /** The hub's small tile. */
  short: string;
  subtitle: string;
  /** CSS color token pair (var(--x) / var(--x-bg)). */
  tone: "brand" | "yellow" | "mint" | "violet" | "green" | "red";
  /** Section anchors inside the group (for links such as "/settings#backup"). */
  anchors: string[];
}

export const SETTINGS_GROUPS: SettingsGroup[] = [
  { id: "general", icon: "🎨", title: "عام", short: "عام", subtitle: "المظهر، العملة، بيانات النشاط", tone: "brand", anchors: ["shortcuts", "general"] },
  { id: "alerts", icon: "🔔", title: "التذكيرات", short: "التذكيرات", subtitle: "الصباح، المساء، الإشعارات", tone: "yellow", anchors: ["alerts"] },
  // 🔄 Every kind of sync in one place (his Oct 17 2026 ask «كل أنواع المزامنة في الإعدادات في مكان اسمه المزامنة التلقائية»).
  { id: "sync", icon: "🔄", title: "المزامنة التلقائية", short: "المزامنة", subtitle: "ستارلينك، الخلفية، المندوبون", tone: "brand", anchors: ["sync", "scheduled-syncs", "auto-sync", "background-sync", "live-sync"] },
  { id: "devices", icon: "🛰️", title: "الأجهزة", short: "الأجهزة", subtitle: "الجلسات، تثبيت يوم التجديد", tone: "mint", anchors: ["devices", "sessions", "customer-messages"] },
  { id: "bots", icon: "✈️", title: "البوتات", short: "البوتات", subtitle: "بوتك، بوتات المندوبين", tone: "violet", anchors: ["bots", "telegram", "claude", "whatsapp", "customer-link", "identity"] },
  { id: "backup", icon: "💾", title: "النسخ الاحتياطي", short: "النسخ", subtitle: "نسخة كاملة، يومية، Google Drive", tone: "green", anchors: ["backup", "drive", "cf-sync", "device-link", "call-server"] },
  { id: "security", icon: "🔒", title: "الأمان والتطبيق", short: "الأمان", subtitle: "القفل، التحديث، التخزين", tone: "red", anchors: ["security", "lock", "update", "hang-probe"] },
];

export function isSettingsGroupId(value: string | null | undefined): value is SettingsGroupId {
  return SETTINGS_GROUPS.some((g) => g.id === value);
}

/** "#backup" -> "backup", "#sessions" -> "devices"; null when the hash names no group. */
export function groupForHash(hash: string | null | undefined): SettingsGroupId | null {
  const anchor = (hash ?? "").replace(/^#/, "").trim();
  if (!anchor) return null;
  return SETTINGS_GROUPS.find((g) => g.anchors.includes(anchor))?.id ?? null;
}

const REMEMBER_KEY = "starnet.settingsGroup";

export function loadRememberedGroup(): SettingsGroupId | null {
  try {
    const value = window.localStorage.getItem(REMEMBER_KEY);
    return isSettingsGroupId(value) ? value : null;
  } catch {
    return null;
  }
}

export function rememberGroup(id: SettingsGroupId): void {
  try {
    window.localStorage.setItem(REMEMBER_KEY, id);
  } catch {
    // a convenience only
  }
}

// ---- every setting as one folded line (and what the settings search finds) ----

export type SettingsItemId =
  | "whats-new" | "shortcuts" | "passwords" | "gmail-codes" | "mail-domain" | "activation-password" | "card-gmail" | "card-codes" | "theme" | "help" | "invoice-currency" | "business" | "profit-reset"
  | "reminders"
  | "scheduled-syncs" | "auto-sync" | "background-sync" | "sessions" | "renewal-lock" | "customer-messages" | "whatsapp-app"
  | "telegram" | "rep-bots" | "claude" | "whatsapp" | "customer-link" | "identity" | "hang-probe" | "live-sync" | "activation-costs" | "instant-replies"
  | "cf-sync" | "device-link" | "call-server" | "backup-full" | "backup-compare" | "backup-daily" | "drive"
  | "lock" | "update" | "rep-mode" | "background-parts" | "storage" | "server";

export interface SettingsItem {
  id: SettingsItemId;
  group: SettingsGroupId;
  icon: string;
  title: string;
  /** One short line under the title while folded. */
  summary: string;
  /** Other words the search should find it by. */
  keywords: string[];
}

export const SETTINGS_ITEMS: SettingsItem[] = [
  { id: "whats-new", group: "general", icon: "🆕", title: "ما الجديد", summary: "جولة تشرح ما تغيّر في كل تحديث", keywords: ["جديد", "تحديث", "جولة", "شرح", "تغيير"] },
  { id: "shortcuts", group: "general", icon: "📌", title: "على شاشة الهاتف", summary: "زر «كلاص» العائم · تثبيت أي صفحة", keywords: ["اختصار", "تثبيت", "شاشة", "كلاص", "زر عائم", "نسخ"] },
  { id: "passwords", group: "general", icon: "🔑", title: "كلمات المرور المستعملة", summary: "كل كلمات مرور الأجهزة مع النسخ", keywords: ["كلمة سر", "كلمات السر", "باسورد", "password", "مرور"] },
  { id: "gmail-codes", group: "general", icon: "📨", title: "بريد الرموز (Gmail)", summary: "رموز مايكروسوفت تُكتب وحدها", keywords: ["gmail", "جيميل", "رمز", "كود", "outlook", "مايكروسوفت"] },
  { id: "mail-domain", group: "general", icon: "📮", title: "بريد على نطاقي", summary: "عناوين الأجهزة على نطاقك تصل إلى Gmail", keywords: ["نطاق", "دومين", "domain", "بريد", "إيميل", "اوتلوك", "إنشاء حساب"] },
  { id: "activation-password", group: "general", icon: "🔑", title: "كلمة سر التفعيل", summary: "كلمة واحدة تُكتب وحدها في كل جهاز جديد", keywords: ["كلمة سر", "كلمة مرور", "باسورد", "password", "تفعيل", "واي فاي", "إنشاء حساب"] },
  { id: "card-gmail", group: "general", icon: "💳", title: "بريد رمز البطاقة (Gmail)", summary: "رمز تأكيد البطاقة يُكتب وحده", keywords: ["gmail", "جيميل", "بطاقة", "رمز", "card", "payment", "no-reply", "starlink"] },
  { id: "card-codes", group: "general", icon: "🔑", title: "رموز KAST وRedotPay وRizon", summary: "تظهر فوق أي تطبيق مع زر نسخ", keywords: ["kast", "redotpay", "redot", "rizon", "كاست", "ريدوت", "ريزون", "رمز", "كود", "gmail", "جيميل", "بريد", "بطاقة", "كلاص", "نسخ"] },
  { id: "theme", group: "general", icon: "🌓", title: "المظهر", summary: "داكن، فاتح، حسب الجهاز", keywords: ["داكن", "فاتح", "ليلي", "ثيم", "الوان", "ألوان"] },
  { id: "help", group: "general", icon: "💡", title: "المساعدة الذكية", summary: "تلميحات تشرح الشاشات", keywords: ["مساعدة", "شرح", "تلميحات"] },
  { id: "invoice-currency", group: "general", icon: "💱", title: "العملة الافتراضية للفواتير", summary: "عملة كل فاتورة جديدة", keywords: ["عملة", "فاتورة", "اوقية", "أوقية", "دولار"] },
  { id: "business", group: "general", icon: "🏪", title: "بيانات النشاط", summary: "الاسم والهاتف في الكشوفات و PDF", keywords: ["نشاط", "pdf", "كشف", "شعار", "هاتف"] },
  { id: "profit-reset", group: "general", icon: "🔁", title: "بداية جديدة للأرباح", summary: "تصفير الأرباح من تاريخ", keywords: ["ارباح", "أرباح", "تصفير", "بداية"] },
  { id: "reminders", group: "alerts", icon: "🔔", title: "التذكيرات والإشعارات", summary: "عدد التذكيرات، ملخص الصباح والمساء", keywords: ["تذكير", "اشعار", "إشعار", "صباح", "مساء", "ملخص"] },
  { id: "scheduled-syncs", group: "sync", icon: "⏰", title: "مزامنات مجدولة", summary: "صباح أجهزة اليوم، فحص الدفع، بعد 429، ملخص الليل، نسخة المندوب", keywords: ["مجدولة", "صباح", "الصباح", "دفع", "فحص الدفع", "429", "ليل", "ملخص", "نسخة المندوب", "تلقائي"] },
  { id: "auto-sync", group: "sync", icon: "🔄", title: "تحديث الأجهزة من Starlink", summary: "المزامنة التلقائية ووقتها، والحماية من خطأ 429", keywords: ["مزامنة", "تحديث", "ستارلينك", "starlink", "تلقائي", "429"] },
  { id: "background-sync", group: "sync", icon: "🌙", title: "المزامنة في الخلفية", summary: "«مزامنة الآن» دون فتح الصفحات", keywords: ["خلفية", "مزامنة", "الظهور فوق التطبيقات", "مزامنة الآن"] },
  { id: "renewal-lock", group: "devices", icon: "📌", title: "تثبيت يوم التجديد", summary: "يوم التجديد لا يتغيّر مع المزامنة", keywords: ["تثبيت", "يوم التجديد", "تاريخ", "تجديد", "مثبت"] },
  { id: "whatsapp-app", group: "devices", icon: "💼", title: "أي واتساب أستعمل", summary: "واتساب أو واتساب الأعمال (Business) لروابط الزبائن", keywords: ["واتساب", "الأعمال", "business", "بزنس", "w4b", "حساب", "تطبيق", "فتح بواسطة"] },
  { id: "customer-messages", group: "devices", icon: "💬", title: "رسائل الزبون الجاهزة", summary: "نصوص حالة الجهاز والتفعيل والتوثيق - عدّلها", keywords: ["رسالة", "رسائل", "زبون", "واتساب", "جاهزة", "لقطة", "تفعيل", "توثيق", "نص"] },
  { id: "sessions", group: "devices", icon: "🔐", title: "فحص جلسات الدخول", summary: "أي الأجهزة خرجت من Starlink", keywords: ["جلسة", "جلسات", "دخول", "خروج"] },
  { id: "telegram", group: "bots", icon: "✈️", title: "تيليغرام (بوتك)", summary: "التنبيهات والأوامر من بوتك", keywords: ["تيليغرام", "تلغرام", "telegram", "بوت"] },
  { id: "rep-bots", group: "bots", icon: "🤝", title: "بوتات المندوبين", summary: "ربط كل مندوب ببوته", keywords: ["مندوب", "مندوبين", "بوت"] },
  { id: "whatsapp", group: "bots", icon: "💬", title: "واتساب بزنس", summary: "إيميلات الزبائن، والرد على أسئلتهم، ووكيل Claude", keywords: ["واتساب", "whatsapp", "بزنس", "business", "رد", "ايميل", "إيميل", "زبون", "وكيل", "claude", "كلود"] },
  { id: "hang-probe", group: "security", icon: "🩺", title: "فحص التعليق", summary: "لماذا يعلق التطبيق: سبب الإغلاق وأطول تجمّد", keywords: ["تعليق", "يعلق", "بطيء", "لا يستجيب", "anr", "تجمد", "سرعة", "اغلاق"] },
  { id: "identity", group: "bots", icon: "🪪", title: "بيانات التوثيق", summary: "الاسم والجنسية والميلاد ورقم الجواز + صورة الجواز والسيلفي: تُعبَّأ صفحة ستارلينك وحدها", keywords: ["توثيق", "جواز", "سيلفي", "هوية", "جنسية", "ميلاد", "passport", "verification", "your information"] },
  { id: "customer-link", group: "bots", icon: "🌐", title: "رابط الزبائن", summary: "صفحة للزبون: يرسل حسابه أو جهازه، ويرى «حسابي»", keywords: ["رابط", "زبون", "زبائن", "صفحة", "حسابي", "طلب", "kit", "اعلان", "إعلان", "portal", "موقع"] },
  { id: "claude", group: "bots", icon: "🤖", title: "مساعد Claude", summary: "المساعد في الدردشة، كتابة تذاكر الدعم وردودها", keywords: ["claude", "كلود", "ذكاء", "مساعد", "دعم", "تذكرة", "ترجمة", "ai", "chatgpt"] },
  { id: "live-sync", group: "sync", icon: "☁️", title: "الربط الحيّ مع المندوبين", summary: "زبائن المندوب عندك وعنده تلقائيًا (Firebase)", keywords: ["فايربيس", "firebase", "ربط", "مزامنة", "مندوب", "زبائن", "حي"] },
  { id: "activation-costs", group: "bots", icon: "⚡", title: "تكلفة باقات التفعيل", summary: "أسعار التفعيل في البوت", keywords: ["تفعيل", "باقة", "تكلفة"] },
  { id: "instant-replies", group: "bots", icon: "⚡", title: "رد البوت والتطبيق مغلق", summary: "خدمة الرد في الخلفية", keywords: ["رد", "مغلق", "خلفية"] },
  { id: "cf-sync", group: "backup", icon: "☁️", title: "مزامنة Cloudflare (الفريق)", summary: "بيانات الفريق وجلساته ودردشته، والمندوبون، وعدّاد الاستهلاك", keywords: ["كلاود فلير", "cloudflare", "مزامنة", "فريق", "ربط", "رفع", "انضمام", "عداد", "استهلاك", "d1", "worker", "جلسات", "جلسة", "دردشة", "مندوبين", "هواتف"] },
  { id: "device-link", group: "backup", icon: "🔗", title: "ربط الأجهزة (الفريق)", summary: "هاتفك واللابتوب والمسؤول 2: البيانات نفسها تلقائيًا (Firebase)", keywords: ["لابتوب", "ويندوز", "كمبيوتر", "ربط", "مزامنة", "فايربيس", "firebase", "هاتف", "laptop", "مسؤول", "فريق", "المسؤول 2"] },
  { id: "call-server", group: "backup", icon: "📞", title: "خادم المكالمات", summary: "لتكون مكالمات الدردشة ثابتة على بيانات الهاتف (metered.ca مجانًا)", keywords: ["مكالمة", "مكالمات", "اتصال", "صوت", "turn", "metered", "خادم", "منقطع", "تقطيع"] },
  { id: "backup-full", group: "backup", icon: "🔒", title: "نسخة احتياطية كاملة محمية", summary: "تصدير واستيراد بكلمة سر", keywords: ["نسخة", "احتياطي", "استيراد", "تصدير", "استرجاع", "backup"] },
  { id: "backup-compare", group: "backup", icon: "🧾", title: "قارن بنسخة احتياطية", summary: "ما اختفى أو تغيّر منذ نسخة قديمة - وأرجع سطرًا واحدًا", keywords: ["قارن", "مقارنة", "نسخة", "اختفى", "حذف", "تغير", "أرجع", "استرجاع", "مزامنة", "429"] },
  { id: "backup-daily", group: "backup", icon: "🗓️", title: "نسخ احتياطي تلقائي يومي", summary: "نسخة كل يوم في ملفات الهاتف", keywords: ["يومي", "تلقائي", "نسخة"] },
  { id: "drive", group: "backup", icon: "☁️", title: "نسخة في Google Drive", summary: "رفع تلقائي إلى درايف", keywords: ["درايف", "drive", "جوجل", "google"] },
  { id: "lock", group: "security", icon: "🔒", title: "قفل التطبيق", summary: "رمز وبصمة عند فتح التطبيق", keywords: ["قفل", "رمز", "بصمة", "pin", "امان", "أمان"] },
  { id: "update", group: "security", icon: "⬆️", title: "تحديث التطبيق", summary: "الإصدار والتحقق من نسخة أحدث", keywords: ["تحديث", "اصدار", "إصدار", "نسخة جديدة", "apk"] },
  { id: "rep-mode", group: "security", icon: "📱", title: "وضع المندوب", summary: "تحويل هذا الهاتف لهاتف مندوب", keywords: ["مندوب", "وضع"] },
  { id: "background-parts", group: "security", icon: "🧩", title: "أعمال الخلفية", summary: "أوقف أو شغّل أي عمل - يبقى كما تركته", keywords: ["خلفية", "إيقاف", "تشغيل", "تجمد", "بطء", "عمل"] },
  { id: "storage", group: "security", icon: "💽", title: "مساحة التخزين", summary: "ما تأخذه بيانات التطبيق", keywords: ["تخزين", "مساحة", "ذاكرة"] },
  { id: "server", group: "security", icon: "🌐", title: "عنوان الخادم والحساب", summary: "وضع العرض أو بياناتك على الخادم", keywords: ["خادم", "سيرفر", "server", "api", "حساب"] },
];

export function settingsItem(id: SettingsItemId): SettingsItem {
  return SETTINGS_ITEMS.find((i) => i.id === id)!;
}
