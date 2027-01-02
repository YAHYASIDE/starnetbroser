/**
 * 📝 What he tells «كلاص» about one customer or one device (his Jan 2 2027 «نعم، وأراها»): the very notes of their cards (lib/clientNotes.ts,
 * lib/deviceNotes.ts), so he sees them there, they are in the backup and with the team, and never with a rep. «كلاص» reads them whenever it looks for
 * that customer or device; they are not sent with every command.
 */

import { addClientNote, deleteClientNote, loadClientNotes, saveClientNotes, sortedClientNotes, type ClientNotesStore } from "./clientNotes";
import { loadDeviceNotes, MAX_NOTE_LENGTH, saveDeviceNote, saveDeviceNotes, type DeviceNote, type DeviceNotesStore } from "./deviceNotes";
import { safeWords } from "./followUps";

const SHOWN = 4;
const oneLine = (t: string): string => safeWords(t.replace(/\s+/g, " ")).slice(0, MAX_NOTE_LENGTH);

/** The customer's notes in a line for the model; "" = none. */
export function clientNotesLine(clientId: string, store: ClientNotesStore = loadClientNotes()): string {
  return sortedClientNotes(store[clientId]).slice(0, SHOWN).map((n) => `${oneLine(n.text)} (${n.createdAt.slice(0, 10)})`).join(" ؛ ");
}

export function deviceNotesLine(deviceId: string, store: DeviceNotesStore = loadDeviceNotes()): string {
  const n = store[deviceId];
  return n?.text ? `${oneLine(n.text)}${n.noteAt ? ` (${n.noteAt.slice(0, 10)})` : ""}` : "";
}

/** Adds it to the customer's notes. Null = it is there already, or the phone did not take it. */
export function noteClient(clientId: string, text: string): string | null {
  const clean = oneLine(text);
  const before = loadClientNotes();
  if (!clean || (before[clientId] ?? []).some((n) => n.text === clean)) return null;
  const next = addClientNote(before, clientId, clean, new Date(), true);
  saveClientNotes(next);
  const id = next[clientId]!.at(-1)!.id;
  return (loadClientNotes()[clientId] ?? []).some((n) => n.id === id) ? id : null;
}

/** A device has one note: the new words go after his, and when both do not fit his goes to its log with its date. Null = there already. */
export function noteDevice(deviceId: string, text: string): { before?: DeviceNote } | null {
  const clean = oneLine(text);
  const store = loadDeviceNotes();
  const before = store[deviceId];
  if (!clean || before?.text?.includes(clean)) return null;
  const both = before?.text ? `${before.text} · ${clean}` : clean;
  try {
    saveDeviceNotes(saveDeviceNote(store, deviceId, { text: both.length <= MAX_NOTE_LENGTH ? both : clean, pin: false, klas: true }));
  } catch {
    return null;
  }
  return { ...(before ? { before } : {}) };
}

export const unnoteClient = (clientId: string, noteId: string): void => saveClientNotes(deleteClientNote(loadClientNotes(), clientId, noteId));

export function unnoteDevice(deviceId: string, before?: DeviceNote): void {
  const store = { ...loadDeviceNotes() };
  if (before) store[deviceId] = before;
  else delete store[deviceId];
  saveDeviceNotes(store);
}

export interface KlasNote {
  kind: "client" | "device";
  ownerId: string;
  noteId?: string;
  text: string;
  at: string;
}

/** Everything «كلاص» noted, newest first (components/KlasMemory.tsx). */
export function klasNotes(clients = loadClientNotes(), devices = loadDeviceNotes()): KlasNote[] {
  return [
    ...Object.entries(clients).flatMap(([ownerId, list]) => list.filter((n) => n.klas).map((n): KlasNote => ({ kind: "client", ownerId, noteId: n.id, text: n.text, at: n.createdAt }))),
    ...Object.entries(devices).flatMap(([ownerId, n]): KlasNote[] => (n.klas && n.text ? [{ kind: "device", ownerId, text: n.text, at: n.noteAt ?? "" }] : [])),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

/** 🗑 on that list. A device's goes to its log, as when he empties it on the card. */
export function dropKlasNote(n: KlasNote): void {
  if (n.kind === "client") unnoteClient(n.ownerId, n.noteId!);
  else saveDeviceNotes(saveDeviceNote(loadDeviceNotes(), n.ownerId, { text: "", pin: false }));
}
