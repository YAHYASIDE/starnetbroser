/**
 * 🗂️ What lives ONLY on a rep's phone - his notes on devices and customers, the payment promises he wrote, his customers (also the ones with
 * no device yet) and their categories - in one copy (his Dec 28 2026 choice «عندك تلقائيًا»: a rep's phone that breaks loses nothing, and the
 * rep taps nothing). His devices, sign-ins and money are not in it: they come from the operator anyway.
 *
 * The copy is sealed on his phone and kept on the operator's Cloudflare (repLinkPhone.ts writes it, repOwnKeep.ts carries it over a new link);
 * no screen of the operator shows it, and nothing of it joins the operator's own data. Pure.
 */

import { canonical } from "./deviceSync";
import { ACCOUNTS_KEY, CLIENTS_KEY, NOTES_KEY, PROMISES_KEY, type StoreValues } from "./repWorkspace";

const DEVICE_NOTES_KEY = "starnet_device_notes_v1";
const CATEGORIES_KEY = "starnet_client_categories_v1";
/** Record by id … */
const MAPS = [CLIENTS_KEY, NOTES_KEY, DEVICE_NOTES_KEY];
/** … and lists of records with an id. */
const LISTS = [PROMISES_KEY, CATEGORIES_KEY];
export const OWN_KEYS: readonly string[] = [...MAPS, ...LISTS];

export interface OwnCopy {
  v: 1;
  stores: StoreValues;
  /** Which customer each device has on his phone: device → customer. */
  on: Record<string, string>;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const withId = (v: unknown): (Rec & { id: string })[] => (Array.isArray(v) ? v.filter((r): r is Rec & { id: string } => isRec(r) && typeof r.id === "string") : []);

export function ownCopy(stores: StoreValues): OwnCopy {
  const out: OwnCopy = { v: 1, stores: {}, on: {} };
  for (const key of MAPS) if (isRec(stores[key]) && Object.keys(stores[key] as Rec).length > 0) out.stores[key] = stores[key];
  for (const key of LISTS) if (withId(stores[key]).length > 0) out.stores[key] = withId(stores[key]);
  const clients = isRec(stores[CLIENTS_KEY]) ? (stores[CLIENTS_KEY] as Rec) : {};
  for (const a of withId(stores[ACCOUNTS_KEY])) if (!a.deletedAt && typeof a.clientId === "string" && clients[a.clientId]) out.on[a.id] = a.clientId;
  return out;
}

export const ownText = (copy: OwnCopy): string => canonical(copy);
export const ownEmpty = (copy: OwnCopy): boolean => Object.keys(copy.stores).length === 0;

/** The copy without the devices' older notes: only when it would be too big for one record. */
export function lighterCopy(copy: OwnCopy): OwnCopy {
  const notes = copy.stores[DEVICE_NOTES_KEY];
  if (!isRec(notes)) return copy;
  const light = Object.fromEntries(Object.entries(notes).map(([id, n]) => (isRec(n) ? [id, Object.fromEntries(Object.entries(n).filter(([k]) => k !== "history"))] : [id, n])));
  return { ...copy, stores: { ...copy.stores, [DEVICE_NOTES_KEY]: light } };
}

export function readOwnCopy(text: string | null): OwnCopy | null {
  try {
    const got: unknown = JSON.parse(text ?? "");
    return isRec(got) && got.v === 1 && isRec(got.stores) && isRec(got.on) ? (got as unknown as OwnCopy) : null;
  } catch {
    return null;
  }
}

/** When a record was last written (every store here names it its own way). */
const writtenAt = (r: Rec): string => ["updatedAt", "resolvedAt", "noteAt", "pinnedAt", "createdAt"].reduce((max, f) => (typeof r[f] === "string" && (r[f] as string) > max ? (r[f] as string) : max), "");
const newer = (here: unknown, came: unknown): unknown => (isRec(here) && isRec(came) && writtenAt(came) > writtenAt(here) ? came : here);

function joinLists(here: unknown, came: unknown): unknown[] {
  const mine = withId(here);
  const theirs = new Map(withId(came).map((r) => [r.id, r]));
  const had = new Set(mine.map((r) => r.id));
  return [...mine.map((r) => (theirs.has(r.id) ? newer(r, theirs.get(r.id)) : r)), ...[...theirs.values()].filter((r) => !had.has(r.id))];
}

/**
 * Lays the copy on this phone: what is missing comes, a record that is on both stays in its newer writing, and nothing here is removed. A device
 * gets its customer only when it has none. Returns the stores that changed, or null.
 */
export function layOwn(stores: StoreValues, copy: OwnCopy): StoreValues | null {
  const out: StoreValues = {};
  const put = (key: string, value: unknown) => {
    if (canonical(value) !== canonical(stores[key] ?? (Array.isArray(value) ? [] : {}))) out[key] = value;
  };
  for (const key of MAPS) {
    if (!isRec(copy.stores[key])) continue;
    const next: Rec = { ...(isRec(stores[key]) ? (stores[key] as Rec) : {}) };
    for (const [id, came] of Object.entries(copy.stores[key] as Rec)) next[id] = !(id in next) ? came : Array.isArray(came) ? joinLists(next[id], came) : newer(next[id], came);
    put(key, next);
  }
  for (const key of LISTS) if (Array.isArray(copy.stores[key])) put(key, joinLists(stores[key], copy.stores[key]));
  const clients = (out[CLIENTS_KEY] ?? stores[CLIENTS_KEY]) as Rec | undefined;
  const list = Array.isArray(stores[ACCOUNTS_KEY]) ? (stores[ACCOUNTS_KEY] as unknown[]) : [];
  let linked = false;
  const accounts = list.map((a) => {
    if (!isRec(a) || a.deletedAt || a.clientId) return a;
    const id = copy.on[String(a.id)];
    const client = id ? clients?.[id] : undefined;
    if (!isRec(client) || client.deletedAt) return a;
    linked = true;
    return { ...a, clientId: id };
  });
  if (linked) out[ACCOUNTS_KEY] = accounts;
  return Object.keys(out).length > 0 ? out : null;
}
