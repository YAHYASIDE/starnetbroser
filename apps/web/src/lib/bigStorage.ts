/**
 * 🗄️ «تخزين أكبر» (his Nov 23-25 2026 «ذاكرة التطبيق ممتلئة - انقل التخزين إلى IndexedDB بخطة آمنة… لا يضيع شيء»).
 * The app's data outgrew the phone's localStorage (~5 million characters). Every key that starts with "starnet" now
 * lives in IndexedDB (hundreds of MB), read into memory before the app shows anything - so every store keeps its simple
 * synchronous `localStorage.getItem / setItem`: Storage.prototype is wrapped for window.localStorage only.
 *
 * Safety, in order:
 *  1. Before the move, one untouched copy of every starnet key goes into IndexedDB's «before» store (kept).
 *  2. The move copies every starnet key into IndexedDB and READS IT BACK; only when every value matches does IndexedDB
 *     take over and «starnet.bigStorage» is noted. If anything fails before that, nothing changed: the app runs on
 *     localStorage exactly as before and tries again next start.
 *  3. Only then the big keys' localStorage copies go (that frees the phone); small keys keep a copy there (a mirror).
 *  4. After the move IndexedDB is the truth: if it can't be opened, the app does NOT open on the (incomplete)
 *     localStorage - the gate shows «أعد المحاولة» instead.
 *  5. Each save is noted in a tiny journal («starnet.bigDirty») until IndexedDB confirms it: after a phone killed
 *     mid-save, the next start takes the newer localStorage copy (small keys).
 * Pure core (BigStore) over injected backends - tested in bigStorage.test.ts.
 */

import { isFinancialKey } from "./financialKeys";

export const MANAGED_PREFIX = "starnet";
export const DIRTY_KEY = "starnet.bigDirty";
export const INFO_KEY = "starnet.bigStorage";
/** A key this long or longer keeps no copy in localStorage (only IndexedDB). */
export const MIRROR_MAX_VALUE = 100_000;
/** localStorage keeps copies only while it stays under this many characters (its budget is ~5 million). */
export const MIRROR_LIMIT = 2_500_000;

/**
 * Read / written by the plain scripts that run before the app (app/layout.tsx: the theme, the Windows sidebar, the
 * safe mode's open counter) - they see only localStorage, so these stay there alone (tiny phone settings).
 */
export const NATIVE_ONLY = ["starnet.theme", "starnet.deskSidebar", "starnet.boots", "starnet.safeMode", "starnet.safeAllowed", "starnet.safeAsk", "starnet.safeAuto", "starnet.splashShown", "starnet.linkBgWrote", "starnet.linkOwner", "starnet.repSyncOwner"];

/**
 * 🔄 Which key each page (the app in front, the background page of the team link) last wrote to IndexedDB, and when:
 * key → "time:page". In localStorage itself, so both pages see it - each holds its own copy of the data in memory, and
 * the background page used to round with the copy it loaded when it started, writing old stores over what he had saved
 * in front since (the Dec 21 2026 audit). Each page re-reads what the other wrote (`syncFromOthers`).
 */
export const WRITES_KEY = "starnet.bigWrites";

export const isManaged = (key: string) => key.startsWith(MANAGED_PREFIX) && key !== DIRTY_KEY && key !== INFO_KEY && key !== WRITES_KEY && !NATIVE_ONLY.includes(key);

export interface KvBackend {
  loadAll(): Promise<Map<string, string>>;
  put(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  /** Several saves in ONE transaction (value null = removed). */
  writeMany(changes: [string, string | null][]): Promise<void>;
  /** Replaces everything with `entries` (the first move). */
  replaceAll(entries: Map<string, string>): Promise<void>;
  /** Keeps one untouched copy of what localStorage held before the move. */
  saveBefore(snapshot: Record<string, string>, at: string): Promise<void>;
  /** The move finished and was checked (kept inside IndexedDB, so a full localStorage can't lose the note). */
  markMoved(info: MigrationInfo): Promise<void>;
  isMoved(): Promise<boolean>;
  /** Only these keys (absent = removed). Without it `loadAll` is used. */
  getMany?(keys: string[]): Promise<Map<string, string>>;
}

/** localStorage's own (unwrapped) methods. */
export interface NativeStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  keys(): string[];
}

export interface MigrationInfo {
  movedAt: string;
  keys: number;
  chars: number;
}

/** What a start did: "moved" (the first time), "loaded", or "failed" (before the move: run on localStorage). */
export type StartResult = { kind: "moved"; info: MigrationInfo } | { kind: "loaded" } | { kind: "failed"; migrated: boolean };

/** m = the localStorage copy is the newest; d = removed; x = no copy (too big) - IndexedDB's stays. */
type JournalOp = "m" | "d" | "x";

export class BigStore {
  private mem = new Map<string, string>();
  private keyList: string[] | null = null;
  private nativeChars = 0;
  /** ⚡ Saves waiting to go to IndexedDB - only the LAST value of each key (his Nov 25 2026 «يدخل ويخرج تلقائيًا»: a
   * copy of a big store per save, many saves a second from the team link, ran the phone out of memory). */
  private queued = new Map<string, string | null>();
  private queuedOps = new Map<string, JournalOp>();
  private journal = new Map<string, JournalOp>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private lastWriteOk = true;
  /** 🔄 This page among the pages sharing the data (WRITES_KEY). */
  readonly pageId = Math.random().toString(36).slice(2, 10);
  /** 🔄 The other pages' writes up to this time are in memory here. */
  private seenAt = 0;
  /** 🔄 When this page last saved each key (a newer save here is never replaced by another page's older one). */
  private savedAt = new Map<string, number>();

  constructor(
    private backend: KvBackend,
    private native: NativeStorage,
    private limits = { maxValue: MIRROR_MAX_VALUE, total: MIRROR_LIMIT },
    /** How long saves gather before one IndexedDB write (ms). */
    private delayMs = 300,
    private clock: () => number = () => Date.now(),
  ) {}

  async init(now = new Date()): Promise<StartResult> {
    let migrated = this.native.get(INFO_KEY) !== null;
    // what any page wrote before this load is in what is loaded now
    this.seenAt = this.clock();
    try {
      migrated = migrated || (await this.backend.isMoved());
      if (!migrated) {
        const snapshot: Record<string, string> = {};
        for (const k of this.native.keys()) {
          if (!isManaged(k)) continue;
          const v = this.native.get(k);
          if (v !== null) snapshot[k] = v;
        }
        const entries = new Map(Object.entries(snapshot));
        await this.backend.saveBefore(snapshot, now.toISOString());
        await this.backend.replaceAll(entries);
        const back = await this.backend.loadAll();
        if (back.size !== entries.size) return { kind: "failed", migrated };
        for (const [k, v] of entries) if (back.get(k) !== v) return { kind: "failed", migrated };
        const info: MigrationInfo = { movedAt: now.toISOString(), keys: entries.size, chars: [...entries.values()].reduce((s, v) => s + v.length, 0) };
        await this.backend.markMoved(info);
        try {
          this.native.set(INFO_KEY, JSON.stringify(info));
        } catch {
          // a full localStorage: IndexedDB holds the note
        }
        this.mem = back;
        this.native.remove(DIRTY_KEY);
        this.trimNative();
        return { kind: "moved", info };
      }
      const fromDb = await this.backend.loadAll();
      // saves that never reached IndexedDB (the phone was killed mid-save)
      for (const [k, op] of Object.entries(this.readJournal())) {
        if (op === "d") {
          fromDb.delete(k);
          await this.backend.del(k);
        } else if (op === "m") {
          const v = this.native.get(k);
          if (v !== null) {
            fromDb.set(k, v);
            await this.backend.put(k, v);
          }
        }
      }
      // a starnet key written to localStorage outside the wrapper (e.g. before it was installed)
      for (const k of this.native.keys()) {
        if (!isManaged(k) || fromDb.has(k)) continue;
        const v = this.native.get(k);
        if (v === null) continue;
        fromDb.set(k, v);
        await this.backend.put(k, v);
      }
      this.mem = fromDb;
      this.native.remove(DIRTY_KEY);
      this.trimNative();
      return { kind: "loaded" };
    } catch {
      return { kind: "failed", migrated };
    }
  }

  /** The big keys' localStorage copies go (IndexedDB holds them, checked); the rest stay as a mirror. */
  private trimNative(): void {
    this.trimCopies();
    // the note «moved» also in localStorage (room was just made): without IndexedDB the app then refuses to open
    if (this.native.get(INFO_KEY) === null) {
      try {
        this.native.set(INFO_KEY, JSON.stringify({ movedAt: new Date().toISOString(), keys: this.mem.size, chars: this.bigUsage() }));
      } catch {
        // IndexedDB holds the note
      }
    }
  }

  private trimCopies(): void {
    const sizes = this.native.keys().map((k) => ({ k, len: k.length + (this.native.get(k)?.length ?? 0) }));
    this.nativeChars = sizes.reduce((s, x) => s + x.len, 0);
    for (const { k, len } of sizes.sort((a, b) => b.len - a.len)) {
      if (!isManaged(k) || !this.mem.has(k)) continue;
      if (len - k.length < this.limits.maxValue && this.nativeChars <= this.limits.total) continue;
      this.native.remove(k);
      this.nativeChars -= len;
    }
    this.keyList = null;
  }

  private readJournal(): Record<string, JournalOp> {
    try {
      const v = JSON.parse(this.native.get(DIRTY_KEY) ?? "{}") as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, JournalOp>) : {};
    } catch {
      return {};
    }
  }

  private writeJournal(): void {
    try {
      if (this.journal.size) this.native.set(DIRTY_KEY, JSON.stringify(Object.fromEntries(this.journal)));
      else this.native.remove(DIRTY_KEY);
    } catch {
      // the journal is a safety net only
    }
  }

  get(key: string): string | null {
    return this.mem.get(key) ?? null;
  }

  set(key: string, value: string): void {
    this.savedAt.set(key, this.clock());
    if (!this.mem.has(key)) this.keyList = null;
    this.mem.set(key, value);
    const mirrored = this.mirror(key, value);
    this.persist(key, mirrored ? "m" : "x", value);
  }

  remove(key: string): void {
    if (!this.mem.has(key)) return;
    this.savedAt.set(key, this.clock());
    this.mem.delete(key);
    this.keyList = null;
    this.mirror(key, null);
    this.persist(key, "d", null);
  }

  /** Every key: IndexedDB's and localStorage's own (settings outside "starnet"). */
  keys(): string[] {
    if (!this.keyList) {
      const all = new Set<string>(this.mem.keys());
      for (const k of this.native.keys()) if (!isManaged(k) && k !== DIRTY_KEY) all.add(k);
      this.keyList = [...all];
    }
    return this.keyList;
  }

  invalidateKeys(): void {
    this.keyList = null;
  }

  /** localStorage itself, unwrapped - what can still fill up (the banner / the settings page). */
  nativeView(): Pick<Storage, "length" | "key" | "getItem"> {
    const keys = this.native.keys();
    return { length: keys.length, key: (i) => keys[i] ?? null, getItem: (k) => this.native.get(k) };
  }

  /** IndexedDB's share in characters (the settings page). */
  bigUsage(): number {
    let s = 0;
    for (const [k, v] of this.mem) s += k.length + v.length;
    return s;
  }

  /** Waits for every write IndexedDB has not confirmed yet. False = the last one was refused (it waits for the next save). */
  async flush(): Promise<boolean> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    // the write in progress, then one more for what waits (a failed one is not retried here - the next save retries)
    if (this.running) await this.running;
    if (this.queued.size) await this.writeQueued();
    return this.lastWriteOk;
  }

  private writeQueued(): Promise<void> {
    const changes = [...this.queued];
    const ops = new Map(this.queuedOps);
    this.queued.clear();
    this.queuedOps.clear();
    const run = this.backend
      .writeMany(changes)
      .then(() => {
        this.lastWriteOk = true;
        // confirmed: off the journal, unless saved again meanwhile (still queued)
        for (const [k] of changes) if (!this.queued.has(k)) this.journal.delete(k);
        this.writeJournal();
        this.noteWrites(changes.map(([k]) => k));
      })
      .catch(() => {
        this.lastWriteOk = false;
        // stays in the journal (the next start takes the localStorage copy when it fitted); tried again with the next save
        for (const [k, v] of changes) {
          if (!this.queued.has(k)) {
            this.queued.set(k, v);
            this.queuedOps.set(k, ops.get(k) ?? "x");
          }
        }
      })
      .finally(() => {
        this.running = null;
      });
    this.running = run;
    return run;
  }

  private readWrites(): Record<string, string> {
    try {
      const v = JSON.parse(this.native.get(WRITES_KEY) ?? "{}") as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
    } catch {
      return {};
    }
  }

  /** 🔄 These keys are in IndexedDB as this page wrote them (after the write was confirmed). */
  private noteWrites(keys: string[]): void {
    try {
      const map = this.readWrites();
      const mark = `${this.clock()}:${this.pageId}`;
      for (const k of keys) map[k] = mark;
      this.native.set(WRITES_KEY, JSON.stringify(map));
    } catch {
      // a full localStorage: the other page reads this key again at its next start
    }
  }

  /**
   * 🔄 Re-reads from IndexedDB the keys another page (the background page, or the app in front) wrote since this page last
   * looked - before the background page's round, and when the app comes back to the screen. A key saved here and not
   * yet written keeps this page's value (it is the newer). Returns the keys whose value here changed.
   */
  async syncFromOthers(): Promise<string[]> {
    const map = this.readWrites();
    let newest = this.seenAt;
    const theirs: string[] = [];
    const mine = (k: string, t: number) => (this.savedAt.get(k) ?? -1) >= t;
    for (const [k, mark] of Object.entries(map)) {
      const cut = mark.indexOf(":");
      const t = Number(mark.slice(0, cut));
      if (!Number.isFinite(t) || t <= this.seenAt || mark.slice(cut + 1) === this.pageId) continue;
      newest = Math.max(newest, t);
      if (isManaged(k) && !mine(k, t)) theirs.push(k);
    }
    this.seenAt = newest;
    if (theirs.length === 0) return [];
    const got = this.backend.getMany ? await this.backend.getMany(theirs) : await this.backend.loadAll();
    const changed: string[] = [];
    for (const k of theirs) {
      if (mine(k, Number(map[k]!.slice(0, map[k]!.indexOf(":"))))) continue; // saved here while reading: this page's is newer
      const v = got.get(k) ?? null;
      if (v === this.get(k)) continue;
      if (v === null) this.mem.delete(k);
      else this.mem.set(k, v);
      this.keyList = null;
      changed.push(k);
    }
    return changed;
  }

  /** True when localStorage now holds this value too. */
  private mirror(key: string, value: string | null): boolean {
    const before = this.native.get(key);
    const oldLen = before === null ? 0 : key.length + before.length;
    if (value !== null && value.length < this.limits.maxValue && this.nativeChars - oldLen + key.length + value.length <= this.limits.total) {
      try {
        this.native.set(key, value);
        this.nativeChars += key.length + value.length - oldLen;
        return true;
      } catch {
        // full: drop the copy below
      }
    }
    if (before !== null) {
      this.native.remove(key);
      this.nativeChars -= oldLen;
    }
    return false;
  }

  private persist(key: string, op: JournalOp, value: string | null): void {
    this.journal.set(key, op);
    this.writeJournal();
    this.queued.set(key, value);
    this.queuedOps.set(key, op);
    // 💰 A money record goes to IndexedDB at once (no 300 ms gather): a freeze or a kill in that gap lost it.
    if (isFinancialKey(key)) this.schedule(0);
    else if (!this.timer) this.schedule();
  }

  /** Any money record waiting for IndexedDB (or being written now). */
  hasPendingFinancial(): boolean {
    if (this.running) return true;
    for (const k of this.queued.keys()) if (isFinancialKey(k)) return true;
    return false;
  }

  /** 💰 Waits (up to `timeoutMs`) until every money record is confirmed by IndexedDB. False = still waiting / the write
   * failed - the screen stays open and says so instead of closing on an unsaved operation. */
  async confirmFinancial(timeoutMs = 4000): Promise<boolean> {
    if (!this.hasPendingFinancial()) return true;
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
    await Promise.race([this.flush(), timeout]);
    return !this.hasPendingFinancial();
  }

  /** 0 while a money record waits, the gather delay otherwise. */
  private nextDelay(): number {
    return this.hasPendingFinancial() ? 0 : this.delayMs;
  }

  private schedule(delay = this.delayMs): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.running) {
        // one write at a time: the next waits for this one
        void this.running.then(() => this.queued.size && this.schedule(this.nextDelay()));
        return;
      }
      if (this.queued.size) void this.writeQueued();
    }, delay);
  }
}

// ---- the IndexedDB backend ----

const DB_NAME = "starnet-data";
const STORE = "kv";
const BEFORE = "before";
const MOVED_KEY = "moved";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains(BEFORE)) db.createObjectStore(BEFORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("blocked"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function indexedDbBackend(db: IDBDatabase): KvBackend {
  const write = (fn: (s: IDBObjectStore) => void, store = STORE) => {
    const tx = db.transaction(store, "readwrite");
    fn(tx.objectStore(store));
    return txDone(tx);
  };
  return {
    loadAll: () =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const store = tx.objectStore(STORE);
        const keysReq = store.getAllKeys();
        const valsReq = store.getAll();
        tx.oncomplete = () => {
          const out = new Map<string, string>();
          const keys = keysReq.result;
          const vals = valsReq.result as unknown[];
          keys.forEach((k, i) => {
            const v = vals[i];
            if (typeof k === "string" && typeof v === "string") out.set(k, v);
          });
          resolve(out);
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
    put: (k, v) => write((s) => s.put(v, k)),
    writeMany: (changes) =>
      write((s) => {
        for (const [k, v] of changes) {
          if (v === null) s.delete(k);
          else s.put(v, k);
        }
      }),
    del: (k) => write((s) => s.delete(k)),
    getMany: (keys) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const store = tx.objectStore(STORE);
        const out = new Map<string, string>();
        for (const k of keys) {
          const req = store.get(k);
          req.onsuccess = () => {
            if (typeof req.result === "string") out.set(k, req.result);
          };
        }
        tx.oncomplete = () => resolve(out);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
    replaceAll: (entries) =>
      write((s) => {
        s.clear();
        for (const [k, v] of entries) s.put(v, k);
      }),
    saveBefore: (snapshot, at) => write((s) => s.put(JSON.stringify(snapshot), at), BEFORE),
    markMoved: (info) => write((s) => s.put(JSON.stringify(info), MOVED_KEY), BEFORE),
    isMoved: () =>
      new Promise((resolve, reject) => {
        const req = db.transaction(BEFORE, "readonly").objectStore(BEFORE).get(MOVED_KEY);
        req.onsuccess = () => resolve(typeof req.result === "string");
        req.onerror = () => reject(req.error);
      }),
  };
}

// ---- wrapping window.localStorage ----

let installed: BigStore | null = null;

/** The running store (null = the app runs on plain localStorage). */
export function bigStore(): BigStore | null {
  return installed;
}

/** For measuring how full the phone's localStorage itself is. */
/** 💰 True when every money record is safely written (always true when the big storage is not in use: localStorage is
 * written at once). Used before a money screen closes. */
export async function moneyWritesConfirmed(): Promise<boolean> {
  return installed ? installed.confirmFinancial() : true;
}

/** 💾 Everything saved up to now is on the phone's disk. Asked before noting «read up to here»: the big stores go to the disk a moment later
 * than the small notes, and a phone killed in between would remember that it has what it lost. */
export async function savedToDisk(): Promise<boolean> {
  return installed ? installed.flush().catch(() => false) : true;
}

export function nativeStorageView(): Pick<Storage, "length" | "key" | "getItem"> {
  return installed ? installed.nativeView() : window.localStorage;
}

/** Wraps Storage.prototype for `target` only: managed keys go to the store; sessionStorage is never touched. */
export function wrapStorage(store: BigStore, target: Storage, proto: Storage = Object.getPrototypeOf(target) as Storage): void {
  const get = proto.getItem;
  const set = proto.setItem;
  const remove = proto.removeItem;
  const key = proto.key;
  const clear = proto.clear;
  const lengthDesc = Object.getOwnPropertyDescriptor(proto, "length");
  proto.getItem = function (this: Storage, k: string) {
    return this === target && isManaged(String(k)) ? store.get(String(k)) : get.call(this, k);
  };
  proto.setItem = function (this: Storage, k: string, v: string) {
    if (this === target && isManaged(String(k))) return store.set(String(k), String(v));
    set.call(this, k, v);
    if (this === target) store.invalidateKeys();
  };
  proto.removeItem = function (this: Storage, k: string) {
    if (this === target && isManaged(String(k))) return store.remove(String(k));
    remove.call(this, k);
    if (this === target) store.invalidateKeys();
  };
  proto.key = function (this: Storage, i: number) {
    return this === target ? (store.keys()[i] ?? null) : key.call(this, i);
  };
  proto.clear = function (this: Storage) {
    if (this === target) for (const k of [...store.keys()]) if (isManaged(k)) store.remove(k);
    clear.call(this);
    if (this === target) store.invalidateKeys();
  };
  if (lengthDesc?.get) {
    const nativeLength = lengthDesc.get;
    Object.defineProperty(proto, "length", {
      configurable: true,
      enumerable: lengthDesc.enumerable,
      get(this: Storage) {
        return this === target ? store.keys().length : (nativeLength.call(this) as number);
      },
    });
  }
}

function nativeOf(ls: Storage): NativeStorage {
  const proto = Object.getPrototypeOf(ls) as Storage;
  const get = proto.getItem;
  const set = proto.setItem;
  const remove = proto.removeItem;
  const key = proto.key;
  const lengthGet = Object.getOwnPropertyDescriptor(proto, "length")?.get;
  return {
    get: (k) => get.call(ls, k),
    set: (k, v) => set.call(ls, k, v),
    remove: (k) => remove.call(ls, k),
    keys: () => {
      const n = lengthGet ? (lengthGet.call(ls) as number) : ls.length;
      const out: string[] = [];
      for (let i = 0; i < n; i++) {
        const k = key.call(ls, i);
        if (k !== null) out.push(k);
      }
      return out;
    },
  };
}

/**
 * Starts the big storage, once, before the app shows its data. Must run before anything else wraps setItem (the team
 * link's «send within a second» sits on top of it).
 */
export async function startBigStorage(): Promise<StartResult> {
  if (installed) return { kind: "loaded" };
  if (typeof window === "undefined" || typeof indexedDB === "undefined") return { kind: "failed", migrated: false };
  const ls = window.localStorage;
  const native = nativeOf(ls);
  const migrated = native.get(INFO_KEY) !== null;
  let db: IDBDatabase;
  try {
    db = await openDb();
  } catch {
    return { kind: "failed", migrated };
  }
  const store = new BigStore(indexedDbBackend(db), native);
  const result = await store.init();
  if (result.kind === "failed") return result;
  wrapStorage(store, ls);
  installed = store;
  // the app leaves the screen: push every save into IndexedDB now
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void store.flush();
  });
  // 💰 the page can be closed without a visibility change: push the pending saves on pagehide too
  window.addEventListener("pagehide", () => void store.flush());
  return result;
}

/** When the data moved, how many keys and characters (the settings page). */
export function loadMigrationInfo(): MigrationInfo | null {
  try {
    return JSON.parse(window.localStorage.getItem(INFO_KEY) ?? "null") as MigrationInfo | null;
  } catch {
    return null;
  }
}
