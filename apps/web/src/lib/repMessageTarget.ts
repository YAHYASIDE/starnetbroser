/**
 * 🤝 «زبون مربوط بمندوب ← رسائله تذهب إلى المندوب» (his Dec 16 2026 decision, references/business.md):
 * a customer linked to a rep (the device's own rep, else the customer's current rep - `shipmentRepId`)
 * gets nothing from us directly that carries his account or its data; the message (or file) opens a
 * WhatsApp chat with the REP'S number from his record. The customer's number is never used then, and a
 * rep without a saved number is an alert - never a fallback to the customer. A customer with no rep: unchanged.
 */

import { buildWhatsAppLink, chatUrl, normalizePhoneForWhatsApp } from "./whatsapp";
import { shipmentRepId } from "./repClients";
import { getRepresentative, loadRepresentativeStore, type RepresentativeStore } from "./repStore";
import { isRepWorkspace } from "./repMode";
import { getClient, loadClientStore, type Client } from "./clientStore";

export type MessageTarget =
  | { kind: "customer" }
  | { kind: "rep"; repId: string; repName: string; number: string }
  | { kind: "repNoPhone"; repId: string; repName: string };

export function resolveMessageTarget(
  device: { representativeId?: string | null } | undefined,
  client: Pick<Client, "repSegments"> | undefined,
  reps: RepresentativeStore,
): MessageTarget {
  const repId = shipmentRepId(device, client);
  if (!repId) return { kind: "customer" };
  const rep = getRepresentative(reps, repId);
  // A rep that no longer exists leaves the customer with no owner: his own number is the only one left.
  if (!rep) return { kind: "customer" };
  const number = normalizePhoneForWhatsApp(rep.phone);
  return number
    ? { kind: "rep", repId, repName: rep.name, number }
    : { kind: "repNoPhone", repId, repName: rep.name };
}

/** A customer's own page (no single device): his current rep, else the rep of the first of his devices that has one. */
export function resolveClientTarget(
  client: Pick<Client, "repSegments"> | undefined,
  devices: { representativeId?: string | null }[],
  reps: RepresentativeStore,
): MessageTarget {
  return resolveMessageTarget(devices.find((d) => d.representativeId), client, reps);
}

/** The button's words: who the message goes to, said plainly. `customerLabel` = what the button said before. */
export function targetLabel(target: MessageTarget, customerLabel: string): string {
  return target.kind === "customer" ? customerLabel : `📤 إلى المندوب ${target.repName}`;
}

/** The alert for a rep with no saved WhatsApp number. */
export function missingRepPhoneAlert(target: Extract<MessageTarget, { kind: "repNoPhone" }>): string {
  return `أضف رقم واتساب للمندوب ${target.repName}`;
}

export type TargetChat = { url: string } | { alert: string } | null;

/**
 * Where a rep-bound message opens: the rep's chat with `text` ready; the alert when he has no number;
 * `null` for a customer with no rep (the caller keeps its own old route).
 */
export function repChat(target: MessageTarget, text?: string): TargetChat {
  if (target.kind === "customer") return null;
  if (target.kind === "repNoPhone") return { alert: missingRepPhoneAlert(target) };
  return { url: chatUrl(target.number, text) };
}

/** True for a customer who is handled by a rep (so his message must not go to his own number). */
export function goesToRep(target: MessageTarget): boolean {
  return target.kind !== "customer";
}

/** Same as `targetForDevice` for a customer's page. */
export function targetForClient(
  client: Pick<Client, "repSegments"> | undefined,
  devices: { representativeId?: string | null }[],
): MessageTarget {
  if (isRepWorkspace()) return { kind: "customer" };
  return resolveClientTarget(client, devices, loadRepresentativeStore());
}

/** Reads the reps from the phone. In the rep's OWN app (isRepWorkspace) the rep is the sender: his customers get the message directly. */
export function targetForDevice(
  device: { representativeId?: string | null } | undefined,
  client: Pick<Client, "repSegments"> | undefined,
): MessageTarget {
  if (isRepWorkspace()) return { kind: "customer" };
  return resolveMessageTarget(device, client, loadRepresentativeStore());
}

/**
 * Opens the rep's WhatsApp chat (text ready) or shows the missing-number alert. Returns false for a customer
 * with no rep, so the caller keeps its own route to the customer.
 */
export function openRepChat(target: MessageTarget, text?: string): boolean {
  const chat = repChat(target, text);
  if (!chat) return false;
  if ("alert" in chat) window.alert(chat.alert);
  else window.open(chat.url, "_blank", "noopener,noreferrer");
  return true;
}

/** Same, for a screen that only has the device: its customer is looked up from `clientId`. */
export function targetForAccount(account: { representativeId?: string | null; clientId?: string } | undefined): MessageTarget {
  if (!account) return { kind: "customer" };
  return targetForDevice(account, getClient(loadClientStore(), account.clientId));
}

/** The link a plain «واتساب» anchor opens: the rep's chat for a rep's customer, else the customer's own number (null = none). */
export function routeLink(target: MessageTarget, customerPhone: string | undefined, text?: string): string | null {
  if (target.kind === "rep") return chatUrl(target.number, text);
  if (target.kind === "repNoPhone") return null;
  return buildWhatsAppLink(customerPhone, text);
}

/** What a no-link row says: the rep's missing number for his customer, else `fallback` («بلا هاتف»). */
export function noLinkText(target: MessageTarget, fallback: string): string {
  return target.kind === "repNoPhone" ? missingRepPhoneAlert(target) : fallback;
}

/** For a list of devices: the stores are read once, then each device resolves from memory. */
export function accountTargetResolver(): (account: { representativeId?: string | null; clientId?: string } | undefined) => MessageTarget {
  if (isRepWorkspace()) return () => ({ kind: "customer" });
  const reps = loadRepresentativeStore();
  const clients = loadClientStore();
  return (account) => (account ? resolveMessageTarget(account, getClient(clients, account.clientId), reps) : { kind: "customer" });
}
