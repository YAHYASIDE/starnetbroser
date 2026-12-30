/**
 * 🎓 The pictures «لقطات التحويل» learned from: a few true and forged ones of each bank, shown to Claude beside a picture in doubt. Kept on
 * this phone only (IndexedDB) - not in the backup, not in the team link: they carry people's names. Every function resolves, never rejects.
 */

export interface ShotSample {
  bank: string;
  kind: "good" | "fake";
  at: string;
  /** JPEG, base64. */
  data: string;
}

const DB = "starnet_shot_samples";
const STORE = "samples";
/** Kept of each bank and kind (the newest). */
export const KEEP_GOOD = 3;
export const KEEP_FAKE = 6;

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => void q.result.createObjectStore(STORE);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void, fallback: T): Promise<T> {
  const db = await open();
  if (!db) return fallback;
  return new Promise((resolve) => {
    let result = fallback;
    const end = (v: T) => {
      db.close();
      resolve(v);
    };
    try {
      const tx = db.transaction(STORE, mode);
      const q = work(tx.objectStore(STORE));
      if (q) q.onsuccess = () => (result = q.result);
      tx.oncomplete = () => end(result);
      tx.onerror = tx.onabort = () => end(fallback);
    } catch {
      end(fallback);
    }
  });
}

export async function allSamples(): Promise<Map<string, ShotSample>> {
  const keys = await run<IDBValidKey[]>("readonly", (s) => s.getAllKeys(), []);
  const values = await run<ShotSample[]>("readonly", (s) => s.getAll() as IDBRequest<ShotSample[]>, []);
  return new Map(keys.map((k, i) => [String(k), values[i]!] as const).filter(([, v]) => v));
}

export async function getSample(id: string): Promise<ShotSample | undefined> {
  return run<ShotSample | undefined>("readonly", (s) => s.get(id) as IDBRequest<ShotSample | undefined>, undefined);
}

export async function dropSample(id: string): Promise<void> {
  await run<undefined>("readwrite", (s) => void s.delete(id), undefined);
}

/** Pure: which ones go once this one is in. */
export function tooMany(samples: Map<string, ShotSample>, bank: string, kind: "good" | "fake"): string[] {
  const same = [...samples].filter(([, s]) => s.bank === bank && s.kind === kind).sort((a, b) => b[1].at.localeCompare(a[1].at));
  return same.slice(kind === "good" ? KEEP_GOOD : KEEP_FAKE).map(([id]) => id);
}

export async function keepSample(id: string, sample: ShotSample): Promise<void> {
  await run<undefined>("readwrite", (s) => void s.put(sample, id), undefined);
  for (const old of tooMany(await allSamples(), sample.bank, sample.kind)) await dropSample(old);
}

/** Pure: what Claude is shown beside a picture of this bank - two true and two forged at most, never the picture itself. */
export function examplesFor(samples: Map<string, ShotSample>, bank: string, notId: string): ShotSample[] {
  const pick = (kind: "good" | "fake") =>
    [...samples]
      .filter(([id, s]) => id !== notId && s.bank === bank && s.kind === kind)
      .sort((a, b) => b[1].at.localeCompare(a[1].at))
      .slice(0, 2)
      .map(([, s]) => s);
  return [...pick("good"), ...pick("fake")];
}
