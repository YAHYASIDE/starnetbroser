/**
 * The customer/client registry: one record per real-world customer, independent of and separate
 * from StarlinkAccountSummary (a "device"/card, see clientId on that type). A single client may
 * own several devices - this store never holds device data itself, only clientId -> Client, and
 * StarlinkAccountSummary.clientId is the only link between the two, set explicitly through the
 * client picker (never inferred from name/email similarity).
 */

import { formatAmount } from "./formatAmount";
import { mergeMap } from "./storeMerge";
import type { LedgerCurrency } from "./ledgerStore";
import { noteChanges, storedBefore } from "./changeLogStore";
import { stampMap, type Authored } from "./authorMark";
import { currentAuthor } from "./authorName";

/** From `from` on, this customer belongs to `repId` (absent = back to us). `carry` = the balance
 * so far moved over to the new owner at that moment; otherwise it stays with the previous one. */
export interface RepSegment {
  repId?: string;
  from: string;
  carry: boolean;
}

export interface Client extends Authored {
  id: string;
  name: string;
  /** Optional - used for search and for the WhatsApp features elsewhere in the app, but never
   * required to create a client record. */
  phone?: string;
  /** Optional store-debt ceiling, in the currency of whichever invoice is being checked against it
   * (never converted/summed across currencies, same rule as every balance in this app) - when set,
   * InvoiceSection warns (never blocks) before a credit sale would push this client's own
   * same-currency store balance past it. Undefined means no ceiling was ever set. */
  creditLimit?: number;
  /** Whose customer this is over time (repClients.ts) - absent = ours, the old model. The last
   * segment is the current owner; a representative's customers owe HIM, and he owes us. */
  repSegments?: RepSegment[];
  /** 🤝 The rep's name put on / taken off the customer by hand (lib/clientRepLink.ts) - a label, never money. */
  repLinks?: Record<string, boolean>;
  /** 💱 «عملته»: the currency we deal with him in (lib/partyCurrency.ts). Absent = automatic, from
   * most of his devices' operations. */
  defaultCurrency?: LedgerCurrency;
  /** 🏷️ Categories given by hand (lib/clientCategories.ts: «عام» and his own) - 📡 ستارلينك comes from his
   * devices. One account whatever they are. */
  categories?: string[];
  /** ❔ Added with his number only (his Oct 30 2026 ask): `name` holds the number until a real name is typed. */
  noName?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** clientId -> Client. */
export type ClientStore = Record<string, Client>;

const STORAGE_KEY = "starnet_clients_v1";

export function loadClientStore(): ClientStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return parsed as ClientStore;
  } catch {
    return {};
  }
}

export function saveClientStore(store: ClientStore): void {
  if (typeof window === "undefined") return;
  const before = storedBefore(STORAGE_KEY);
  // ✍️ a new customer carries who added it (lib/authorMark.ts)
  const stamped = stampMap(before, store, currentAuthor());
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stamped));
  noteChanges("clients", before, stamped);
}

/** 🔗 Saves what a screen changed in the customers (`base` → `next`) onto the latest stored ones,
 * so an older in-memory copy never drops a customer added meanwhile (lib/storeMerge.ts). */
export function commitClientStore(base: ClientStore, next: ClientStore): ClientStore {
  if (typeof window === "undefined") return next;
  const stored = loadClientStore();
  const merged = stampMap(stored, mergeMap(stored, base, next), currentAuthor());
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  // 🔔 a customer edited / deleted is a notice (his Oct 14 2026 ask)
  noteChanges("clients", stored, merged);
  return merged;
}

// ---- Pure logic below - independent of localStorage, so this is what is actually unit-tested. ----

export function getClient(store: ClientStore, clientId: string | undefined): Client | undefined {
  if (!clientId) return undefined;
  return store[clientId];
}

/** Every client, sorted by name (Arabic-aware) for a stable, predictable picker list. */
export function listClients(store: ClientStore): Client[] {
  return Object.values(store).sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/** Case-insensitive substring match on name or phone. Empty query returns every client
 * (sorted), so the picker can show a full list before the operator starts typing. */
export function searchClients(store: ClientStore, query: string): Client[] {
  const q = query.trim().toLowerCase();
  const all = listClients(store);
  if (!q) return all;
  return all.filter(
    (client) => client.name.toLowerCase().includes(q) || (client.phone ?? "").toLowerCase().includes(q),
  );
}

export interface CreateClientInput {
  name: string;
  phone?: string;
  /** See Client.creditLimit's own doc. Floored at 0 like every other limit/rate in this app;
   * undefined or 0 both mean "no ceiling". */
  creditLimit?: number;
  /** Left out = keep his current one; `undefined` given = back to automatic. */
  defaultCurrency?: LedgerCurrency;
  /** 🏷️ Left out = keep his current ones. */
  categories?: string[];
  /** ❔ Left out = kept while the name stays the same (a new name clears it). */
  noName?: boolean;
}

function normalizeCreditLimit(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

export function createClient(store: ClientStore, input: CreateClientInput): { store: ClientStore; client: Client } {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `client-${Date.now()}-${Math.random()}`;
  const now = new Date().toISOString();
  const client: Client = {
    id,
    name: input.name.trim(),
    phone: input.phone?.trim() || undefined,
    creditLimit: normalizeCreditLimit(input.creditLimit),
    defaultCurrency: input.defaultCurrency,
    ...(input.categories?.length ? { categories: [...new Set(input.categories)] } : {}),
    ...(input.noName ? { noName: true } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return { store: { ...store, [id]: client }, client };
}

export function updateClient(store: ClientStore, clientId: string, patch: CreateClientInput): ClientStore {
  const existing = store[clientId];
  if (!existing) return store;
  const updated: Client = {
    ...existing,
    name: patch.name.trim(),
    phone: patch.phone?.trim() || undefined,
    creditLimit: normalizeCreditLimit(patch.creditLimit),
    defaultCurrency: "defaultCurrency" in patch ? patch.defaultCurrency : existing.defaultCurrency,
    categories: "categories" in patch ? (patch.categories?.length ? [...new Set(patch.categories)] : undefined) : existing.categories,
    noName: "noName" in patch ? patch.noName || undefined : patch.name.trim() === existing.name ? existing.noName : undefined,
    updatedAt: new Date().toISOString(),
  };
  return { ...store, [clientId]: updated };
}

/** How many devices/accounts currently point at this client - used to warn before a rename etc.
 * never used to infer a link, only to count an already-explicit one. */
export function countLinkedAccounts(accounts: { clientId?: string }[], clientId: string): number {
  return accounts.filter((account) => account.clientId === clientId).length;
}

/** Removes the client record itself. Never touches any device/account - the caller is
 * responsible for unlinking any account whose clientId pointed at this client (see
 * countLinkedAccounts) before or after calling this, so a device never keeps a clientId with no
 * matching record. Every ledger entry, allocation and exchange-rate snapshot on those devices
 * stays exactly as-is either way; this only ever removes the customer record itself, never any
 * financial history. A no-op (returns the same store) if the id isn't present. */
export function deleteClient(store: ClientStore, clientId: string): ClientStore {
  if (!store[clientId]) return store;
  const next = { ...store };
  delete next[clientId];
  return next;
}

/** The question asked before deleting a client: what they still owe (per currency, never
 * converted), how many devices get unlinked, and that every invoice and record stays. */
export function clientDeleteQuestion(
  name: string,
  linkedDevices: number,
  remainingByCurrency: Record<string, number>,
  currencyName: (code: string) => string = (code) => code,
): string {
  const owed = Object.entries(remainingByCurrency)
    .filter(([, v]) => Math.abs(v) > 0.005)
    .map(([c, v]) => `${v > 0 ? "عليه" : "له"} ${formatAmount(Math.abs(v))} ${currencyName(c)}`);
  const lines = [`حذف الزبون "${name}"؟`];
  if (owed.length > 0) lines.push(`⚠️ حسابه غير مسدَّد: ${owed.join("، ")}.`);
  if (linkedDevices > 0) lines.push(`سيُفك ارتباط ${linkedDevices} جهاز عنه (الأجهزة وعملياتها تبقى).`);
  lines.push("فواتيره وسجلاته السابقة تبقى محفوظة، ويُحذف اسمه من قائمة الزبائن فقط.");
  return lines.join("\n");
}
