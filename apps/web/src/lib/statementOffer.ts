/**
 * 🖼️ «أرسل له كشف حسابه» right after an operation (his Jan 1 2027 ask: «ميزة توليد صورة الكشف بعد العملية تلقائيًا، إن ضغط عليه يرسل له كشف
 * حسابه بصورة»): who the picture goes to, as one button - or two for a rep's customer (the choice stays his each time, sendChoice.ts). Over the other
 * apps the phone shows it (native StatementOffer.java); inside STAR NET components/StatementOfferBar.tsx does. Nothing leaves before his tap.
 * Pure, and the small event between the places that write and the bar.
 */

import type { MessageTarget } from "./repMessageTarget";
import { sendOptions } from "./sendChoice";
import { normalizePhoneForWhatsApp } from "./whatsapp";

/** Whose account: a customer, or a device (its customer's whole account when it has one). */
export type StatementOf = { clientId: string } | { deviceId: string };

export interface PictureSend {
  label: string;
  /** None = WhatsApp's own list, he picks the chat. */
  phone?: string;
}

export function pictureSends(target: MessageTarget, phone: string | undefined): PictureSend[] {
  if (target.kind !== "customer") {
    const open = sendOptions(target, () => ({}), phone).filter((o) => !o.disabledNote);
    if (open.length > 0) return open.map((o) => ({ label: o.to === "rep" ? `🖼️ الكشف للمندوب ${target.repName}` : "🖼️ الكشف للزبون نفسه", phone: o.number! }));
  }
  const number = normalizePhoneForWhatsApp(phone);
  return [number ? { label: "🖼️ أرسل له كشف حسابه", phone: number } : { label: "🖼️ أرسل كشف حسابه (بلا رقم، اختر المحادثة)" }];
}

/** The page the phone opens when the picture could not be made with the app closed: the bar is there, with the same buttons. */
export function statementRoute(of: StatementOf): string {
  return `/clients?${"clientId" in of ? `kashf=${encodeURIComponent(of.clientId)}` : `kashfDevice=${encodeURIComponent(of.deviceId)}`}`;
}

export function parseStatementRoute(route: string): StatementOf | null {
  const at = route.indexOf("?");
  if (at < 0) return null;
  const q = new URLSearchParams(route.slice(at));
  const clientId = q.get("kashf");
  const deviceId = q.get("kashfDevice");
  return clientId ? { clientId } : deviceId ? { deviceId } : null;
}

export const STATEMENT_OFFER_EVENT = "starnet:statement-offer";

/** Inside the app: an operation was just written on this account. */
export function offerStatement(of: StatementOf): void {
  window.dispatchEvent(new CustomEvent<StatementOf>(STATEMENT_OFFER_EVENT, { detail: of }));
}
