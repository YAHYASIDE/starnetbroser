/**
 * 📦 How much the phone's IndexedDB stores hold (his Dec 13 2026: «أكبر المخازن» listed only localStorage, and a text of 104
 * million characters was in none of them): the payment photos, the chat's media and the big-store mirror. Counts and sizes
 * only, read one value at a time with a cursor (never all at once). Never throws.
 */

export interface IdbUsage {
  /** a plain name (never data) */
  name: string;
  count: number;
  chars: number;
}

const STORES: { name: string; db: string; store: string }[] = [
  { name: "IndexedDB: صور الدفع والإثبات (starnet_payment_proofs)", db: "starnet_payment_proofs", store: "proofs" },
  { name: "IndexedDB: وسائط الدردشة وتسجيلات المكالمات (starnet_chat_media)", db: "starnet_chat_media", store: "media" },
];

export function sumValues(values: unknown[]): { count: number; chars: number } {
  let chars = 0;
  for (const v of values) chars += typeof v === "string" ? v.length : 0;
  return { count: values.length, chars };
}

function usageOf(db: string, store: string): Promise<{ count: number; chars: number } | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const open = indexedDB.open(db);
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        const conn = open.result;
        if (!conn.objectStoreNames.contains(store)) {
          conn.close();
          return resolve(null);
        }
        let count = 0;
        let chars = 0;
        const cursor = conn.transaction(store, "readonly").objectStore(store).openCursor();
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (!c) {
            conn.close();
            return resolve({ count, chars });
          }
          count += 1;
          if (typeof c.value === "string") chars += c.value.length;
          c.continue();
        };
        cursor.onerror = () => {
          conn.close();
          resolve(null);
        };
      };
    } catch {
      resolve(null);
    }
  });
}

export async function idbUsages(): Promise<IdbUsage[]> {
  const out: IdbUsage[] = [];
  for (const s of STORES) {
    const u = await usageOf(s.db, s.store);
    if (u) out.push({ name: s.name, ...u });
  }
  return out;
}
