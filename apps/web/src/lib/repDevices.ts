/**
 * 🔑 «الأجهزة والجلسات فقط» (his Dec 13 2026 ask, about the rep «الحسين»): take ALL of a rep's devices with their
 * Starlink sessions (and the mailbox's), signed in, without his customers and without any money.
 *
 * The rep's normal «تسجيلاتي» file carries only what changed since his last copy, and sessions only for the devices in it -
 * a device that was already in his copy never sends its session. This is a second file (the same encrypted kind, with a
 * `devices` list): every live device on his phone, each WITHOUT its customer (`clientId`) and the money fields, and
 * every session. The operator sees a preview first (`planRepDevices`) and confirms; the rest of the inbox, his earlier
 * decisions and the rep's customers / operations are never touched.
 *
 * His choices (Dec 13 2026): new devices stay under the rep («أضافه المندوب»); the customer's NAME written on the device
 * card stays as text; a device with no session in the file is left (not installed) until the rep signs in and sends again.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { sameDishAs } from "./duplicates";
import type { RepChangeSet } from "./repChanges";
import { ACCOUNTS_KEY, CLIENTS_KEY, MONEY_DEVICE_FIELDS, withRepClientNames, type StoreValues } from "./repWorkspace";
import { isSignedInSession } from "./sessionTicket";

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const nameOf = (r: Rec | undefined) => str(r?.name) || "جهاز";

/** Rep side: every live device (not deleted, not archived) as it goes in the file - its customer link and money fields
 * removed, the customer's NAME kept as the text on the card (`repClientName`). */
export function repDevicesOf(stores: StoreValues): Record<string, Rec> {
  const out: Record<string, Rec> = {};
  for (const device of withRepClientNames(stores[ACCOUNTS_KEY], stores[CLIENTS_KEY])) {
    if (device.deletedAt || device.archivedAt || typeof device.id !== "string" || !device.id) continue;
    const copy: Rec = { ...device };
    delete copy.clientId;
    for (const f of MONEY_DEVICE_FIELDS) delete copy[f];
    out[device.id] = copy;
  }
  return out;
}

/** Whether a payload's `devices` is a usable devices list (a normal changes file has none). */
export function hasDevicesList(devices: unknown): devices is Record<string, Rec> {
  return Boolean(devices) && typeof devices === "object" && !Array.isArray(devices) && Object.values(devices as object).every((d) => d && typeof d === "object");
}

export interface DeviceMatch {
  /** The operator's device it is (same id, else the same KIT / email), or null for a new one. */
  ownerId: string | null;
  /** The operator has it in his trash (by id): never brought back from here. */
  trashed: boolean;
  /** The operator has it in his archive: he brings it back himself. */
  archived?: true;
}

/** Which of the operator's devices each of the file's is (one in his archive only when no other one is it). */
export function matchOwners(devices: Record<string, Rec>, ownerAccounts: StarlinkAccountSummary[]): Record<string, DeviceMatch> {
  const live = ownerAccounts.filter((a) => !a.deletedAt && !a.archivedAt);
  const archived = ownerAccounts.filter((a) => !a.deletedAt && a.archivedAt);
  const out: Record<string, DeviceMatch> = {};
  for (const [id, device] of Object.entries(devices)) {
    const byId = ownerAccounts.find((a) => a.id === id);
    if (byId) {
      out[id] = byId.deletedAt ? { ownerId: null, trashed: true } : { ownerId: byId.id, trashed: false, ...(byId.archivedAt ? { archived: true as const } : {}) };
      continue;
    }
    const draft = { ...(device as unknown as StarlinkAccountSummary), id };
    const same = sameDishAs(draft, live) ?? sameDishAs(draft, archived);
    out[id] = { ownerId: same ? same.account.id : null, trashed: false, ...(same?.account.archivedAt ? { archived: true as const } : {}) };
  }
  return out;
}

export interface RepDevicesPlan {
  /** New to the operator, with a session in the file: installed (under the rep). */
  install: { id: string; name: string; /** installed without a Starlink session (the sync keeps every new device) */ bare?: true }[];
  /** The operator has it but it is signed out, and the file has a session: takes it. */
  lend: { fileId: string; ownerId: string; name: string }[];
  /** The operator has it and it is signed in: nothing changes, his session stays. */
  keep: { id: string; name: string }[];
  /** No Starlink sign-in in the file: left (a new device is not installed). `onOwner`: he has the device, signed out. */
  noSession: { id: string; name: string; onOwner: boolean }[];
  /** In the operator's trash: only «↩️ استرجاع» brings it back. */
  trashed: { id: string; name: string }[];
}

export function planRepDevices(devices: Record<string, Rec>, sessions: Record<string, Record<string, string>>, matches: Record<string, DeviceMatch>, ownerSignedIn: Set<string>, opts: { installBare?: boolean } = {}): RepDevicesPlan {
  const plan: RepDevicesPlan = { install: [], lend: [], keep: [], noSession: [], trashed: [] };
  for (const [id, device] of Object.entries(devices)) {
    const name = nameOf(device);
    const match = matches[id] ?? { ownerId: null, trashed: false };
    const hasSession = isSignedInSession(sessions[id]);
    if (match.trashed) plan.trashed.push({ id, name });
    else if (match.ownerId) {
      if (ownerSignedIn.has(match.ownerId)) plan.keep.push({ id, name });
      else if (hasSession) plan.lend.push({ fileId: id, ownerId: match.ownerId, name });
      else plan.noSession.push({ id, name, onOwner: true });
    } else if (hasSession) plan.install.push({ id, name });
    else if (opts.installBare) plan.install.push({ id, name, bare: true });
    else plan.noSession.push({ id, name, onOwner: false });
  }
  return plan;
}

/** The new devices as a change set for `applyRepChangeSet` (it strips the customer link again and marks them «أضافه المندوب»). */
export function devicesChangeSet(devices: Record<string, Rec>, ids: string[]): RepChangeSet {
  return { [ACCOUNTS_KEY]: { set: Object.fromEntries(ids.filter((id) => devices[id]).map((id) => [id, devices[id]!])), removed: [] } };
}

/** The Starlink sessions to put in: each new device's own (and its mailbox's), and each lent one under the operator's id. */
export function sessionsToImport(plan: RepDevicesPlan, sessions: Record<string, Record<string, string>>): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const { id } of plan.install) {
    if (sessions[id]) out[id] = sessions[id]!;
    if (sessions[`mail:${id}`]) out[`mail:${id}`] = sessions[`mail:${id}`]!;
  }
  for (const { fileId, ownerId } of plan.lend) {
    if (sessions[fileId]) out[ownerId] = sessions[fileId]!;
    if (sessions[`mail:${fileId}`]) out[`mail:${ownerId}`] = sessions[`mail:${fileId}`]!;
  }
  return out;
}

/** One line for the operator / the rep: «📡 جديدة 3 · 🔑 تأخذ الجلسة 2 · …». */
export function describePlan(plan: RepDevicesPlan): string {
  return [
    plan.install.length ? `📡 جديدة تُثبَّت ${plan.install.length}` : "",
    plan.lend.length ? `🔑 تأخذ الجلسة ${plan.lend.length}` : "",
    plan.keep.length ? `✓ مسجّلة عندك ${plan.keep.length}` : "",
    plan.noSession.length ? `⚠️ بلا جلسة ${plan.noSession.length}` : "",
    plan.trashed.length ? `🗑️ في محذوفاتك ${plan.trashed.length}` : "",
  ]
    .filter(Boolean)
    .join(" · ") || "لا شيء";
}
