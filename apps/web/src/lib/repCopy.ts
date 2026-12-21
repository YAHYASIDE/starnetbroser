/**
 * 📋 «نسخة المندوب»: everything about one representative's devices, sent from the operator's
 * phone to the rep's app (through the reps bot, encrypted with the rep's own code - the same code
 * his «وضع المندوب» already uses). The rep opens the file in STAR NET and sees his devices exactly
 * as the operator does: status, dates, the customer, every amount, his share - and opens each
 * device's Starlink account, whose session travels inside the file.
 *
 * Each new copy REPLACES the old one: a device moved to another rep (or a rep stopped) simply isn't
 * in the next copy, and the rep's app removes it - with its Starlink session.
 *
 * Pure helpers + the rep-side store (`starnet_` data on the rep's phone).
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { knownDevicesOf, type KnownDevices } from "./duplicates";
import { decryptBackup, encryptBackup, encryptBackupFileSliced, WrongPasswordError, type EncryptedBackup } from "./backupCrypto";
import type { Pace } from "./pacer";
import { boundCopyKey } from "./repDeviceTransfer";
import { computeBalanceByCurrency, type LedgerByAccount, type LedgerEntry } from "./ledgerStore";
import { buildProfitRows, type ProfitRow } from "./profitStatement";
import { entryForRep } from "./repPrice";
import type { LiveSyncShare } from "./liveSyncConfig";
import type { FlagLink } from "./repFlags";
import type { RepSyncConfig } from "./repSync";

/** url -> cookie string, as exportSessionCookies gives it. */
export type DeviceCookies = Record<string, string>;

export interface RepCopyDevice {
  account: StarlinkAccountSummary;
  /** Every operation of the device (shipments and payments), as the operator has them. */
  entries: LedgerEntry[];
  clientName?: string;
  clientPhone?: string;
}

export interface RepCopy {
  repId: string;
  repName: string;
  commissionPercent: number;
  /** ISO time the operator made this copy - an older file never replaces a newer copy. */
  sentAt: string;
  devices: RepCopyDevice[];
  /** 1 USD in each registered currency (for showing amounts in أوقية / سيفا). */
  rates: Record<string, number>;
  /** The rep's slice of the app's own stores (lib/repWorkspace.ts) - the full app runs on it. */
  stores?: Record<string, unknown>;
  /** store|path -> version: his recordings the operator rejected (his phone drops them). */
  rejected?: Record<string, string>;
  /** The operator's other devices, as fingerprints only - his add dialog warns on a duplicate. */
  known?: KnownDevices;
  /** ☁️ The operator's Firebase for the live link (liveSyncConfig.ts) - his phone joins it. */
  liveSync?: LiveSyncShare;
  /** 🔑 The features the operator gave him (lib/repPermissions.ts); absent in an older copy = the base list. */
  permissions?: string[];
  /** 🚩 His warnings' channel on the operator's Firebase (repFlags.ts) - absent until the operator has one. */
  flagLink?: FlagLink;
  /** 🔄 The reps' Cloudflare box (lib/repSync.ts): the Worker's address + this rep's own token - absent until the operator issues one. */
  repSync?: RepSyncConfig;
  /** 📞 The operator's call relay (lib/callIce.ts) - so his calls get through too. */
  callTurn?: string;
}

export interface RepCopyPayload extends RepCopy {
  /** accountId (or "mail:<accountId>") -> its session. */
  sessions: Record<string, DeviceCookies>;
}

export interface RepCopyInput {
  repId: string;
  repName: string;
  commissionPercent: number;
  accounts: StarlinkAccountSummary[];
  ledger: LedgerByAccount;
  clients: Record<string, { name: string; phone?: string }>;
  rates: Record<string, number>;
  now?: Date;
}

/** The rep's devices: linked to him, not deleted or archived. */
export function repCopyAccounts(accounts: StarlinkAccountSummary[], repId: string): StarlinkAccountSummary[] {
  return accounts.filter((a) => a.representativeId === repId && !a.deletedAt && !a.archivedAt);
}

export function buildRepCopy(input: RepCopyInput): RepCopy {
  const devices = repCopyAccounts(input.accounts, input.repId).map((full) => {
    const client = full.clientId ? input.clients[full.clientId] : undefined;
    // 👥 Devices only: the operator's customer never travels on a device (his Oct 2026 rule).
    const { clientId: _client, ...account } = full;
    return {
      account,
      // 🔒 a priced shipment travels with the price as its cost - never the real cost / tax (repPrice.ts)
      entries: (input.ledger[account.id] ?? []).map(entryForRep),
      ...(client?.name ? { clientName: client.name } : {}),
      ...(client?.phone ? { clientPhone: client.phone } : {}),
    };
  });
  return {
    repId: input.repId,
    repName: input.repName,
    commissionPercent: input.commissionPercent,
    sentAt: (input.now ?? new Date()).toISOString(),
    devices,
    rates: input.rates,
    known: knownDevicesOf(input.accounts, new Set(devices.map((d) => d.account.id))),
  };
}

// ---- what the rep's card shows ----

export interface RepDeviceSummary {
  /** What the customer still owes, per currency (only positive balances). */
  debt: Record<string, number>;
  confirmedMru: number;
  expectedMru: number;
  /** The rep's share of the confirmed profit. */
  repShareMru: number;
  /** Every shipment with a known profit, newest first (confirmed and still-D). */
  rows: ProfitRow[];
}

export function summarizeRepDevice(device: RepCopyDevice, mruRate: number | undefined): RepDeviceSummary {
  const ledger = { [device.account.id]: device.entries };
  const confirmed = buildProfitRows(ledger, {}, mruRate, "confirmed");
  const expected = buildProfitRows(ledger, {}, mruRate, "expected");
  const debt: Record<string, number> = {};
  for (const [code, value] of Object.entries(computeBalanceByCurrency(device.entries))) {
    if ((value ?? 0) > 0.0001) debt[code] = value!;
  }
  return {
    debt,
    confirmedMru: confirmed.reduce((sum, r) => sum + (r.profitMru ?? 0), 0),
    expectedMru: expected.reduce((sum, r) => sum + (r.profitMru ?? 0), 0),
    repShareMru: confirmed.reduce((sum, r) => sum + (r.rep?.shareMru ?? 0), 0),
    rows: [...confirmed, ...expected].sort((a, b) => (a.saleDate < b.saleDate ? 1 : a.saleDate > b.saleDate ? -1 : 0)),
  };
}

// ---- the file ----

interface RepCopyFile {
  kind: "starnet-rep-copy";
  v: 1;
  /** 🔗 Encrypted with the code AND the rep's phone key (repDeviceTransfer.boundCopyKey). */
  bound?: true;
  enc: EncryptedBackup;
}

export class OtherPhoneError extends Error {
  constructor() {
    super("هذه النسخة مربوطة بهاتف المندوب - لا تُفتح على هاتف آخر");
    this.name = "OtherPhoneError";
  }
}

export class NotARepCopyError extends Error {
  constructor() {
    super("هذا ليس ملف نسخة المندوب");
    this.name = "NotARepCopyError";
  }
}

export function repCopyFileName(repId: string): string {
  const slug = repId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "x";
  return `starnet-copy-${slug}.json`;
}

/** `phoneKey`: the rep's bound phone - only that phone opens it (with the code). */
export async function buildRepCopyFile(payload: RepCopyPayload, code: string, phoneKey?: string): Promise<string> {
  const file: RepCopyFile = phoneKey
    ? { kind: "starnet-rep-copy", v: 1, bound: true, enc: await encryptBackup(payload, boundCopyKey(code, phoneKey)) }
    : { kind: "starnet-rep-copy", v: 1, enc: await encryptBackup(payload, code) };
  return JSON.stringify(file);
}

/** The copy's JSON in small pieces - the whole payload is never one string (a 274-device copy with its sessions is millions of characters). */
export function* repCopyParts(payload: RepCopyPayload): Generator<string> {
  const { sessions, devices, stores, ...rest } = payload;
  const head = JSON.stringify(rest);
  yield `${head.slice(0, -1)}${head.length > 2 ? "," : ""}"devices":[`;
  let first = true;
  for (const device of devices ?? []) {
    yield `${first ? "" : ","}${JSON.stringify(device)}`;
    first = false;
  }
  yield "]";
  if (stores) {
    yield ',"stores":{';
    first = true;
    for (const [key, value] of Object.entries(stores)) {
      yield `${first ? "" : ","}${JSON.stringify(key)}:${JSON.stringify(value)}`;
      first = false;
    }
    yield "}";
  }
  yield ',"sessions":{';
  first = true;
  for (const [id, cookies] of Object.entries(sessions ?? {})) {
    yield `${first ? "" : ","}${JSON.stringify(id)}:${JSON.stringify(cookies)}`;
    first = false;
  }
  yield "}}";
}

/**
 * The same file as `buildRepCopyFile`, built piece by piece and compressed (his Dec 20 2026 crash: the one-string build of
 * 274 devices took the app to ~880 MB and the native side died when the text was handed over). `readRepCopyFile` reads it.
 */
export async function buildRepCopyFileSliced(payload: RepCopyPayload, code: string, phoneKey?: string, pace?: Pace): Promise<string> {
  const enc = await encryptBackupFileSliced(repCopyParts(payload), phoneKey ? boundCopyKey(code, phoneKey) : code, { compress: true, ...(pace ? { pace } : {}) });
  return `{"kind":"starnet-rep-copy","v":1${phoneKey ? ',"bound":true' : ""},"enc":${enc}}`;
}

/**
 * Which devices' sessions the copy must carry. With his own sync (Cloudflare) the rep already holds the sessions of every device he
 * sent (`seen`) and of every device an earlier copy gave him (`sentBefore`) - the copy carries only what he lacks. Without sync: all.
 */
export function sessionIdsNeeded(ids: string[], hasSync: boolean, seen: string[] | undefined, sentBefore: CopySnapshot | undefined): string[] {
  if (!hasSync) return ids;
  const have = new Set([...(seen ?? []), ...Object.keys(sentBefore ?? {})]);
  return ids.filter((id) => !have.has(id));
}

/** True when `text` looks like a copy file (before trying a code on it). */
export function isRepCopyFile(text: string): boolean {
  try {
    const file = JSON.parse(text) as Partial<RepCopyFile>;
    return file?.kind === "starnet-rep-copy" && Boolean(file.enc?.ciphertext);
  } catch {
    return false;
  }
}

/** Throws NotARepCopyError for anything else, WrongPasswordError for another rep's code,
 * OtherPhoneError for a copy bound to another phone. */
export async function readRepCopyFile(text: string, code: string, phoneKey?: string): Promise<RepCopyPayload> {
  if (!isRepCopyFile(text)) throw new NotARepCopyError();
  const file = JSON.parse(text) as RepCopyFile;
  let payload: Partial<RepCopyPayload>;
  if (file.bound) {
    if (!phoneKey) throw new OtherPhoneError();
    try {
      payload = (await decryptBackup(file.enc, boundCopyKey(code, phoneKey))) as Partial<RepCopyPayload>;
    } catch (err) {
      // The code is right but not the phone - or it's simply another rep's code.
      throw err instanceof WrongPasswordError ? new OtherPhoneError() : err;
    }
  } else {
    payload = (await decryptBackup(file.enc, code)) as Partial<RepCopyPayload>;
  }
  if (!payload?.repId || !Array.isArray(payload.devices) || !payload.sentAt) throw new NotARepCopyError();
  return { ...payload, sessions: payload.sessions ?? {}, rates: payload.rates ?? {} } as RepCopyPayload;
}

/** Devices in the old copy that the new one no longer has - removed (with their sessions). */
export function removedDeviceIds(previous: RepCopy | null, next: RepCopy): string[] {
  if (!previous) return [];
  const keep = new Set(next.devices.map((d) => d.account.id));
  return previous.devices.map((d) => d.account.id).filter((id) => !keep.has(id));
}

/** A copy older than the one already on the phone is refused (a file opened twice, out of order). */
export function isOlderCopy(current: RepCopy | null, incoming: RepCopy): boolean {
  return Boolean(current && current.repId === incoming.repId && incoming.sentAt < current.sentAt);
}

/**
 * 🔄 A copy without the sync link keeps the link this phone already has (his Dec 21 2026 report «مازالت المزامنة لا تعمل بيني وبين
 * المندوبين»): the token lives only on the operator's phone that made it, so a copy sent from his other phone - or after a restore,
 * or by the automatic copy - came without it and silently cut the rep off. Only «🚫 إلغاء رمزه» stops a link (the Worker answers
 * «revoked»). Pure.
 */
export function keepSyncLink<T extends { repId: string; repSync?: RepSyncConfig }>(current: Pick<RepCopy, "repId" | "repSync"> | null, next: T): T {
  if (next.repSync || !current?.repSync || current.repId !== next.repId) return next;
  return { ...next, repSync: current.repSync };
}

// ---- rep side store ----

const COPY_KEY = "starnet_rep_copy_v1";

export function loadRepCopy(): RepCopy | null {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(COPY_KEY);
    const parsed = raw ? (JSON.parse(raw) as RepCopy) : null;
    return parsed && Array.isArray(parsed.devices) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveRepCopy(copy: RepCopy | null): boolean {
  try {
    if (copy) window.localStorage.setItem(COPY_KEY, JSON.stringify(copy));
    else window.localStorage.removeItem(COPY_KEY);
    return true;
  } catch {
    return false;
  }
}

/** The copy without its sessions (they go into each device's isolated browser, never storage). */
export function withoutSessions(payload: RepCopyPayload): RepCopy {
  const { sessions: _sessions, ...copy } = payload;
  return copy;
}

// ---- operator side: when each rep last got his copy (a convenience, not business data) ----

const SENT_KEY = "starnet.repCopySentAt";

export function loadRepCopySentAt(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(SENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function markRepCopySent(repId: string, at: string): void {
  try {
    window.localStorage.setItem(SENT_KEY, JSON.stringify({ ...loadRepCopySentAt(), [repId]: at }));
  } catch {
    // only the "last sent" line is lost
  }
}

// ---- 📋 is his copy still current? (his Oct 2026 report: devices given to the rep that he didn't
// have - no copy had been sent since; his choice: «أرسلها بيدي» with a warning) ----

/** What a sent copy held: device id -> its customer ("" = none). */
export type CopySnapshot = Record<string, string>;

const SENT_DEVICES_KEY = "starnet.repCopySentDevices";

export function copySnapshot(accounts: StarlinkAccountSummary[], repId: string): CopySnapshot {
  return Object.fromEntries(repCopyAccounts(accounts, repId).map((a) => [a.id, a.clientId ?? ""]));
}

export interface CopyGaps {
  /** His devices now that the last copy didn't have. */
  missing: number;
  /** Devices in both whose customer changed since. */
  relinked: number;
  /** Devices in the copy that are no longer his. */
  removed: number;
}

/** What his phone lacks since the last copy (null = no copy recorded, or nothing to send). */
export function copyGaps(snapshot: CopySnapshot | undefined, accounts: StarlinkAccountSummary[], repId: string): CopyGaps | null {
  if (!snapshot) return null;
  const now = copySnapshot(accounts, repId);
  let missing = 0;
  let relinked = 0;
  for (const [id, clientId] of Object.entries(now)) {
    if (!(id in snapshot)) missing += 1;
    else if (snapshot[id] !== clientId) relinked += 1;
  }
  const removed = Object.keys(snapshot).filter((id) => !(id in now)).length;
  return missing + relinked + removed > 0 ? { missing, relinked, removed } : null;
}

export function copyGapsText(gaps: CopyGaps): string {
  const parts = [
    gaps.missing ? `${gaps.missing} جهاز لم يصله` : "",
    gaps.relinked ? `${gaps.relinked} تغيّر زبونه` : "",
    gaps.removed ? `${gaps.removed} لم يعد له` : "",
  ].filter(Boolean);
  return `⚠️ نسخته قديمة: ${parts.join(" · ")} - أرسل نسخة جديدة`;
}

export function loadRepCopySentDevices(): Record<string, CopySnapshot> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(SENT_DEVICES_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, CopySnapshot>) : {};
  } catch {
    return {};
  }
}

export function markRepCopySentDevices(repId: string, snapshot: CopySnapshot): void {
  try {
    window.localStorage.setItem(SENT_DEVICES_KEY, JSON.stringify({ ...loadRepCopySentDevices(), [repId]: snapshot }));
  } catch {
    // only the warning is lost
  }
}
