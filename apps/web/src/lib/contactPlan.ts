/**
 * 📇 The customers and the phone's contacts, side by side (his Jan 1 2027 ask): which contact is which customer (by phone), what each would be called
 * («SL-KIT 57 محمد»), and what fits nowhere. Nothing is changed here; he reviews the list and agrees (app/contacts). Pure.
 */

import type { Client } from "./clientStore";
import { internationalPhone } from "./contactsExport";
import { hasMark, numberedName, parseCode, plainName, type ClientNumbers } from "./clientNumbers";

/** As the phone gives it (native PhoneContacts.java): its id there, its name, its numbers. */
export interface PhoneContact {
  c: string;
  n: string;
  p: string[];
}

export interface PlanRow {
  /** The customer. */
  id: string;
  n: number;
  /** The name after «موافق». */
  to: string;
  /** International, to write in a new contact. */
  phone: string;
  /** same = already so; add = not in the contacts; rename; phone = their new number goes into the contact they have. */
  kind: "same" | "add" | "rename" | "phone";
  contacts: { c: string; n: string }[];
  /** STAR NET knew only the number; the contact has the name. */
  takeName?: string;
}

export interface Unlinked {
  noPhone: Client[];
  /** One phone at two customers, or one contact that holds two customers' phones. */
  shared: { phone: string; clients: Client[] }[];
  /** Contacts he named SL-KIT that are no customer. */
  strangers: PhoneContact[];
}

/** Digits only, no «00» and no zeros before them. */
const digits = (v: string | undefined) => (v ?? "").replace(/\D/g, "").replace(/^0+/, "");
const key = (v: string | undefined) => {
  const d = digits(v);
  return d.length >= 8 ? d.slice(-8) : "";
};
/** One phone, with or without its country; two countries with the same last digits are two phones. */
export const samePhone = (a: string | undefined, b: string | undefined): boolean => {
  const [x, y] = [digits(a), digits(b)];
  return x.length >= 8 && y.length >= 8 && (x.endsWith(y) || y.endsWith(x));
};

function finder(contacts: PhoneContact[]): (phone: string | undefined) => PhoneContact[] {
  const by = new Map<string, PhoneContact[]>();
  for (const c of contacts) {
    for (const k of new Set(c.p.map(key))) {
      if (!k) continue;
      const list = by.get(k);
      if (list) list.push(c);
      else by.set(k, [c]);
    }
  }
  return (phone) => (by.get(key(phone)) ?? []).filter((c) => c.p.some((p) => samePhone(p, phone)));
}

const older = (a: Client, b: Client) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id);

/** The number a customer has already: on their contact, else in their own name. Two with one number: the one added first. */
export function numbersHeNamed(clients: Client[], contacts: PhoneContact[]): { wanted: Map<string, number>; held: number[] } {
  const find = finder(contacts);
  const wanted = new Map<string, number>();
  const used = new Set<number>();
  const take = (c: Client, n: number | null | undefined) => {
    if (!n || wanted.has(c.id) || used.has(n)) return;
    used.add(n);
    wanted.set(c.id, n);
  };
  const sorted = [...clients].sort(older);
  for (const c of sorted) for (const contact of find(c.phone)) take(c, parseCode(contact.n));
  for (const c of sorted) take(c, parseCode(c.name));
  const held = contacts.map((c) => parseCode(c.n)).filter((n): n is number => n !== null && !used.has(n));
  return { wanted, held: [...new Set(held)].sort((a, b) => a - b) };
}

const isName = (text: string) => /\p{L}{2}/u.test(text);

/** `known`: every customer, those hidden from his lists too, so their contacts are not called strangers. */
export function contactPlan(clients: Client[], contacts: PhoneContact[], numbers: ClientNumbers, known: Client[] = clients): { rows: PlanRow[] } & Unlinked {
  const find = finder(contacts);
  const groups = new Map<string, Client[]>();
  const noPhone: Client[] = [];
  const sorted = [...clients].sort((a, b) => (numbers[a.id]?.n ?? 1e9) - (numbers[b.id]?.n ?? 1e9) || older(a, b));
  for (const c of sorted) {
    if (!key(c.phone)) {
      noPhone.push(c);
      continue;
    }
    const k = key(c.phone);
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  const shared: Unlinked["shared"] = [];
  const clash = new Set<string>();
  const together = (phone: string, who: Client[]) => {
    if (who.every((c) => clash.has(c.id))) return;
    who.forEach((c) => clash.add(c.id));
    shared.push({ phone, clients: who });
  };
  for (const list of groups.values()) {
    for (const c of list) {
      const same = list.filter((o) => samePhone(o.phone, c.phone));
      if (same.length > 1) together(c.phone!, same);
    }
  }
  const holder = new Map<string, Client>();
  for (const c of sorted) {
    for (const contact of find(c.phone)) {
      const first = holder.get(contact.c);
      if (!first) holder.set(contact.c, c);
      else if (first.id !== c.id && !samePhone(first.phone, c.phone)) together(contact.n, [first, c]);
    }
  }
  const rows: PlanRow[] = [];
  for (const c of sorted) {
    const n = numbers[c.id]?.n;
    const phone = key(c.phone) ? internationalPhone(c.phone) : null;
    if (n === undefined || !phone || clash.has(c.id)) continue;
    const his = find(c.phone).map((x) => ({ c: x.c, n: x.n }));
    const takeName = c.noName ? his.map((x) => plainName(x.n)).find(isName) : undefined;
    const to = numberedName(takeName ? { name: takeName } : c, n);
    rows.push({ id: c.id, n, to, phone, kind: his.length === 0 ? "add" : his.every((x) => x.n === to) ? "same" : "rename", contacts: his, ...(takeName ? { takeName } : {}) });
  }
  const mine = finder(contacts);
  const ours = new Set(known.flatMap((c) => mine(c.phone).map((x) => x.c)));
  return { rows, noPhone, shared, strangers: contacts.filter((c) => hasMark(c.n) && !ours.has(c.c)) };
}

// ---- «الاسمان معًا دائمًا» ----

/** What this phone did with a customer's contact. */
export interface ContactDone {
  to: string;
  phone: string;
  /** The names before the first change, to bring them back. */
  was?: { c: string; n: string }[];
  /** He unticked them: their contact is his own business. */
  skip?: true;
}

/** Kept on this phone alone: the contacts are its own. */
export interface ContactState {
  /** Changes in STAR NET reach the contacts by themselves. */
  on: boolean;
  at: string;
  done: Record<string, ContactDone>;
}

/** Customers whose name or phone is not what was last written in the contacts: only then the contacts are read. */
export function outOfStep(clients: Client[], numbers: ClientNumbers, state: ContactState): Client[] {
  return clients.filter((c) => {
    const n = numbers[c.id]?.n;
    const d = state.done[c.id];
    const phone = key(c.phone) ? internationalPhone(c.phone) : null;
    return n !== undefined && phone !== null && !d?.skip && (d?.to !== numberedName(c, n) || d.phone !== phone);
  });
}

/** The rows of those only; a new phone goes into the contact they have, so the old conversation keeps its name too. */
export function stepPlan(all: Client[], changed: Client[], contacts: PhoneContact[], numbers: ClientNumbers, state: ContactState): PlanRow[] {
  const find = finder(contacts);
  const ids = new Set(changed.map((c) => c.id));
  return contactPlan(all, contacts, numbers).rows
    .filter((r) => ids.has(r.id))
    .map((r) => {
      const before = state.done[r.id];
      if (r.kind !== "add" || !before || before.phone === r.phone) return r;
      const old = find(before.phone).filter((c) => c.n === before.to);
      return old.length ? { ...r, kind: "phone" as const, contacts: old.slice(0, 1).map((c) => ({ c: c.c, n: c.n })) } : r;
    });
}

export type ContactWrite = { id: string; op: "name"; c: string; name: string } | { id: string; op: "add"; name: string; phone: string } | { id: string; op: "phone"; c: string; phone: string };

export function writesOf(rows: PlanRow[]): ContactWrite[] {
  return rows.flatMap((r): ContactWrite[] => {
    if (r.kind === "add") return [{ id: r.id, op: "add", name: r.to, phone: r.phone }];
    const names = r.contacts.filter((c) => c.n !== r.to).map((c) => ({ id: r.id, op: "name" as const, c: c.c, name: r.to }));
    return r.kind === "phone" ? [...names, { id: r.id, op: "phone", c: r.contacts[0]!.c, phone: r.phone }] : names;
  });
}

/** After the phone answered: `failed` = customers whose contact it could not write (they stay to be tried again). */
export function afterWrite(state: ContactState, rows: PlanRow[], failed: Set<string>, skipped: PlanRow[] = []): ContactState {
  const done = { ...state.done };
  for (const r of rows) {
    if (failed.has(r.id)) continue;
    const had = done[r.id];
    const first = had?.was ?? [];
    const was = [...first, ...r.contacts.filter((c) => c.n !== r.to && c.n !== had?.to && !first.some((w) => w.c === c.c))];
    done[r.id] = { to: r.to, phone: r.phone, ...(was.length ? { was } : {}) };
  }
  for (const r of skipped) done[r.id] = { ...done[r.id], to: done[r.id]?.to ?? r.to, phone: r.phone, skip: true };
  return { ...state, done };
}

/** «↩️ أرجع الأسماء القديمة»: only names that are still as the app wrote them. */
export function undoWrites(state: ContactState, contacts: PhoneContact[]): ContactWrite[] {
  const now = new Map(contacts.map((c) => [c.c, c.n]));
  return Object.entries(state.done).flatMap(([id, d]) => (d.was ?? []).filter((w) => w.n.trim() && now.get(w.c) === d.to).map((w) => ({ id, op: "name" as const, c: w.c, name: w.n })));
}
