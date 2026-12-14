/**
 * 🔎 «فقط إن تغيّرت البيانات منذ آخر رفع ناجح» (his Dec 14 2026): a short fingerprint of everything a backup holds from the
 * phone's own data (every `starnet_` key + the devices' list), computed in slices so the screen keeps drawing. Equal
 * fingerprints = nothing changed = no new Drive copy. It is kept apart from the backup (`starnet.driveDataHash`, a phone-only
 * setting, not backed up) and is saved only after a successful upload. Two 32-bit lanes (not a secret, not a check of the file).
 */
import { makePacer, type Pace } from "./pacer";

export const DRIVE_HASH_KEY = "starnet.driveDataHash";
const PIECE = 64 * 1024;

export class Hasher {
  private a = 0x811c9dc5;
  private b = 0x9747b28c;
  update(text: string, from = 0, to = text.length): void {
    for (let i = from; i < to; i++) {
      const c = text.charCodeAt(i);
      this.a = Math.imul(this.a ^ c, 0x01000193);
      this.b = Math.imul(this.b ^ c, 0x85ebca6b) + (this.a >>> 13);
    }
  }
  hex(): string {
    const h = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
    return h(this.a) + h(this.b);
  }
}

type Reader = Pick<Storage, "length" | "key" | "getItem">;

/** The fingerprint of the `starnet_` keys and `extra` texts; `pace` lets the screen draw between pieces. */
export async function dataFingerprint(storage: Reader, extra: string[] = [], pace?: Pace): Promise<string> {
  const pacer = makePacer(pace);
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith("starnet_")) keys.push(k);
  }
  keys.sort();
  const h = new Hasher();
  const feed = async (text: string) => {
    for (let at = 0; at < text.length; at += PIECE) {
      h.update(text, at, Math.min(text.length, at + PIECE));
      await pacer.tick();
    }
  };
  for (const key of keys) {
    h.update(`\u0001${key}\u0002`);
    await feed(storage.getItem(key) ?? "");
  }
  for (const text of extra) {
    h.update("\u0003");
    await feed(text);
  }
  return `${keys.length}:${h.hex()}`;
}

export function getDriveDataHash(storage: Pick<Storage, "getItem"> = window.localStorage): string | null {
  try {
    return storage.getItem(DRIVE_HASH_KEY);
  } catch {
    return null;
  }
}

export function setDriveDataHash(hash: string | null, storage: Pick<Storage, "setItem" | "removeItem"> = window.localStorage): void {
  try {
    if (hash === null) storage.removeItem(DRIVE_HASH_KEY);
    else storage.setItem(DRIVE_HASH_KEY, hash);
  } catch {
    // the next due check simply uploads again
  }
}
