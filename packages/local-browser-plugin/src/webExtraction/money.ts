import { toWesternDigits } from "./arabicNumerals";

// 🍁 Dollars (and the real) written with «$» that are NOT American - the letters in front say which (the English page
// writes CA$, A$, NZ$, MX$, R$…). His Dec 23 2026 report: a Canadian account's «CA$91.78» was read as 91.78 US dollars
// (the «$» inside it), so the bill, its أوقية / سيفا and the profit were all wrong - the card paid 64.68 USD.
const DOLLAR_PREFIXES: Record<string, string> = {
  CA: "CAD", C: "CAD", CAD: "CAD", AU: "AUD", A: "AUD", AUD: "AUD", NZ: "NZD", HK: "HKD", SG: "SGD", S: "SGD", MX: "MXN", R: "BRL", NT: "TWD",
  CL: "CLP", CO: "COP", COL: "COP", AR: "ARS", RD: "DOP", J: "JMD", TT: "TTD", BZ: "BZD", FJ: "FJD", WS: "WST", T: "TOP", BD: "BBD", EC: "XCD",
};
// Longest first. No «not after a letter» rule here: the page's text glues a button to the amount («PayCA$91.78»).
const PREFIXED_DOLLAR = `(?:${Object.keys(DOLLAR_PREFIXES).sort((a, b) => b.length - a.length).join("|")})\\$`;

// Longest/most specific tokens first - "USDT" must be tried before "USD" or "10 USDT" would
// incorrectly match "USD" and leave a stray "T". Starlink bills in whatever currency the account's
// own country uses, never just USD - ARS was a real, confirmed miss (an Argentina-billed account's
// balance came back as "not found" entirely), so this list covers Starlink's other common billing
// currencies too rather than waiting for each one to surface as its own bug report.
const CURRENCY_TOKEN =
  "(USDT|USD|SAR|MRU|ARS|CLP|PEN|COP|MXN|BRL|EUR|GBP|CAD|AUD|NZD|ZAR|NGN|KES|PHP|MYR|IDR|INR|JPY" +
  // Currency SYMBOLS, not just codes: ₱ (Philippine peso) was a real, confirmed miss - a
  // Philippines-billed account showed "Balance Due ₱5,999.00" and its balance came back as
  // "not found" because only the code "PHP" was recognized, never the symbol the page actually
  // prints. ₹ (INR) and ₦ (NGN) are the same shape of bug waiting to happen for markets already
  // in the list above, so they are covered here too.
  // «CA$» before the bare «$» inside it, and the French-Canadian «91,78 $ CA»
  `|${PREFIXED_DOLLAR}|\\$\\s?CA(?![A-Za-z])` +
  "|U\\$S|US\\$|\\$US|\\$|€|£|₱|₹|₦|ريال|ر\\.س)";
// A whole number, optionally grouped into 3-digit chunks by "." or "," (either can be the
// thousands separator depending on locale - Starlink's page isn't always US-style), with an
// optional final 1-2 digit fractional part. Must start and end on a digit so a trailing/leading
// separator is never swept in. parseAmountToken below decides which separator (if any) was
// actually the decimal point.
const AMOUNT_TOKEN = "([0-9](?:[0-9.,]*[0-9])?)";
const MONEY_PATTERN = new RegExp(
  `(?:${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN})|(?:${AMOUNT_TOKEN}\\s*${CURRENCY_TOKEN})`,
  "i",
);

/** Any other ISO 4217 code in capitals ("WST 275.88" - Samoa, a real, confirmed miss: the list
 * above can never name every country Starlink bills in). Case-sensitive, so an ordinary word next
 * to a number ("due 25") is never taken for a currency. */
const ISO_CODE_PATTERN = new RegExp(`(?:(?<![A-Z])([A-Z]{3})\\s*${AMOUNT_TOKEN})|(?:${AMOUNT_TOKEN}\\s*([A-Z]{3})(?![A-Za-z]))`);

export interface ParsedMoney {
  /** Always two decimal places, e.g. "0.00" - 0 is a real, confirmed "no balance due", not absent. */
  amount: string;
  /** Canonical form - "$", "US$", "$US" and "USD" all normalize to "USD" (similarly for €/£). */
  currency: string;
}

/**
 * Finds a currency+amount pair anywhere in `text` (Arabic-Indic digits included, e.g. "٠,٠٠
 * USD"). Returns null when nothing matches - never a fabricated "0.00".
 */
export function parseMoney(text: string): ParsedMoney | null {
  const normalized = normalizeArabicSeparators(toWesternDigits(text));
  const match = MONEY_PATTERN.exec(normalized) ?? ISO_CODE_PATTERN.exec(normalized);
  if (!match) return null;

  const [, currencyA, amountA, amountB, currencyB] = match;
  const currencyToken = currencyA ?? currencyB;
  const amountToken = amountA ?? amountB;
  if (!currencyToken || !amountToken) return null;

  const numeric = parseAmountToken(amountToken);
  if (Number.isNaN(numeric)) return null;

  const tokenAt = currencyA ? match.index : match.index + match[0].length - currencyToken.length;
  return { amount: numeric.toFixed(2), currency: normalizeCurrency(currencyToken, normalized.charAt(tokenAt - 1)) };
}

// The Arabic thousands separator (٬, U+066C) and decimal separator (٫, U+066B) - toWesternDigits
// only converts the digits themselves, never these marks, so a real Arabic-locale amount would
// otherwise still fail to match AMOUNT_TOKEN's "." / "," grouping entirely.
function normalizeArabicSeparators(text: string): string {
  return text.replace(/٬/g, ",").replace(/٫/g, ".");
}

/**
 * Locale-agnostic: the LAST "." or "," is the decimal point only when exactly 1-2 digits follow
 * it (e.g. "137,861.11" or the EU-style "137.861,11") - every other "." or "," in the token is
 * thousands grouping and is discarded. A token whose last separator is followed by 3 digits (a
 * grouped whole number like "1,234", no fractional part at all) is read as that whole number, not
 * misread as "1.234".
 */
function parseAmountToken(token: string): number {
  const match = /^(.*)[.,](\d{1,2})$/.exec(token);
  if (!match) return Number(token.replace(/[.,]/g, ""));
  const [, wholePart, fractionPart] = match;
  return Number(`${wholePart.replace(/[.,]/g, "")}.${fractionPart}`);
}

/** `charBefore` = the letter the token was glued to, if any. */
function normalizeCurrency(token: string, charBefore = ""): string {
  const upper = token.toUpperCase();
  if (upper === "$" || upper === "US$" || upper === "$US" || upper === "U$S" || upper === "USD") return "USD";
  if (/^\$\s?CA$/i.test(token)) return token.endsWith("CA") ? "CAD" : "USD";
  if (token.length > 1 && token.endsWith("$")) {
    // a prefix is written in capitals («Extra$5» is not Australian), and a single letter must not be the tail of a word
    const prefix = token.slice(0, -1);
    const real = prefix === prefix.toUpperCase() && (prefix.length > 1 || !/[A-Z]/.test(charBefore));
    return (real && DOLLAR_PREFIXES[prefix]) || "USD";
  }
  if (token === "€") return "EUR";
  if (token === "£") return "GBP";
  if (token === "₱") return "PHP";
  if (token === "₹") return "INR";
  if (token === "₦") return "NGN";
  return upper;
}
