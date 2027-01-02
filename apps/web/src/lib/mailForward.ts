/**
 * 📨 «حوّل بريده إلى…» (his Dec 16 2026 decision): a device whose email is on his own domain (@starnet-om.com) never carries
 * its password to the customer (lib/ownMail.ts). A customer who wants the mails sends his personal address; this keeps it
 * on the device, and says what to add in Cloudflare Email Routing («device@… ← personal@…») - the routing itself is done there.
 * Business data (backed up): `starnet_mail_forwards_v1`, keyed by device id. No password, token or secret is ever stored here.
 */

import { isOwnMailAddress } from "./ownMail";

export interface MailForward {
  /** The customer's personal address the device's mail goes to. */
  to: string;
  /** ISO - when it was saved. */
  at: string;
  /** ISO - when he confirmed the rule was added in Cloudflare («تم»). Absent = still to do. */
  routedAt?: string;
}

/** deviceId -> its forwarding. */
export type MailForwardStore = Record<string, MailForward>;

const KEY = "starnet_mail_forwards_v1";

export function loadMailForwards(): MailForwardStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as MailForwardStore) : {};
  } catch {
    return {};
  }
}

export function saveMailForwards(store: MailForwardStore): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(store));
}

const SIMPLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type MailForwardResult = { ok: true; store: MailForwardStore } | { ok: false; reason: "invalid" | "own" };

/** Saves `to` on the device: it must look like an address, and not be one on his own domain (a loop). A changed address needs a new routing. */
export function setMailForward(store: MailForwardStore, deviceId: string, to: string, nowIso: string): MailForwardResult {
  const address = to.trim().toLowerCase();
  if (!SIMPLE_EMAIL.test(address)) return { ok: false, reason: "invalid" };
  if (isOwnMailAddress(address)) return { ok: false, reason: "own" };
  const before = store[deviceId];
  const entry: MailForward = before && before.to === address ? before : { to: address, at: nowIso };
  return { ok: true, store: { ...store, [deviceId]: entry } };
}

/** «تم إضافة التحويل في Cloudflare» - or taking the tick back. */
export function markRouted(store: MailForwardStore, deviceId: string, routed: boolean, nowIso: string): MailForwardStore {
  const entry = store[deviceId];
  if (!entry) return store;
  const { routedAt: _old, ...rest } = entry;
  void _old;
  return { ...store, [deviceId]: routed ? { ...rest, routedAt: nowIso } : rest };
}

export function removeMailForward(store: MailForwardStore, deviceId: string): MailForwardStore {
  if (!(deviceId in store)) return store;
  const { [deviceId]: _gone, ...rest } = store;
  void _gone;
  return rest;
}

/** The one line to add in Cloudflare → Email Routing → Routes (custom address): who receives what. */
export function routingRule(deviceMail: string, forward: MailForward): string {
  return `${deviceMail.trim().toLowerCase()} ← ${forward.to}`;
}

/** What he is reminded to do after saving (Arabic, his words). Never carries a secret. */
export function routingReminder(deviceMail: string, forward: MailForward): string[] {
  return [
    "في Cloudflare ← Email ← Email Routing ← Routes ← «Create address».",
    `الأول: ${deviceMail.trim().toLowerCase()} · الإجراء: Send to an email · الوجهة: ${forward.to}`,
    "إن كانت الوجهة جديدة يصلها بريد تأكيد من Cloudflare - يضغط الزبون على رابطه مرة واحدة، وبعدها يعمل التحويل.",
  ];
}

/** The card's menu label: a saved address shows it, with ✓ once the rule is confirmed. */
export function forwardMenuLabel(forward: MailForward | undefined): string {
  if (!forward) return "حوّل بريده إلى…";
  return forward.routedAt ? `بريده يُحوَّل إلى ${forward.to} ✓` : `حوّل بريده إلى ${forward.to} - أضف التحويل`;
}
