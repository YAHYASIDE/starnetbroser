/**
 * 📇 The phone's own contacts (native PhoneContacts.java): read and written only on his main phone, only after he allowed it and pressed «موافق».
 * The names never leave the phone. The background page has the same through its bridge, so a customer added elsewhere is saved with the app closed.
 */

import { LocalBrowser } from "@starnet/local-browser-plugin";
import { commitClientStore, loadClientStore, updateClient, type Client } from "./clientStore";
import { CLIENT_NUMBERS_KEY, giveNumbers, loadClientNumbers, numbersStarted, saveClientNumbers } from "./clientNumbers";
import { afterWrite, outOfStep, stepPlan, undoWrites, writesOf, type ContactState, type ContactWrite, type PhoneContact, type PlanRow } from "./contactPlan";
import { writeCount } from "./linkDirty";
import { isRunningInAndroidApp } from "./localBrowser";
import { lineAllowed } from "./moneyLineRun";
import { hiddenRepIds, visibleClients } from "./repSeparation";
import { loadRepresentativeStore } from "./repStore";

const STATE_KEY = "starnet.contactNames";
/** Written to the phone at once: a long list shows how far it is. */
const AT_ONCE = 30;

interface ContactsAnswer {
  granted?: boolean;
  list?: PhoneContact[];
  failed?: string[];
  error?: string;
}
type Ask = { do: "status" | "ask" | "read" } | { do: "write"; items: ContactWrite[] };
type Bridge = { phoneContacts?: (arg: string) => string };

/** Null = not on a phone, or an older build. */
export async function askContacts(ask: Ask): Promise<ContactsAnswer | null> {
  const arg = JSON.stringify(ask);
  try {
    const bridge = (window as unknown as { StarnetLinkBg?: Bridge }).StarnetLinkBg;
    if (typeof bridge?.phoneContacts === "function") return JSON.parse(bridge.phoneContacts(arg)) as ContactsAnswer;
    if (!isRunningInAndroidApp()) return null;
    return (await LocalBrowser.phoneContacts({ arg })).answer as ContactsAnswer;
  } catch {
    return null;
  }
}

/** Null = not allowed, or they could not be read. */
export async function readContacts(): Promise<PhoneContact[] | null> {
  const a = await askContacts({ do: "read" });
  return a?.granted && Array.isArray(a.list) ? a.list : null;
}

export function loadContactState(): ContactState | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(STATE_KEY) ?? "null") as ContactState | null;
    return v && typeof v.done === "object" && v.done ? v : null;
  } catch {
    return null;
  }
}

function saveContactState(state: ContactState | null): void {
  if (state) window.localStorage.setItem(STATE_KEY, JSON.stringify(state));
  else window.localStorage.removeItem(STATE_KEY);
}

export function setContactsInStep(on: boolean): ContactState | null {
  const s = loadContactState();
  if (!s) return null;
  const next = { ...s, on };
  saveContactState(next);
  return next;
}

/** The customers that get a number: all he sees (a rep's customers he chose to hide are the rep's). */
export function customersNow(): Client[] {
  return visibleClients(Object.values(loadClientStore()), hiddenRepIds(loadRepresentativeStore()));
}

async function write(items: ContactWrite[], progress?: (written: number) => void): Promise<Set<string>> {
  const failed = new Set<string>();
  for (let i = 0; i < items.length; i += AT_ONCE) {
    const part = items.slice(i, i + AT_ONCE);
    const a = await askContacts({ do: "write", items: part });
    for (const id of a?.granted && Array.isArray(a.failed) ? a.failed : part.map((w) => w.id)) failed.add(id);
    progress?.(Math.min(items.length, i + AT_ONCE));
  }
  return failed;
}

/** A customer known by phone only takes the name their contact has. */
function takeNames(rows: PlanRow[]): void {
  const base = loadClientStore();
  let named = base;
  for (const r of rows) {
    const c = named[r.id];
    if (r.takeName && c?.noName) named = updateClient(named, r.id, { name: r.takeName, phone: c.phone, creditLimit: c.creditLimit, noName: false });
  }
  if (named !== base) commitClientStore(base, named);
}

/** «✅ موافق»: the numbers become the customers', and the contacts take their names. Returns the customers whose contact could not be written. */
export async function approveContacts(rows: PlanRow[], left: PlanRow[], progress?: (written: number) => void): Promise<Set<string>> {
  takeNames(rows);
  const failed = await write(writesOf(rows), progress);
  const had = loadContactState() ?? { on: true, at: new Date().toISOString(), done: {} };
  saveContactState(afterWrite({ ...had, on: true }, rows, failed, left));
  return failed;
}

/** «↩️ أرجع الأسماء القديمة»: how many came back; null = the contacts could not be read. */
export async function bringNamesBack(progress?: (written: number) => void): Promise<{ back: number; failed: number } | null> {
  const state = loadContactState();
  const contacts = state && (await readContacts());
  if (!state || !contacts) return null;
  const items = undoWrites(state, contacts);
  const failed = await write(items, progress);
  // what could not be brought back is kept, to be tried again
  saveContactState({ on: false, at: state.at, done: Object.fromEntries(Object.entries(state.done).filter(([id]) => failed.has(id))) });
  return { back: items.filter((i) => !failed.has(i.id)).length, failed: failed.size };
}

const STORES = ["starnet_clients_v1", CLIENT_NUMBERS_KEY, "starnet_representatives_v1"] as const;
/** Looked at again after this long even if nothing was seen to change (it costs little: the contacts themselves are not read). */
const AGAIN_MS = 10 * 60_000;
let seen = { count: -1, at: 0 };
let tried = "";

/** One look: a new customer gets a number, and the contacts follow what changed in STAR NET. True = something was written. */
export async function contactRound(force = false): Promise<boolean> {
  if (!lineAllowed()) return false;
  const count = writeCount(STORES);
  if (!force && count === seen.count && Date.now() - seen.at < AGAIN_MS) return false;
  seen = { count, at: Date.now() };
  const before = loadClientNumbers();
  if (!numbersStarted(before)) return false;
  const clients = customersNow();
  const numbers = giveNumbers(before, clients, new Date().toISOString());
  const given = numbers !== before;
  if (given) saveClientNumbers(numbers);
  const state = loadContactState();
  if (!state?.on) return given;
  const changed = outOfStep(clients, numbers, state);
  // the same ones again (two customers on one phone, a contact it may not write): not read over and over
  const key = changed.map((c) => `${c.id}|${c.name}|${c.phone}`).join("\n");
  if (changed.length === 0 || (key === tried && !force)) return given;
  const contacts = await readContacts();
  if (!contacts) return given;
  tried = key;
  const rows = stepPlan(clients, changed, contacts, numbers, state);
  if (rows.length === 0) return given;
  takeNames(rows);
  const failed = await write(writesOf(rows));
  saveContactState(afterWrite(loadContactState() ?? state, rows, failed));
  return true;
}
