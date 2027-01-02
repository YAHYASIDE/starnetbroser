/**
 * 🔢 «SL-KIT 57» (his Jan 1 2027 ask: «كل زبون مربوط بجهة اتصاله التي في الواتساب، بنفس الاسم ونفس الرقم»): every customer has one number for good,
 * written before their name on their card, in the phone's contacts and so over their WhatsApp conversation. A number is never given twice, not even
 * after its customer is deleted. Business data `starnet_client_numbers_v1` (backup + team link); only the main phone gives numbers out
 * (lib/contactSync.ts), so two phones never give the same one. A store of its own: an older phone would drop a field it does not know.
 */

import type { Client } from "./clientStore";

export const CLIENT_NUMBERS_KEY = "starnet_client_numbers_v1";

export interface ClientNumber {
  n: number;
  /** ISO, when it was given. */
  at: string;
}

/** Customer id → number; `held:<n>` = a contact he named «SL-KIT <n>» that is no customer: nobody else gets that number. */
export type ClientNumbers = Record<string, ClientNumber>;

const HELD = "held:";
const MOST = 99_999;
const heldId = (n: number) => `${HELD}${n}`;

const latin = (text: string) =>
  text.replace(/[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u2069\uFEFF]/g, "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/** «SL-KIT 57», with any sign or space he wrote between them; a longer number (a phone, a real KIT) is not one. */
const CODE = /(?<![A-Z0-9])SL[\s._–-]*KIT[\s._#:–-]*(\d{1,5})(?![\dA-Z])/i;
const MARK = /(?<![A-Z0-9])SL[\s._–-]*KIT(?![A-Z])(?:[\s._#:–-]*\d{1,5}(?![\dA-Z]))?/i;

export const codeOf = (n: number): string => `SL-KIT ${String(n).padStart(2, "0")}`;

/** The number in a name or over a conversation; null = none. */
export function parseCode(text: string | undefined): number | null {
  const m = CODE.exec(latin(text ?? ""));
  const n = m ? Number(m[1]) : 0;
  return n > 0 ? n : null;
}

export const hasMark = (text: string | undefined): boolean => MARK.test(latin(text ?? ""));

/** The name without «SL-KIT 57». */
export const plainName = (name: string): string =>
  hasMark(name) ? latin(name).replace(MARK, " ").replace(/\s+/g, " ").replace(/^[\s._:,–-]+|[\s._:,–-]+$/g, "") : name.trim();

/** «SL-KIT 57 محمد» - on the card and in the contacts alike; a customer known by phone only has just the number. */
export function numberedName(client: Pick<Client, "name" | "noName">, n: number | undefined): string {
  if (n === undefined) return client.name;
  return client.noName ? codeOf(n) : `${codeOf(n)} ${plainName(client.name)}`.trim();
}

/** What he looks for is a number: «57», «SL-KIT 57», «kit 57», «#57». */
export function codeQuery(query: string): number | null {
  const m = /^(?:(?:SL)?[\s._–-]*KIT[\s._#:–-]*|#\s*)?0*(\d{1,5})$/i.exec(latin(query).trim());
  const n = m ? Number(m[1]) : 0;
  return n > 0 ? n : null;
}

/** What a list of choices shows and searches beside a customer's name: «SL-KIT 57 · 222…». */
export const clientHint = (client: Pick<Client, "id" | "phone">, numbers: ClientNumbers): string | undefined =>
  [numbers[client.id] ? codeOf(numbers[client.id]!.n) : "", client.phone ?? ""].filter(Boolean).join(" · ") || undefined;

/** The customer whose number it is stands first (all their devices, in a list of devices); the rest keep their order. */
export function codeFirst<T>(list: T[], query: string, idOf: (item: T) => string | undefined, numbers: ClientNumbers): T[] {
  const n = codeQuery(query);
  if (n === null) return list;
  const his = (item: T) => numbers[idOf(item) ?? ""]?.n === n;
  return list.some(his) ? [...list.filter(his), ...list.filter((item) => !his(item))] : list;
}

/** The customers with their number before the name, for lists that show and search names. Only to look at: never saved. */
export function withNumbers<C extends Pick<Client, "name" | "noName">>(store: Record<string, C>, numbers: ClientNumbers): Record<string, C> {
  if (!numbersStarted(numbers)) return store;
  return Object.fromEntries(Object.entries(store).map(([id, c]) => [id, numbers[id] ? { ...c, name: numberedName(c, numbers[id]!.n) } : c]));
}

const older = (a: { createdAt?: string; id: string }, b: { createdAt?: string; id: string }) =>
  (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id);

/**
 * A number for every one of `clients` that has none: the one their contact carries already (`wanted`), else the lowest never given, the customer added
 * first first. `held`: numbers of contacts that are no customer. The same store when there is nothing to do.
 */
export function giveNumbers(
  numbers: ClientNumbers,
  clients: Pick<Client, "id" | "createdAt">[],
  now: string,
  wanted: Map<string, number> = new Map(),
  held: number[] = [],
): ClientNumbers {
  const out: ClientNumbers = {};
  const taken = new Set<number>();
  const again: string[] = [];
  // one number at two customers (two copies of the data joined): who had it first keeps it
  const given = Object.entries(numbers).sort(([a, x], [b, y]) => Number(a.startsWith(HELD)) - Number(b.startsWith(HELD)) || x.at.localeCompare(y.at) || a.localeCompare(b));
  for (const [id, v] of given) {
    if (taken.has(v.n)) {
      if (!id.startsWith(HELD)) again.push(id);
      continue;
    }
    taken.add(v.n);
    out[id] = v;
  }
  const known = new Set(clients.map((c) => c.id));
  const need = clients.filter((c) => !out[c.id]).sort(older);
  for (const c of need) {
    const n = wanted.get(c.id);
    if (!n || n > MOST || out[c.id]) continue;
    // his own contact had it while it was not yet a customer
    if (out[heldId(n)]) delete out[heldId(n)];
    else if (taken.has(n)) continue;
    taken.add(n);
    out[c.id] = { n, at: now };
  }
  for (const n of held) {
    if (taken.has(n) || n > MOST) continue;
    taken.add(n);
    out[heldId(n)] = { n, at: now };
  }
  let next = 1;
  for (const id of [...need.map((c) => c.id), ...again.filter((id) => !known.has(id))]) {
    if (out[id]) continue;
    while (taken.has(next)) next++;
    taken.add(next);
    out[id] = { n: next, at: now };
  }
  const changed = Object.keys(out).length !== Object.keys(numbers).length || Object.entries(out).some(([id, v]) => numbers[id]?.n !== v.n);
  return changed ? out : numbers;
}

// ---- storage ----

let read: { raw: string | null; value: ClientNumbers } = { raw: null, value: {} };

export function loadClientNumbers(): ClientNumbers {
  if (typeof window === "undefined") return {};
  const raw = window.localStorage.getItem(CLIENT_NUMBERS_KEY);
  if (raw === read.raw) return read.value;
  let value: ClientNumbers = {};
  try {
    const v = JSON.parse(raw ?? "{}") as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      value = Object.fromEntries(Object.entries(v as ClientNumbers).filter(([, x]) => Number.isInteger(x?.n) && x.n > 0 && typeof x.at === "string"));
    }
  } catch {
    // unreadable: as if none was given (nothing is written over it until he agrees again)
  }
  read = { raw, value };
  return value;
}

export function saveClientNumbers(numbers: ClientNumbers): void {
  window.localStorage.setItem(CLIENT_NUMBERS_KEY, JSON.stringify(numbers));
}

/** Numbers are given only after he agreed once. */
export const numbersStarted = (numbers: ClientNumbers): boolean => Object.keys(numbers).length > 0;
