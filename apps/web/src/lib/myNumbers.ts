/**
 * 🔢 «أرقامي وحساباتي» (his Dec 31 2026 ask: «هذا هو رقمي، إن رآه غيره يحذّر منه… وهذا رقم الحساب»): the numbers his money comes to, besides those of his
 * payment ways and of «حسابي» - a bank account above all. A receipt to any other number is flagged. Only he adds one: a number learned by itself from a
 * picture would make a forger's number his. Business data `starnet_my_numbers_v1` (backup + team link).
 */

import { digitsOnly } from "./receiptCheck";

export const MY_NUMBERS_KEY = "starnet_my_numbers_v1";

export interface MyNumber {
  /** Its digits. */
  id: string;
  label?: string;
  /** ISO, and who added it. */
  at: string;
  by?: string;
}

/** 8 digits (a phone, an account) to 30. */
export const okNumber = (text: string): boolean => /^\d{8,30}$/.test(digitsOnly(text));

export function addMyNumber(list: MyNumber[], text: string, extra: Omit<MyNumber, "id">): MyNumber[] {
  const id = digitsOnly(text);
  if (!okNumber(id) || list.some((n) => n.id === id)) return list;
  const label = extra.label?.trim().slice(0, 40);
  return [...list, { id, at: extra.at, ...(label ? { label } : {}), ...(extra.by ? { by: extra.by } : {}) }];
}

// ---- his names: a Masrvi receipt may print only the receiver's name (his Jan 1 2027 picture) ----

/** A store of its own: a phone with an older version would drop a name it does not know from the numbers. */
export const MY_NAMES_KEY = "starnet_my_names_v1";

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
/** As the bank prints it: Latin letters, a name and a family name. */
export const okName = (text: string): boolean => /^[A-Za-z][A-Za-z .'-]{4,59}$/.test(text.trim()) && /[A-Za-z]{2}\s+[A-Za-z]{2}/.test(text.trim()) && nameKey(text).length >= 6;
export const sameName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);

export function addMyName(list: MyNumber[], text: string, extra: Omit<MyNumber, "id">): MyNumber[] {
  const id = text.trim().replace(/\s+/g, " ");
  if (!okName(id) || list.some((n) => sameName(n.id, id))) return list;
  return [...list, { id, at: extra.at, ...(extra.by ? { by: extra.by } : {}) }];
}

export function loadMyNames(): MyNumber[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(MY_NAMES_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((n): n is MyNumber => typeof n?.id === "string" && okName(n.id)) : [];
  } catch {
    return [];
  }
}

export function saveMyNames(list: MyNumber[]): boolean {
  try {
    window.localStorage.setItem(MY_NAMES_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** `/transfers?mine=<number or name>`: the button on the phone's panel. */
export function parseMineAsk(search: string): string | null {
  const n = new URLSearchParams(search).get("mine");
  return n === null ? null : okNumber(n) ? digitsOnly(n) : okName(n) ? n.trim() : null;
}

export function loadMyNumbers(): MyNumber[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(MY_NUMBERS_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((n): n is MyNumber => typeof n?.id === "string" && okNumber(n.id)) : [];
  } catch {
    return [];
  }
}

export function saveMyNumbers(list: MyNumber[]): boolean {
  try {
    window.localStorage.setItem(MY_NUMBERS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
