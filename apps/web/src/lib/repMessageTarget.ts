/**
 * 🤝 «زبون مربوط بمندوب ← رسائله تذهب إلى المندوب» (his Dec 16 2026 decision, references/business.md):
 * a customer linked to a rep (the device's own rep, else the customer's current rep - `shipmentRepId`)
 * gets nothing from us directly that carries his account or its data; the message (or file) opens a
 * WhatsApp chat with the REP'S number from his record. The customer's number is never used then, and a
 * rep without a saved number is an alert - never a fallback to the customer. A customer with no rep: unchanged.
 */

import { buildWhatsAppLink, normalizePhoneForWhatsApp } from "./whatsapp";
import { askRecipient, choiceHref, textOptions, type Recipient, type SendOption } from "./sendChoice";
import { shipmentRepId } from "./repClients";
import { getRepresentative, loadRepresentativeStore, type RepresentativeStore } from "./repStore";
import { isRepWorkspace } from "./repMode";
import { getClient, loadClientStore, type Client } from "./clientStore";

/** The customer himself - the second choice of a rep's customer (his Dec 19 2026 change). */
export interface CustomerInfo {
  name?: string;
  phone?: string;
}

export type MessageTarget =
  | { kind: "customer" }
  | { kind: "rep"; repId: string; repName: string; number: string; customer?: CustomerInfo }
  | { kind: "repNoPhone"; repId: string; repName: string; customer?: CustomerInfo };

function customerOf(device: { phone?: string; name?: string } | undefined, client: { phone?: string; name?: string } | undefined): { customer?: CustomerInfo } {
  const name = client?.name || device?.name;
  const phone = device?.phone || client?.phone;
  return name || phone ? { customer: { ...(name ? { name } : {}), ...(phone ? { phone } : {}) } } : {};
}

export function resolveMessageTarget(
  device: { representativeId?: string | null; phone?: string; name?: string } | undefined,
  client: (Pick<Client, "repSegments"> & { phone?: string; name?: string }) | undefined,
  reps: RepresentativeStore,
): MessageTarget {
  const repId = shipmentRepId(device, client);
  if (!repId) return { kind: "customer" };
  const rep = getRepresentative(reps, repId);
  // A rep that no longer exists leaves the customer with no owner: his own number is the only one left.
  if (!rep) return { kind: "customer" };
  const number = normalizePhoneForWhatsApp(rep.phone);
  const customer = customerOf(device, client);
  return number
    ? { kind: "rep", repId, repName: rep.name, number, ...customer }
    : { kind: "repNoPhone", repId, repName: rep.name, ...customer };
}

/** A customer's own page (no single device): his current rep, else the rep of the first of his devices that has one. */
export function resolveClientTarget(
  client: (Pick<Client, "repSegments"> & { phone?: string; name?: string }) | undefined,
  devices: { representativeId?: string | null; phone?: string; name?: string }[],
  reps: RepresentativeStore,
): MessageTarget {
  const withRep = devices.find((d) => d.representativeId);
  // his own number: the customer's page speaks for the customer, not for one of his devices
  return resolveMessageTarget(withRep ? { representativeId: withRep.representativeId } : undefined, client, reps);
}

/**
 * The button's words for a rep's customer (his Dec 19 2026 change): the send is HIS choice each time, so the button no longer
 * names one side - it opens the two options (sendChoice.ts). `customerLabel` = what the button said before, for a customer with no rep.
 */
export function targetLabel(target: MessageTarget, customerLabel: string): string {
  return target.kind === "customer" ? customerLabel : "📤 المندوب أو الزبون";
}

/** The alert for a rep with no saved WhatsApp number. */
export function missingRepPhoneAlert(target: Extract<MessageTarget, { kind: "repNoPhone" }>): string {
  return `أضف رقم واتساب للمندوب ${target.repName}`;
}

type RepTarget = Extract<MessageTarget, { kind: "rep" | "repNoPhone" }>;
const isRepTarget = (target: MessageTarget): target is RepTarget => target.kind !== "customer";

/** The two options (rep first) of a rep's customer's text message; null for a customer with no rep. */
export function repChoices(target: MessageTarget, text?: string, customerPhone?: string): SendOption[] | null {
  return isRepTarget(target) ? textOptions(target, text, customerPhone) : null;
}

/** True for a customer who is handled by a rep (so his message asks «المندوب أم الزبون» each time). */
export function goesToRep(target: MessageTarget): boolean {
  return target.kind !== "customer";
}

/** Same as `targetForDevice` for a customer's page. */
export function targetForClient(
  client: (Pick<Client, "repSegments"> & { phone?: string; name?: string }) | undefined,
  devices: { representativeId?: string | null }[],
): MessageTarget {
  if (isRepWorkspace()) return { kind: "customer" };
  return resolveClientTarget(client, devices, loadRepresentativeStore());
}

/** Reads the reps from the phone. In the rep's OWN app (isRepWorkspace) the rep is the sender: his customers get the message directly. */
export function targetForDevice(
  device: { representativeId?: string | null; phone?: string; name?: string } | undefined,
  client: (Pick<Client, "repSegments"> & { phone?: string; name?: string }) | undefined,
): MessageTarget {
  if (isRepWorkspace()) return { kind: "customer" };
  return resolveMessageTarget(device, client, loadRepresentativeStore());
}

/**
 * A rep's customer: opens the choice «📤 إلى المندوب / 📤 إلى الزبون نفسه» with `text` ready - nothing is sent before he picks.
 * Returns false for a customer with no rep, so the caller keeps its own route. `onChosen` runs after the picked side was opened.
 */
export function openRepChat(target: MessageTarget, text?: string, opts: { customerPhone?: string; onChosen?: (to: Recipient) => void } = {}): boolean {
  const options = repChoices(target, text, opts.customerPhone);
  if (!options) return false;
  askRecipient({ options, onChosen: opts.onChosen });
  return true;
}

/** Same, for a screen that only has the device: its customer is looked up from `clientId`. */
export function targetForAccount(account: { representativeId?: string | null; clientId?: string; phone?: string; name?: string } | undefined): MessageTarget {
  if (!account) return { kind: "customer" };
  return targetForDevice(account, getClient(loadClientStore(), account.clientId));
}

/** The href a plain «واتساب» anchor opens: for a rep's customer the choice (a click asks «المندوب أم الزبون»); else the customer's own number (null = none). */
export function routeLink(target: MessageTarget, customerPhone: string | undefined, text?: string): string | null {
  const options = repChoices(target, text, customerPhone);
  if (options) return choiceHref(options);
  return buildWhatsAppLink(customerPhone, text);
}

/** What a no-link row says when it has no link: `fallback` («بلا هاتف») - a rep's customer always has the choice link now. */
export function noLinkText(_target: MessageTarget, fallback: string): string {
  return fallback;
}

/** For a list of devices: the stores are read once, then each device resolves from memory. */
export function accountTargetResolver(): (account: { representativeId?: string | null; clientId?: string; phone?: string; name?: string } | undefined) => MessageTarget {
  if (isRepWorkspace()) return () => ({ kind: "customer" });
  const reps = loadRepresentativeStore();
  const clients = loadClientStore();
  return (account) => (account ? resolveMessageTarget(account, getClient(clients, account.clientId), reps) : { kind: "customer" });
}
