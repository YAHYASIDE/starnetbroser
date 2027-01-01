/**
 * ➕ «إنشاء حساب» in the floating «كلاص» (his Jan 2 2027 ask): the name, the phone, the email and the KIT it read in the conversation (NewAccountRead.java)
 * open «إنشاء حساب جديد» already filled, and the form asks for what was not there. «الإيميل يُنسخ بدون gmail.com، فقط اسم الإيميل»: what stands before the @,
 * on his own domain. Pure.
 */

import { combinePhoneNumber, DEFAULT_PHONE_COUNTRY_CODE, detectPhone } from "./phoneCountryCodes";

/** As the phone hands it over; every part may be missing. */
export interface SeenAccount {
  name?: string;
  phone?: string;
  mail?: string;
  kit?: string;
  /** The KIT came from a picture. */
  fromPhoto?: boolean;
  /** More than one KIT was on the screen: the last one was taken. */
  many?: boolean;
  /** The only number there was the operator's own. */
  ownPhone?: boolean;
  /** The app it was read in. */
  app?: string;
}

/** «Ahmed.Salem+1@gmail.com» → «ahmed.salem@his-domain». */
export function mailOnDomain(mail: string | undefined, domain: string): string {
  const name = (mail ?? "").trim().toLowerCase().split("@")[0]!.replace(/\+.*$/, "").replace(/[^a-z0-9._-]/g, "").replace(/^[._-]+|[._-]+$/g, "");
  return name && domain ? `${name}@${domain}` : "";
}

export function seenPhone(phone: string | undefined): string {
  if (!phone?.trim()) return "";
  const { dialCode, localNumber } = detectPhone(phone, DEFAULT_PHONE_COUNTRY_CODE.dialCode);
  return combinePhoneNumber(dialCode, localNumber);
}

export type AskedField = "name" | "phone" | "kit" | "rep";
const ASKED: Record<AskedField, string> = { name: "الاسم", phone: "رقم الهاتف", kit: "رقم KIT", rep: "المندوب (إن وُجد)" };

/** What he still writes himself, in the form's order. */
export function askedFields(now: { name: string; phone?: string; kit: string; repId?: string }): AskedField[] {
  const empty: [AskedField, boolean][] = [
    ["name", !now.name.trim()],
    ["phone", !now.phone?.trim()],
    ["kit", !now.kit.trim()],
    ["rep", !now.repId],
  ];
  return empty.filter(([, e]) => e).map(([f]) => f);
}

export const askedText = (fields: AskedField[]): string => (fields.length ? `اكتب: ${fields.map((f) => ASKED[f]).join("، ")}` : "✓ كل شيء مكتوب. راجعه ثم اضغط «إنشاء».");

/** What he looks at once more before «إنشاء». */
export function seenNotes(seen: SeenAccount): string[] {
  const taken = [seen.name && "الاسم", seen.phone && "الرقم", seen.mail && "البريد", seen.kit && "KIT"].filter(Boolean).join("، ");
  return [
    taken ? `👁 أخذت من ${seen.app ? `\u2068${seen.app}\u2069` : "الشاشة"}: ${taken}.` : "",
    seen.fromPhoto ? "📷 قرأت KIT من صورة. قارنه بالكرتون." : "",
    seen.many ? "⚠️ رأيت أكثر من KIT. أخذت الأخير." : "",
    seen.ownPhone ? "⚠️ الرقم المكتوب رقمك أنت." : "",
    seen.mail ? "" : "📧 لم أجد بريدًا: أقترح واحدًا من الاسم. غيّره إن كان عنده بريد.",
  ].filter(Boolean);
}
