/**
 * 👥 A rep's phone broke and a new one was linked (his Dec 28 2026 «هل إذا تعطلت هواتفهم تضيع حساباتهم»): his devices and sign-ins came back,
 * but «زبائني» was empty and the devices had no customer. A device's record never carries its customer (repLinkDown.ts), and the names were
 * already on the new phone, in his read-only snapshot (repDownlink.ts: HIS customers only) - they were just never laid in the list.
 *
 * Only what is missing is filled: a device with a customer here keeps it, a customer that is here keeps his name and number. Pure.
 */

import type { RepInbox } from "./repDownlink";
import { ACCOUNTS_KEY, CLIENTS_KEY, type StoreValues } from "./repWorkspace";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** `done`: devices already given their customer (device → customer). Null = nothing is missing. */
export function customersBack(stores: StoreValues, inbox: Pick<RepInbox, "devices" | "customers">, done: Record<string, string>, now: string): { stores: StoreValues; done: Record<string, string> } | null {
  const list = Array.isArray(stores[ACCOUNTS_KEY]) ? (stores[ACCOUNTS_KEY] as unknown[]) : [];
  const clients: Rec = isRec(stores[CLIENTS_KEY]) ? { ...stores[CLIENTS_KEY] } : {};
  const nextDone = { ...done };
  let added = false;
  let linked = false;
  const accounts = list.map((raw) => {
    if (!isRec(raw) || typeof raw.id !== "string" || raw.deletedAt || raw.clientId) return raw;
    const clientId = inbox.devices[raw.id]?.clientId;
    const customer = clientId ? inbox.customers[clientId] : undefined;
    if (!clientId || !customer?.name || done[raw.id] === clientId) return raw;
    if (!clients[clientId]) {
      clients[clientId] = { id: clientId, name: customer.name, ...(customer.phone ? { phone: customer.phone } : {}), createdAt: now, updatedAt: now };
      added = true;
    }
    nextDone[raw.id] = clientId;
    linked = true;
    return { ...raw, clientId };
  });
  if (!linked) return null;
  return { stores: { [ACCOUNTS_KEY]: accounts, ...(added ? { [CLIENTS_KEY]: clients } : {}) }, done: nextDone };
}
