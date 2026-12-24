/**
 * IndexedDB storage for payment proof photos (see paymentProofs.ts for why they aren't in
 * localStorage). Browser-only and deliberately thin - every function resolves (never rejects) so a
 * photo problem can never break recording the payment itself.
 */

import { orphanProofIds, parseProofs, PROOFS_BACKUP_KEY, PROOFS_PARTIAL_KEY, ProofMap, serializeProofs } from "./paymentProofs";
import type { LedgerByAccount } from "./ledgerStore";

const DB_NAME = "starnet_payment_proofs";
const STORE = "proofs";

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void, fallback: T): Promise<T> {
  const db = await openDb();
  if (!db) return fallback;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      let result = fallback;
      if (request) request.onsuccess = () => (result = request.result);
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        resolve(fallback);
      };
    } catch {
      db.close();
      resolve(fallback);
    }
  });
}

export function getProof(entryId: string): Promise<string | undefined> {
  return run<string | undefined>("readonly", (store) => store.get(entryId) as IDBRequest<string | undefined>, undefined);
}

/** True when saved. */
export async function putProof(entryId: string, dataUrl: string): Promise<boolean> {
  const done = await run<IDBValidKey | null>("readwrite", (store) => store.put(dataUrl, entryId) as IDBRequest<IDBValidKey | null>, null);
  return done !== null;
}

export function deleteProof(entryId: string): Promise<void> {
  return run<undefined>("readwrite", (store) => store.delete(entryId), undefined);
}

export async function listProofIds(): Promise<string[]> {
  const keys = await run<IDBValidKey[]>("readonly", (store) => store.getAllKeys(), []);
  return keys.map(String);
}

export async function getAllProofs(): Promise<ProofMap> {
  const ids = await listProofIds();
  const result: ProofMap = {};
  for (const id of ids) {
    const value = await getProof(id);
    if (value) result[id] = value;
  }
  return result;
}

/** The photos, but stopping once their text reaches `maxChars` (the rest are left out) - the automatic backups must not load every photo
 * at once: building the file takes about nine times their size in memory, which closed the app (his Nov 2026 «النسخ الاحتياطي يغلق
 * التطبيق»). Photos are read one at a time, never all first. */
export async function getProofsUpTo(maxChars: number): Promise<{ proofs: ProofMap; skipped: number }> {
  const ids = await listProofIds();
  const proofs: ProofMap = {};
  let used = 0;
  let skipped = 0;
  for (const id of ids) {
    if (used >= maxChars) {
      skipped++;
      continue;
    }
    const value = await getProof(id);
    if (!value) continue;
    if (used + value.length > maxChars) {
      skipped++;
      continue;
    }
    proofs[id] = value;
    used += value.length;
  }
  return { proofs, skipped };
}

/** Makes the stored photos exactly `proofs` (a restored backup's). */
export async function replaceAllProofs(proofs: ProofMap): Promise<void> {
  await run<undefined>("readwrite", (store) => {
    store.clear();
    for (const [id, value] of Object.entries(proofs)) store.put(value, id);
  }, undefined);
}

/** Removes photos whose owner was deleted. `otherOwnerIds` carries the non-ledger owners of a photo
 * (party-balance adjustments, card movements) so their proofs are not pruned as orphans. */
export async function pruneOrphanProofs(ledgerStore: LedgerByAccount, otherOwnerIds: Iterable<string> = []): Promise<void> {
  for (const id of orphanProofIds(await listProofIds(), ledgerStore, otherOwnerIds)) await deleteProof(id);
}

/** A backup snapshot plus the payment photos (only when there are any). */
export async function withProofs<T extends Record<string, string>>(data: T): Promise<T> {
  const proofs = await getAllProofs();
  return Object.keys(proofs).length === 0 ? data : { ...data, [PROOFS_BACKUP_KEY]: serializeProofs(proofs) };
}

/** The automatic backups' variant of withProofs: at most `AUTO_BACKUP_PHOTO_CHARS` of photos (a manual backup keeps them all). */
export const AUTO_BACKUP_PHOTO_CHARS = 16_000_000;
export async function withProofsCapped<T extends Record<string, string>>(data: T, maxChars: number = AUTO_BACKUP_PHOTO_CHARS): Promise<T> {
  const { proofs, skipped } = await getProofsUpTo(maxChars);
  if (Object.keys(proofs).length === 0) return data;
  return { ...data, [PROOFS_BACKUP_KEY]: serializeProofs(proofs), ...(skipped > 0 ? { [PROOFS_PARTIAL_KEY]: "1" } : {}) };
}

/** After a successful restore: the backup's photos replace the phone's. A backup made before
 * photos existed carries none, and then the phone's photos are left as they are. */
export async function restoreProofsFromBackup(data: Record<string, string> | undefined): Promise<void> {
  if (!data || !(PROOFS_BACKUP_KEY in data)) return;
  const proofs = parseProofs(data[PROOFS_BACKUP_KEY]);
  // a backup that left photos out (automatic ones are capped) only ADDS its photos - the phone's others stay
  if (data[PROOFS_PARTIAL_KEY] === "1") {
    await run<undefined>("readwrite", (store) => {
      for (const [id, value] of Object.entries(proofs)) store.put(value, id);
    }, undefined);
    return;
  }
  await replaceAllProofs(proofs);
}
