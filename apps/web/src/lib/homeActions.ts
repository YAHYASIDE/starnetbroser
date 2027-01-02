/**
 * The "المزيد" menu (BottomNav, rendered once in the layout) triggers actions that live on the
 * home screen - add a device, sync now, the clients overview - and shows the reminders count the
 * home screen computes. On "/" it talks to HomeView through window events; from any other page
 * it navigates to "/?action=..." and HomeView runs the action once on arrival.
 */

import { PAYMENT_METHODS, type PaymentMethod } from "./ledgerStore";

/** ➕ «حساب جديد» in the floating «كلاص»'s window: the form, then his lesson finishes it on Starlink (by itself, guided, or taught now). */
export type NewAccountAction = "new-account" | "new-account-do" | "new-account-guide" | "new-account-teach";
export type HomeAction = "add-account" | "sync" | "clients" | "recipes" | NewAccountAction;

const HOME_ACTIONS: HomeAction[] = ["add-account", "sync", "clients", "recipes", "new-account", "new-account-do", "new-account-guide", "new-account-teach"];

export type LessonHow = "do" | "guide" | "teach";
/** undefined = not «حساب جديد»; null = the form alone. */
export function lessonOfAction(action: HomeAction): LessonHow | null | undefined {
  if (!action.startsWith("new-account")) return undefined;
  return (action.slice("new-account-".length) || null) as LessonHow | null;
}

let actionAsked: { action: HomeAction; recipe: string | null } | null = null;
/** From the floating button or a shortcut: kept until the home page is there (it may still be behind the app's lock). */
export function askHomeAction(action: HomeAction, search: string): void {
  actionAsked = { action, recipe: new URLSearchParams(search).get("recipe") };
  window.dispatchEvent(new CustomEvent(HOME_ACTION_EVENT, { detail: action }));
}
export function takeHomeAction(): { action: HomeAction; recipe: string | null } | null {
  const asked = actionAsked;
  actionAsked = null;
  return asked;
}

/** "💵 دفعة من زبون" (the clients page): the home screen opens that device's ledger for a payment. */
export function homePaymentHref(accountId: string, prefill?: PaymentPrefill): string {
  const base = `/?pay=${encodeURIComponent(accountId)}`;
  if (!prefill) return base;
  const more = [["cur", prefill.currency], ["by", prefill.method], ["ref", prefill.ref]] as const;
  // 🧾 a receipt whose amount was not read still carries its number
  return `${base}${prefill.amount > 0 ? `&amount=${encodeURIComponent(String(prefill.amount))}` : ""}${more.map(([k, v]) => (v ? `&${k}=${encodeURIComponent(v)}` : "")).join("")}`;
}

/** 🎙️ The assistant's «دفعة 5000 من محمد»: the payment form opens with the amount (and currency) typed - he still checks
 * it and presses «حفظ» himself; nothing is saved by the link. */
export interface PaymentPrefill {
  /** 0 = not known (a receipt whose amount was not read). */
  amount: number;
  currency?: "MRU" | "USD" | "SIFA";
  /** 🧾 From a checked receipt: how it was paid, and its transaction number (kept on the payment). */
  method?: PaymentMethod;
  ref?: string;
}

export function parseHomePaymentPrefill(search: string): PaymentPrefill | null {
  const params = new URLSearchParams(search);
  const amount = Number(params.get("amount"));
  if (!Number.isFinite(amount) || amount < 0 || (amount === 0 && !params.get("ref"))) return null;
  const cur = params.get("cur");
  const by = PAYMENT_METHODS.find((m) => m === params.get("by"));
  const ref = params.get("ref")?.trim();
  return { amount, currency: cur === "MRU" || cur === "USD" || cur === "SIFA" ? cur : undefined, ...(by ? { method: by } : {}), ...(ref ? { ref } : {}) };
}

export function parseHomePayment(search: string): string | null {
  const value = new URLSearchParams(search).get("pay");
  return value?.trim() ? value.trim() : null;
}

export const HOME_ACTION_EVENT = "starnet:home-action";
/** A notification or shortcut asked the open home screen to show a device ("?q=...") - same
 * pathname, so no navigation happens; HomeView applies the search itself (detail: the query). */
export const HOME_SEARCH_EVENT = "starnet:home-search";
/** 🎙️ The assistant asked the open home screen for a payment form (same pathname - no navigation): detail
 * `{ id, prefill }`, as `?pay=` + `parseHomePaymentPrefill`. */
export const HOME_PAY_EVENT = "starnet:home-pay";
/** 🏠 الرئيسية tapped while already home: back to its first view («آخر جهاز»). */
export const HOME_RESET_EVENT = "starnet:home-reset";
export const REMINDER_COUNT_EVENT = "starnet:reminder-count";

export function homeActionHref(action: HomeAction): string {
  return `/?action=${action}`;
}

/** The action carried by a "?action=..." query string, or null. */
export function parseHomeAction(search: string): HomeAction | null {
  const value = new URLSearchParams(search).get("action");
  return HOME_ACTIONS.includes(value as HomeAction) ? (value as HomeAction) : null;
}

/** The home screen with its device search already filled in (links from الأدوات). */
export function homeSearchHref(query: string): string {
  return `/?q=${encodeURIComponent(query)}`;
}

export function parseHomeSearch(search: string): string | null {
  const value = new URLSearchParams(search).get("q");
  return value?.trim() ? value.trim() : null;
}

/** ⚡ «شحن / تفعيل» of a «غير مفعّل» device (lib/saleDevices.ts) - the store's sale opens it on the home page. */
export function activateDeviceHref(accountId: string): string {
  return `/?activate=${encodeURIComponent(accountId)}`;
}

export function parseActivateDevice(search: string): string | null {
  const value = new URLSearchParams(search).get("activate");
  return value?.trim() ? value.trim() : null;
}

/** 👁 «افتح الجهاز» on the floating «كلاص»: the home page opens this device's own Starlink browser. */
export const HOME_OPEN_EVENT = "starnet:home-open";
export function homeOpenHref(accountId: string): string {
  return `/?open=${encodeURIComponent(accountId)}`;
}

export function parseHomeOpen(search: string): string | null {
  const value = new URLSearchParams(search).get("open");
  return value?.trim() ? value.trim() : null;
}

let openAsked: string | null = null;
/** Asked while the home page may still be behind the app's lock: it is kept until the page is there. */
export function askHomeOpen(accountId: string): void {
  openAsked = accountId;
  window.dispatchEvent(new CustomEvent(HOME_OPEN_EVENT));
}
export function takeHomeOpen(): string | null {
  const id = openAsked;
  openAsked = null;
  return id;
}

/** ⏳ The home page narrowed to the «غير مفعّل» devices. */
export const PENDING_DEVICES_HREF = "/?pending=1";
