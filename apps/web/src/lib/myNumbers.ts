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

/** `/transfers?mine=<number>`: the button on the phone's panel. */
export function parseMineAsk(search: string): string | null {
  const n = new URLSearchParams(search).get("mine");
  return n !== null && okNumber(n) ? digitsOnly(n) : null;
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
