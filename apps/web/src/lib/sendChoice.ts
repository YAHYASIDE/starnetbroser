/**
 * 📤 «الإرسال اختياري في كل مرة» (his Dec 19 2026 change to the Dec 16 decision, references/business.md): a customer linked to
 * a rep no longer goes to the rep automatically. Every message or file about him shows two clear options - rep first:
 *   «📤 إلى المندوب lobn»   and   «📤 إلى الزبون نفسه (مروان باب)»
 * and NOTHING is sent before he picks one. A side with no number is shown disabled with its reason («أضف رقم واتساب للمندوب X» /
 * «لا رقم للزبون»). A customer with no rep: unchanged (no choice at all).
 *
 * The options are plain data here (testable); `components/SendChoiceHost.tsx` shows them. Anchors that used to be a wa.me link carry
 * `#starnet-send=<id>`: a click is caught by the host, which opens the choice instead of navigating.
 */

import { chatUrl, normalizePhoneForWhatsApp } from "./whatsapp";
import type { MessageTarget } from "./repMessageTarget";

export type Recipient = "rep" | "customer";

export interface SendOption {
  to: Recipient;
  /** «📤 إلى المندوب lobn» / «📤 إلى الزبون نفسه (مروان باب)». */
  label: string;
  /** Set when this side can't be used: shown under the (disabled) button. */
  disabledNote?: string;
  /** A chat link opened when picked. */
  url?: string;
  /** Or an action run when picked (a picture / PDF export addressed to `number`). */
  act?: () => void | Promise<void>;
  /** The chosen side's WhatsApp number (digits), when it has one. */
  number?: string;
  /** Said under the button (e.g. the PDF: «اختر المندوب lobn من قائمة المشاركة»). */
  hint?: string;
}

type RepTarget = Extract<MessageTarget, { kind: "rep" | "repNoPhone" }>;

export const NO_CUSTOMER_PHONE_NOTE = "لا رقم للزبون";

export function repLabel(target: RepTarget): string {
  return `📤 إلى المندوب ${target.repName}`;
}

export function customerLabel(name?: string): string {
  return name ? `📤 إلى الزبون نفسه (${name})` : "📤 إلى الزبون نفسه";
}

/**
 * The two options of a rep's customer. `how(to, number)` says what picking a side does: a chat link (`{ url }`) or an action
 * (`{ act }`); it is only asked for a side that HAS a number. `customerPhone` overrides the one the target carries.
 */
export function sendOptions(
  target: RepTarget,
  how: (to: Recipient, number: string) => { url?: string; act?: () => void | Promise<void>; hint?: string },
  customerPhone?: string,
): SendOption[] {
  const repNumber = target.kind === "rep" ? target.number : undefined;
  const customerNumber = normalizePhoneForWhatsApp(customerPhone || target.customer?.phone) ?? undefined;
  const side = (to: Recipient, number: string | undefined, label: string, missing: string): SendOption =>
    number ? { to, label, number, ...how(to, number) } : { to, label, disabledNote: missing };
  return [
    side("rep", repNumber, repLabel(target), `أضف رقم واتساب للمندوب ${target.repName}`),
    side("customer", customerNumber, customerLabel(target.customer?.name), NO_CUSTOMER_PHONE_NOTE),
  ];
}

/** Options for a text message: each side's chat with `text` ready. */
export function textOptions(target: RepTarget, text?: string, customerPhone?: string): SendOption[] {
  return sendOptions(target, (_to, number) => ({ url: chatUrl(number, text) }), customerPhone);
}

// ---- the bus between the places that send and the sheet that asks ----

export interface PendingChoice {
  options: SendOption[];
  title?: string;
  /** Called after the picked side was opened / run. */
  onChosen?: (to: Recipient) => void;
}

export const SEND_CHOICE_EVENT = "starnet:send-choice";
export const SEND_HREF_PREFIX = "#starnet-send=";

const registry = new Map<string, PendingChoice>();

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** The href an anchor carries instead of a wa.me link: a click opens the choice (SendChoiceHost). Same content, same id. */
export function choiceHref(options: SendOption[], onChosen?: (to: Recipient) => void): string {
  const id = hash(options.map((o) => `${o.to}|${o.label}|${o.url ?? ""}|${o.disabledNote ?? ""}`).join("§"));
  registry.set(id, { options, onChosen });
  if (registry.size > 400) registry.delete(registry.keys().next().value as string);
  return `${SEND_HREF_PREFIX}${id}`;
}

export function pendingFromHref(href: string | null | undefined): PendingChoice | undefined {
  if (!href || !href.startsWith(SEND_HREF_PREFIX)) return undefined;
  return registry.get(href.slice(SEND_HREF_PREFIX.length));
}

/**
 * Opens a link made by `routeLink`: a plain chat link opens now (`true`); a choice link asks which side first and `done` runs after
 * he picked (`false` = nothing opened yet). For code that opens links itself (the bulk stepper) instead of a tapped anchor.
 */
export function openRoutedLink(link: string, done?: (to?: Recipient) => void): boolean {
  const choice = pendingFromHref(link);
  if (choice) {
    askRecipient({ ...choice, onChosen: (to) => { choice.onChosen?.(to); done?.(to); } });
    return false;
  }
  window.open(link, "_blank", "noopener,noreferrer");
  done?.();
  return true;
}

/** Asks which side (the sheet opens); nothing happens until one is picked. */
export function askRecipient(choice: PendingChoice): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<PendingChoice>(SEND_CHOICE_EVENT, { detail: choice }));
}

/** Runs the picked side: opens its chat link or runs its action. Returns false for a disabled side. */
export function runOption(option: SendOption): boolean {
  if (option.disabledNote) return false;
  if (option.url) window.open(option.url, "_blank", "noopener,noreferrer");
  else if (option.act) void option.act();
  else return false;
  return true;
}
