/**
 * 🔑 The team's encryption key inside every ENCRYPTED backup (his Dec 12 2026, after the Cloudflare move: «مفتاح التشفير
 * داخل النسخة الاحتياطية الكاملة المشفّرة بكلمة سر النسخة، لا في رمز الانضمام وإعدادات الهاتف فقط»). The Cloudflare
 * settings are phone settings (`starnet.cfSync`), never in a backup - a phone that was lost or reset had the team's data on
 * Cloudflare but no key to open it. Every backup (file, daily, Drive) now carries them under CF_RECOVERY_BACKUP_KEY - inside
 * the password-encrypted envelope only, never on Cloudflare, never in GitHub.
 *
 * A restore does NOT switch the link on with the old settings: the restored business data is older than the team's, and a
 * phone with an empty "agreed copy" would send all of it as new. The settings are kept aside (`starnet.cfRecovered`) and
 * the phone JOINS FRESH with them («🔑 انضم بالمفتاح المستعاد») - the same clean join every other phone does. An owner's
 * backup also brings the owner secret back, so YAHYA 1 stays the owner after that join.
 * Pure over a storage object - tested in cfRecovery.test.ts.
 */

import type { AppDataSnapshot } from "./accountBackup";

/** In the backup's data only - consumed right after a restore, never left in storage (never carried by the link). */
export const CF_RECOVERY_BACKUP_KEY = "starnet_cf_recovery_backup_v1";
/** The Cloudflare link's settings on the phone (lib/cfSync.ts keeps its config here). */
export const CF_CONFIG_KEY = "starnet.cfSync";
/** Settings brought back by a restore, waiting for the clean join. */
export const CF_RECOVERED_KEY = "starnet.cfRecovered";

interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** What a backup carries: the team's address, key and secrets - enough to open the team's data again. */
export interface CfRecovery {
  url: string;
  key: string;
  /** What a member uses (the join code's secret). */
  memberSecret: string;
  /** Owner (YAHYA 1) only. */
  ownerSecret?: string;
  /** The name this phone used in the team. */
  name?: string;
}

function parseRecovery(raw: string | null | undefined): CfRecovery | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<CfRecovery>;
    if (typeof v?.url !== "string" || typeof v.key !== "string" || typeof v.memberSecret !== "string") return null;
    return { url: v.url, key: v.key, memberSecret: v.memberSecret, ...(typeof v.ownerSecret === "string" ? { ownerSecret: v.ownerSecret } : {}), ...(typeof v.name === "string" ? { name: v.name } : {}) };
  } catch {
    return null;
  }
}

/** This phone's Cloudflare settings as a backup carries them (null = this phone has none). */
export function cfRecoveryOf(storage: Pick<KeyValueStorage, "getItem">): CfRecovery | null {
  try {
    const c = JSON.parse(storage.getItem(CF_CONFIG_KEY) ?? "null") as { url?: unknown; secret?: unknown; key?: unknown; role?: unknown; memberSecret?: unknown; name?: unknown } | null;
    if (!c || typeof c.url !== "string" || typeof c.secret !== "string" || typeof c.key !== "string") return null;
    const owner = c.role === "owner";
    // an owner keeps both secrets; a member's `secret` IS the member secret
    const memberSecret = owner ? (typeof c.memberSecret === "string" ? c.memberSecret : null) : c.secret;
    if (!memberSecret) return null;
    return { url: c.url, key: c.key, memberSecret, ...(owner ? { ownerSecret: c.secret } : {}), ...(typeof c.name === "string" && c.name ? { name: c.name } : {}) };
  } catch {
    return null;
  }
}

/** The backup's data plus this phone's team key (unchanged on a phone that is not in a team). */
export function withCfRecovery(data: AppDataSnapshot, storage: Pick<KeyValueStorage, "getItem">): AppDataSnapshot {
  const info = cfRecoveryOf(storage);
  return info ? { ...data, [CF_RECOVERY_BACKUP_KEY]: JSON.stringify(info) } : data;
}

/** Does this backup carry a team key? */
export function backupHasCfKey(data: AppDataSnapshot): boolean {
  return parseRecovery(data[CF_RECOVERY_BACKUP_KEY]) !== null;
}

/**
 * After restoreAppData: the carrier key is taken out of the business stores and kept aside as the phone's «recovered»
 * settings, unless this phone already runs that very team (same key). True = something to join with is waiting.
 */
export function applyRestoredCfRecovery(storage: KeyValueStorage): boolean {
  const saved = parseRecovery(storage.getItem(CF_RECOVERY_BACKUP_KEY));
  storage.removeItem(CF_RECOVERY_BACKUP_KEY);
  if (!saved) return false;
  const current = cfRecoveryOf(storage);
  if (current && current.key === saved.key && current.url === saved.url) return false;
  storage.setItem(CF_RECOVERED_KEY, JSON.stringify(saved));
  return true;
}

export function loadCfRecovered(storage: Pick<KeyValueStorage, "getItem">): CfRecovery | null {
  return parseRecovery(storage.getItem(CF_RECOVERED_KEY));
}

export function clearCfRecovered(storage: Pick<KeyValueStorage, "removeItem">): void {
  storage.removeItem(CF_RECOVERED_KEY);
}
