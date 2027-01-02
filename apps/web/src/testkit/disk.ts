/**
 * 🧪 A phone of the kit on the app's REAL storage layer (lib/bigStorage.ts): localStorage's small copies and IndexedDB behind them. Its pages can
 * be killed for real (what was not written yet is gone), run out of room, and two of them can be open on the same disk - the app in front and
 * the hidden page of the background service.
 */

import { vi } from "vitest";
import { BigStore, isManaged, type KvBackend, type MigrationInfo, type NativeStorage, type Versions } from "../lib/bigStorage";
import type * as BigStorage from "../lib/bigStorage";
import type { FakePhone, World } from "./phones";

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** What stays when the pages die. */
export class Disk {
  /** localStorage. */
  native = new Map<string, string>();
  /** IndexedDB. */
  db = new Map<string, string>();
  versions: Versions = {};
  moved: MigrationInfo | null = null;
  /** IndexedDB refuses every write (no room on the phone). */
  full = false;
  /** One IndexedDB write takes this long. */
  writeMs = 0;
}

export interface Page {
  store: BigStore;
  dead: boolean;
  /** Killed this long after this key is saved. */
  killAfter?: { key: string; ms: number };
}

/** The phone's data as the page's code sees it (localStorage, through the app's storage layer). */
class PageData extends Map<string, string> {
  constructor(
    private page: Page,
    private phone: FakePhone,
    private nat: NativeStorage,
  ) {
    super();
  }
  private all() {
    const out = new Set<string>(this.page.store.keys());
    for (const k of this.nat.keys()) if (!isManaged(k)) out.add(k);
    return [...out];
  }
  override get(k: string) {
    return (isManaged(k) ? this.page.store.get(k) : this.nat.get(k)) ?? undefined;
  }
  override has(k: string) {
    return this.get(k) !== undefined;
  }
  override set(k: string, v: string) {
    if (isManaged(k)) this.page.store.set(k, v);
    else this.nat.set(k, v);
    const kill = this.page.killAfter;
    if (kill?.key === k) {
      delete this.page.killAfter;
      if (kill.ms === 0) killPage(this.page, this.phone);
      else setTimeout(() => killPage(this.page, this.phone), kill.ms);
    }
    return this;
  }
  override delete(k: string) {
    const had = this.has(k);
    if (isManaged(k)) this.page.store.remove(k);
    else this.nat.remove(k);
    return had;
  }
  override get size() {
    return this.all().length;
  }
  override keys(): ReturnType<Map<string, string>["keys"]> {
    return this.all()[Symbol.iterator]() as never;
  }
  override entries(): ReturnType<Map<string, string>["entries"]> {
    return this.all().map((k) => [k, this.get(k)!] as [string, string])[Symbol.iterator]() as never;
  }
  override [Symbol.iterator](): ReturnType<Map<string, string>["entries"]> {
    return this.entries();
  }
}

/** The page is gone at once: nothing it still had to write or send happens. */
export function killPage(page: Page, phone: FakePhone): void {
  page.dead = true;
  phone.drop = () => true;
}

/** Opens the app on that phone from its disk (the first time: what the kit put on the phone becomes its disk). `front: false` = the hidden page. */
export async function openPage(w: World, phone: FakePhone, disk: Disk, front = phone.app): Promise<Page> {
  if (disk.moved === null && disk.db.size === 0) for (const [k, v] of phone.data) disk.native.set(k, v);
  const page = { dead: false } as Page;
  const nat: NativeStorage = {
    get: (k) => disk.native.get(k) ?? null,
    set: (k, v) => void (page.dead || disk.native.set(k, v)),
    remove: (k) => void (page.dead || disk.native.delete(k)),
    keys: () => [...disk.native.keys()],
  };
  const alive = async () => {
    if (page.dead) await new Promise<never>(() => undefined);
  };
  const backend: KvBackend = {
    loadAll: async () => new Map(disk.db),
    getMany: async (keys) => new Map(keys.flatMap((k) => (disk.db.has(k) ? [[k, disk.db.get(k)!] as [string, string]] : []))),
    readVersions: async () => ({ ...disk.versions }),
    writeMany: async (changes, guard) => {
      await alive();
      if (disk.writeMs) await sleep(disk.writeMs);
      await alive();
      if (disk.full) throw new Error("QuotaExceededError");
      const settled = new Map<string, string | null>();
      for (const [k, v] of changes) {
        const free = !guard || (disk.versions[k] ?? "") === guard.known(k);
        const keep = free ? v : guard.settle(k, disk.db.get(k) ?? null);
        if (!free) settled.set(k, keep);
        if (keep === null) disk.db.delete(k);
        else disk.db.set(k, keep);
        if (guard) disk.versions[k] = guard.version;
      }
      return settled;
    },
    replaceAll: async (e) => void (disk.db = new Map(e)),
    saveBefore: async () => undefined,
    markMoved: async (info) => void (disk.moved = info),
    isMoved: async () => disk.moved !== null,
  };
  page.store = new BigStore(backend, nat, undefined, undefined, front);
  const started = await page.store.init();
  if (started.kind === "failed") throw new Error("the page did not start");
  phone.data = new PageData(page, phone, nat);
  phone.drop = () => false;
  w.restart(phone);
  await w.on(phone, async (lib) => (await lib<typeof BigStorage>("bigStorage")).useBigStore(page.store));
  return page;
}

/** The hidden page of the background service on that phone's disk: another «phone» with the same storage and no browsers. */
export async function openHiddenPage(w: World, name: string, disk: Disk): Promise<{ phone: FakePhone; page: Page }> {
  const phone = w.phone(`${name} (الخلفية)`);
  phone.app = false;
  phone.window.location.pathname = "/linkbg";
  return { phone, page: await openPage(w, phone, disk, false) };
}

/** Holds the answer of the `nth` request to `path` of one phone until `free` (a line that hangs). Call after openWorld. */
export function holdAnswers(phone: FakePhone, path: string, nth = 1): { arrived: Promise<void>; free: () => void } {
  const inner = globalThis.fetch;
  let arrived!: () => void;
  let free!: () => void;
  const came = new Promise<void>((r) => (arrived = r));
  const gate = new Promise<void>((r) => (free = r));
  let count = 0;
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const mine = globalThis.window === (phone.window as unknown);
    const res = await inner(input, init);
    if (mine && new URL(String(input)).pathname === path && ++count === nth) {
      arrived();
      await gate;
    }
    return res;
  });
  return { arrived: came, free };
}
