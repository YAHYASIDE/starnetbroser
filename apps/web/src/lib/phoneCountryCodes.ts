/**
 * Country dial-code picker for the account phone field (AccountDialog.tsx) - the operator picks a
 * country from a plain list (no free-text country search needed, unlike countryCurrencies.ts)
 * and types only the local number; the dial code is prefixed automatically. Mauritania is always
 * first/default (this business's home country), followed by Mali, Algeria and Niger by explicit
 * operator request, then the rest of the region.
 */

export interface PhoneCountryCode {
  /** Arabic country name shown in the picker. */
  country: string;
  /** E.164 dial code, always starting with "+". */
  dialCode: string;
}

// A shorter code needs a longer number to be believed (matchCode below): a local number typed or saved without its code
// must never lose its first digits to «+1» or «+33».
export const PHONE_COUNTRY_CODES: PhoneCountryCode[] = [
  { country: "موريتانيا", dialCode: "+222" },
  { country: "مالي", dialCode: "+223" },
  { country: "الجزائر", dialCode: "+213" },
  { country: "النيجر", dialCode: "+227" },
  { country: "السنغال", dialCode: "+221" },
  { country: "المغرب", dialCode: "+212" },
  { country: "تونس", dialCode: "+216" },
  { country: "ليبيا", dialCode: "+218" },
  { country: "غينيا", dialCode: "+224" },
  { country: "غينيا بيساو", dialCode: "+245" },
  { country: "ساحل العاج", dialCode: "+225" },
  { country: "بوركينا فاسو", dialCode: "+226" },
  { country: "تشاد", dialCode: "+235" },
  { country: "غامبيا", dialCode: "+220" },
  { country: "غانا", dialCode: "+233" },
  { country: "نيجيريا", dialCode: "+234" },
  { country: "سيراليون", dialCode: "+232" },
  { country: "ليبيريا", dialCode: "+231" },
  { country: "مصر", dialCode: "+20" },
  { country: "السودان", dialCode: "+249" },
  { country: "فرنسا", dialCode: "+33" },
  { country: "إسبانيا", dialCode: "+34" },
  { country: "السعودية", dialCode: "+966" },
  { country: "الإمارات", dialCode: "+971" },
  { country: "بنين", dialCode: "+229" },
  { country: "توغو", dialCode: "+228" },
  { country: "الكاميرون", dialCode: "+237" },
  { country: "الغابون", dialCode: "+241" },
  { country: "الكونغو", dialCode: "+242" },
  { country: "البرتغال", dialCode: "+351" },
  { country: "إيطاليا", dialCode: "+39" },
  { country: "بلجيكا", dialCode: "+32" },
  { country: "ألمانيا", dialCode: "+49" },
  { country: "هولندا", dialCode: "+31" },
  { country: "بريطانيا", dialCode: "+44" },
  { country: "تركيا", dialCode: "+90" },
  { country: "قطر", dialCode: "+974" },
  { country: "الكويت", dialCode: "+965" },
  { country: "الصين", dialCode: "+86" },
  { country: "أمريكا وكندا", dialCode: "+1" },
];

/** «رقم دولي آخر»: a country not in the list - its number is kept whole, code included. */
export const OTHER_COUNTRY: PhoneCountryCode = { country: "رقم دولي آخر", dialCode: "+" };

export const DEFAULT_PHONE_COUNTRY_CODE: PhoneCountryCode = PHONE_COUNTRY_CODES[0];

const BY_LONGEST_CODE = [...PHONE_COUNTRY_CODES].sort((a, b) => b.dialCode.length - a.dialCode.length);

/** The number whose first digits are a known country code, or null. `sure` = it was written with «+» / «00». */
function matchCode(digits: string, sure: boolean): { dialCode: string; localNumber: string } | null {
  for (const entry of BY_LONGEST_CODE) {
    const code = entry.dialCode.slice(1);
    if (!digits.startsWith(code)) continue;
    const enough = sure ? digits.length > code.length + 5 : code.length >= 3 ? digits.length >= 10 : code.length === 2 ? digits.length >= 11 : digits.length === 11;
    if (enough) return { dialCode: entry.dialCode, localNumber: digits.slice(code.length) };
  }
  return null;
}

/** Digits with the Mauritanian code put before a number that already had its own (222 223 90…, saved before Dec 28 2026
 * when a number was pasted from WhatsApp) → the number itself. A Mauritanian number has 8 digits after 222, never 10. */
export function dropDoubledCode(digits: string): string {
  if (!digits.startsWith("222")) return digits;
  const rest = digits.slice(3);
  return rest.length >= 10 && matchCode(rest, false) ? rest : digits;
}

/**
 * Splits a stored `account.phone` (digits only, country code included, no "+" - the shape
 * normalizePhoneForWhatsApp/buildWhatsAppLink in whatsapp.ts expect) back into a dial code for the
 * picker plus the local number for the plain input. Matches the LONGEST known dial code first, so
 * e.g. "+22" never wrongly grabs a prefix of "+222". A phone with no recognizable/known prefix -
 * including every pre-existing account saved before this picker existed, when it was typed as a
 * bare local number - falls back to the default country (Mauritania) with the whole thing treated
 * as the local number, never dropped; one too long to be local is another country's, kept whole.
 */
export function splitPhoneNumber(phone: string | undefined): { dialCode: string; localNumber: string } {
  const digits = dropDoubledCode((phone ?? "").replace(/[^\d]/g, ""));
  if (!digits) return { dialCode: DEFAULT_PHONE_COUNTRY_CODE.dialCode, localNumber: "" };
  // Under 10 digits it is local, or unfinished: only a three-digit code is taken off it.
  for (const entry of BY_LONGEST_CODE) {
    const code = entry.dialCode.slice(1);
    if (!digits.startsWith(code)) continue;
    if (code.length === 1 ? digits.length !== 11 : code.length === 2 && digits.length < 10) continue;
    return { dialCode: entry.dialCode, localNumber: digits.slice(code.length) };
  }
  if (digits.length >= 11 && !digits.startsWith("0")) return { dialCode: OTHER_COUNTRY.dialCode, localNumber: digits };
  return { dialCode: DEFAULT_PHONE_COUNTRY_CODE.dialCode, localNumber: digits };
}

/** What was typed or pasted in the phone field → the country code and the local number. A number written with «+» / «00»,
 * or long enough to carry its code (212661722583, 22392507526), picks its country; a shorter one (a local Mauritanian
 * 8-digit number such as 22345678) stays local with `currentDial`. WhatsApp copies «+223 90 00 00 00» with spaces and
 * invisible direction marks around it. */
export function detectPhone(raw: string, currentDial: string): { dialCode: string; localNumber: string } {
  const latin = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  // Pasted after what was already in the field: the number with «+» is the one meant.
  const plus = latin.lastIndexOf("+");
  const digits = latin.slice(plus + 1).replace(/\D/g, "");
  const zeros = digits.startsWith("00");
  const rest = zeros ? digits.slice(2) : digits;
  const sure = plus >= 0 || zeros;
  const known = matchCode(rest, sure);
  if (known) return known;
  if (sure && rest.length >= 10) return { dialCode: OTHER_COUNTRY.dialCode, localNumber: rest };
  return { dialCode: currentDial, localNumber: digits };
}

/** A pasted text that is a whole phone number - it replaces what is in the field. */
export function isWholePhone(text: string): boolean {
  const t = text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  return /^[+\d٠-٩۰-۹][\d٠-٩۰-۹\s().-]*$/.test(t) && t.replace(/[^\d٠-٩۰-۹]/g, "").length >= 8;
}

/** The inverse of splitPhoneNumber - builds the flat digits-only string account.phone stores.
 * Returns "" when there's no local number yet, so an account with no phone entered still saves as
 * an empty/absent phone rather than a bare, unusable country code. */
export function combinePhoneNumber(dialCode: string, localNumber: string): string {
  const digits = localNumber.replace(/[^\d]/g, "");
  if (!digits) return "";
  return `${dialCode.slice(1)}${digits}`;
}
