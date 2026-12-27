/**
 * 🤝 The rep on a customer, added / changed / taken off from the customer's own card (his Dec 27 2026 ask: «أضف إمكانية حذف
 * المندوب من على الزبون وإمكانية إضافة مندوب على الزبون»). Pure.
 *
 * A rep can be on a customer in three ways, each taken off differently:
 * - "owner": the customer is the rep's (repClients.ts segments) - he owes the rep, the rep owes us;
 * - "devices": the customer is ours, some of his devices are the rep's («👥 زبائنه يبقون عندي»);
 * - "name": only the name - he was the rep's before, or was linked by name.
 *
 * Nothing already recorded changes: the rep and his percent are locked on each operation, and whose debt it is comes from
 * the dated segments. `Client.repLinks[repId]`: true = his name stays on the customer, false = taken off by hand.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import type { Client } from "./clientStore";
import { currentRepOfClient, moveClientToOwner } from "./repClients";
import { clientRepOrigins } from "./repDebts";

export type RepLinkKind = "owner" | "devices" | "name";

export interface ClientRepLink {
  repId: string;
  kind: RepLinkKind;
  /** His devices of this customer (not deleted). */
  devices: number;
}

export type ClientRepChange =
  /** "his" = the customer becomes the rep's, all his devices with him. "ours" = he stays ours; the rep's name goes on him,
   * and his devices too when `devices`. `carry` = what he owes so far goes with him when the owner changes. */
  | { type: "add"; repId: string; as: "his" | "ours"; devices: boolean; carry: boolean }
  | { type: "remove"; repId: string; carry: boolean };

const live = (clientId: string) => (a: StarlinkAccountSummary) => a.clientId === clientId && !a.deletedAt;

/** The reps shown on the customer, the current one first. */
export function clientRepLinks(client: Client, accounts: StarlinkAccountSummary[]): ClientRepLink[] {
  const owner = currentRepOfClient(client);
  const devices = accounts.filter(live(client.id));
  return clientRepOrigins(client.id, accounts, client).map((repId) => {
    const count = devices.filter((d) => d.representativeId === repId).length;
    return { repId, kind: repId === owner ? "owner" : count > 0 ? "devices" : "name", devices: count };
  });
}

/** True when the change moves the customer from one owner to another - only then is his balance asked about. */
export function changesOwner(client: Client, change: ClientRepChange): boolean {
  const owner = currentRepOfClient(client);
  if (change.type === "remove") return owner === change.repId;
  return owner !== (change.as === "his" ? change.repId : undefined);
}

export function applyClientRepChange(
  client: Client,
  accounts: StarlinkAccountSummary[],
  change: ClientRepChange,
  at: string,
): { client: Client; accounts: StarlinkAccountSummary[] } {
  const mine = live(client.id);
  const links: Record<string, boolean> = { ...(client.repLinks ?? {}) };
  let next = client;
  let nextAccounts = accounts;
  if (change.type === "remove") {
    if (currentRepOfClient(client) === change.repId) next = moveClientToOwner(client, undefined, change.carry, at);
    nextAccounts = accounts.map((a) => (mine(a) && a.representativeId === change.repId ? { ...a, representativeId: undefined } : a));
    links[change.repId] = false;
  } else {
    const moveDevices = change.as === "his" || change.devices;
    next = moveClientToOwner(client, change.as === "his" ? change.repId : undefined, change.carry, at);
    if (moveDevices) nextAccounts = accounts.map((a) => (mine(a) && a.representativeId !== change.repId ? { ...a, representativeId: change.repId } : a));
    // The rep before him is replaced, unless some devices are still his.
    if (moveDevices || changesOwner(client, change)) for (const link of clientRepLinks(client, accounts)) links[link.repId] = false;
    links[change.repId] = true;
  }
  return { client: { ...next, repLinks: links, updatedAt: at }, accounts: nextAccounts };
}
