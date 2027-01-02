import { describe, expect, it } from "vitest";
import { BigStore, DIRTY_BG_KEY, DIRTY_KEY, INFO_KEY, isManaged, WRITES_KEY, type KvBackend, type MigrationInfo, type NativeStorage, type Versions, type WriteGuard } from "./bigStorage";

class MemNative implements NativeStorage {
  data = new Map<string, string>();
  quota = Infinity;
  used() {
    let s = 0;
    for (const [k, v] of this.data) s += k.length + v.length;
    return s;
  }
  get(k: string) {
    return this.data.get(k) ?? null;
  }
  set(k: string, v: string) {
    const old = this.data.get(k);
    const next = this.used() - (old === undefined ? 0 : k.length + old.length) + k.length + v.length;
    if (next > this.quota) throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
    this.data.set(k, v);
  }
  remove(k: string) {
    this.data.delete(k);
  }
  keys() {
    return [...this.data.keys()];
  }
}

class MemBackend implements KvBackend {
  data = new Map<string, string>();
  before: Record<string, string> | null = null;
  moved: MigrationInfo | null = null;
  failPut = false;
  writes = 0;
  corrupt = false;
  /** Writes wait until release() (to test a phone killed mid-save). */
  hold = false;
  private waiting: (() => void)[] = [];
  release() {
    for (const w of this.waiting.splice(0)) w();
  }
  private async gate() {
    if (this.hold) await new Promise<void>((r) => this.waiting.push(r));
  }
  async loadAll() {
    const out = new Map(this.data);
    if (this.corrupt) for (const k of out.keys()) out.set(k, "x");
    return out;
  }
  versions: Versions = {};
  /** Like the real one: the check and the save are one step (nothing awaited in between). */
  async writeMany(changes: [string, string | null][], guard?: WriteGuard) {
    this.writes += 1;
    await this.gate();
    if (this.failPut) throw new Error("put");
    const settled = new Map<string, string | null>();
    for (const [k, v] of changes) {
      const free = !guard || (this.versions[k] ?? "") === guard.known(k);
      const keep = free ? v : guard.settle(k, this.data.get(k) ?? null);
      if (!free) settled.set(k, keep);
      if (keep === null) this.data.delete(k);
      else this.data.set(k, keep);
      if (guard) this.versions[k] = guard.version;
    }
    return settled;
  }
  async readVersions() {
    return { ...this.versions };
  }
  async replaceAll(e: Map<string, string>) {
    this.data = new Map(e);
  }
  async saveBefore(s: Record<string, string>) {
    this.before = { ...s };
  }
  async markMoved(info: MigrationInfo) {
    this.moved = info;
  }
  async isMoved() {
    return this.moved !== null;
  }
}

const big = (n: number) => "x".repeat(n);
const limits = { maxValue: 1000, total: 5000 };

function phone() {
  const native = new MemNative();
  native.set("starnet_customer_ledger_v1", JSON.stringify([{ id: "a", amount: 100 }]));
  native.set("starnet_clients_v1", big(3000));
  native.set("starnet.theme", "dark");
  native.set("starnet.lang", "ar");
  native.set("other_lib", "keep");
  return native;
}

describe("BigStore - the first move", () => {
  it("copies every starnet key, keeps a «before» copy, notes it, and frees the big keys from localStorage", async () => {
    const native = phone();
    const backend = new MemBackend();
    const store = new BigStore(backend, native, limits);
    const r = await store.init(new Date("2026-11-25T10:00:00Z"));
    expect(r.kind).toBe("moved");
    expect([...backend.data.keys()].sort()).toEqual(["starnet.lang", "starnet_clients_v1", "starnet_customer_ledger_v1"]);
    expect(backend.before?.["starnet_clients_v1"]).toBe(big(3000));
    expect(backend.moved?.keys).toBe(3);
    expect(native.get(INFO_KEY)).not.toBeNull();
    // the big one left localStorage, the small ones stay as a copy, a library's key is untouched
    expect(native.get("starnet_clients_v1")).toBeNull();
    expect(native.get("starnet.theme")).toBe("dark");
    expect(native.get("other_lib")).toBe("keep");
    expect(store.get("starnet_clients_v1")).toBe(big(3000));
  });

  it("changes nothing when IndexedDB doesn't read back what was written", async () => {
    const native = phone();
    const backend = new MemBackend();
    backend.corrupt = true;
    const r = await new BigStore(backend, native, limits).init();
    expect(r).toEqual({ kind: "failed", migrated: false });
    expect(native.get("starnet_clients_v1")).toBe(big(3000));
    expect(native.get(INFO_KEY)).toBeNull();
    expect(backend.moved).toBeNull();
  });

  it("moves even when localStorage is too full for the note (IndexedDB keeps it)", async () => {
    const native = phone();
    native.quota = native.used();
    const backend = new MemBackend();
    const r = await new BigStore(backend, native, limits).init();
    expect(r.kind).toBe("moved");
    expect(backend.moved).not.toBeNull();
    // the room made by the move takes the note too
    expect(native.get(INFO_KEY)).not.toBeNull();
  });
});

describe("BigStore - after the move", () => {
  async function moved() {
    const native = phone();
    const backend = new MemBackend();
    await new BigStore(backend, native, limits).init();
    return { native, backend };
  }

  it("loads from IndexedDB, never from the incomplete localStorage", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits);
    expect((await store.init()).kind).toBe("loaded");
    expect(store.get("starnet_clients_v1")).toBe(big(3000));
    expect(store.get("starnet_customer_ledger_v1")).toContain("100");
  });

  it("a write goes to memory, IndexedDB and (when small) localStorage; a big one has no localStorage copy", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits);
    await store.init();
    store.set("starnet_cash_entries_v1", "[1]");
    store.set("starnet_store_items_v1", big(2000));
    expect(store.get("starnet_cash_entries_v1")).toBe("[1]");
    await store.flush();
    expect(backend.data.get("starnet_cash_entries_v1")).toBe("[1]");
    expect(backend.data.get("starnet_store_items_v1")).toBe(big(2000));
    expect(native.get("starnet_cash_entries_v1")).toBe("[1]");
    expect(native.get("starnet_store_items_v1")).toBeNull();
    expect(native.get(DIRTY_KEY)).toBeNull();
  });

  it("never throws on a full localStorage", async () => {
    const { native, backend } = await moved();
    native.quota = native.used();
    const store = new BigStore(backend, native, limits);
    await store.init();
    expect(() => store.set("starnet_cash_entries_v1", "[1,2,3]")).not.toThrow();
    await store.flush();
    expect(backend.data.get("starnet_cash_entries_v1")).toBe("[1,2,3]");
  });

  it("a phone killed before IndexedDB confirmed: the next start takes the newer localStorage copy", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits);
    await store.init();
    backend.hold = true;
    store.set("starnet.lang", "light");
    store.remove("starnet_customer_ledger_v1");
    expect(JSON.parse(native.get(DIRTY_KEY) ?? "{}")).toEqual({ "starnet.lang": "m ", starnet_customer_ledger_v1: "d " });
    // killed: the held writes never land
    const next = new BigStore(backend, native, limits);
    backend.hold = false;
    await next.init();
    expect(next.get("starnet.lang")).toBe("light");
    expect(next.get("starnet_customer_ledger_v1")).toBeNull();
    expect(backend.data.get("starnet.lang")).toBe("light");
    expect(native.get(DIRTY_KEY)).toBeNull();
  });

  it("🛟 no room when the app opens again: it opens with what he had saved, and writes it once there is room", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits, 0);
    await store.init();
    backend.failPut = true;
    store.set("starnet.lang", "light");
    store.remove("starnet_customer_ledger_v1");
    await store.flush();
    // written by something that ran before the big storage: too big for a copy, and the only one there is
    native.set("starnet_new_v1", big(1500));
    for (let i = 0; i < 2; i++) {
      const again = new BigStore(backend, native, limits, 0);
      expect(await again.init()).toEqual({ kind: "loaded" });
      expect([again.get("starnet.lang"), again.get("starnet_customer_ledger_v1"), again.get("starnet_new_v1"), again.get("starnet_clients_v1")]).toEqual(["light", null, big(1500), big(3000)]);
      expect(await again.flush()).toBe(false);
      expect(JSON.parse(native.get(DIRTY_KEY) ?? "{}")).toEqual({ "starnet.lang": "m ", starnet_customer_ledger_v1: "d ", starnet_new_v1: "m " });
    }
    const last = new BigStore(backend, native, limits, 0);
    await last.init();
    backend.failPut = false;
    expect(await last.flush()).toBe(true);
    expect([backend.data.get("starnet.lang"), backend.data.has("starnet_customer_ledger_v1"), backend.data.get("starnet_new_v1")]).toEqual(["light", false, big(1500)]);
    expect(native.get(DIRTY_KEY)).toBeNull();
  });

  it("reads the journal an older build left (no version in its notes)", async () => {
    const { native, backend } = await moved();
    native.set("starnet.lang", "light");
    native.set(DIRTY_KEY, JSON.stringify({ "starnet.lang": "m", starnet_customer_ledger_v1: "d", starnet_clients_v1: "x" }));
    const next = new BigStore(backend, native, limits);
    await next.init();
    expect([next.get("starnet.lang"), next.get("starnet_customer_ledger_v1"), next.get("starnet_clients_v1")]).toEqual(["light", null, big(3000)]);
  });

  it("a big key whose save was cut keeps IndexedDB's last value (no localStorage copy to trust)", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits);
    await store.init();
    backend.hold = true;
    store.set("starnet_clients_v1", big(4000));
    const next = new BigStore(backend, native, limits);
    backend.hold = false;
    await next.init();
    expect(next.get("starnet_clients_v1")).toBe(big(3000));
  });

  it("a failed IndexedDB write stays in the journal", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits);
    await store.init();
    backend.failPut = true;
    store.set("starnet.lang", "light");
    await store.flush();
    expect(JSON.parse(native.get(DIRTY_KEY) ?? "{}")).toEqual({ "starnet.lang": "m " });
  });

  it("lists IndexedDB's keys and localStorage's own ones (backup / team link iterate localStorage)", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits);
    await store.init();
    expect(store.keys().sort()).toEqual(["other_lib", "starnet.bigStorage", "starnet.lang", "starnet.theme", "starnet_clients_v1", "starnet_customer_ledger_v1"]);
    store.set("starnet_new_v1", "1");
    expect(store.keys()).toContain("starnet_new_v1");
    store.remove("starnet_new_v1");
    expect(store.keys()).not.toContain("starnet_new_v1");
  });

  it("the moved note in IndexedDB alone is enough (localStorage lost it): still no re-move from localStorage", async () => {
    const { native, backend } = await moved();
    native.remove(INFO_KEY);
    native.set("starnet_clients_v1", "stale");
    const store = new BigStore(backend, native, limits);
    expect((await store.init()).kind).toBe("loaded");
    expect(store.get("starnet_clients_v1")).toBe(big(3000));
  });

  it("measures localStorage itself (what can still fill up), not IndexedDB", async () => {
    const { native, backend } = await moved();
    const store = new BigStore(backend, native, limits);
    await store.init();
    const view = store.nativeView();
    const keys = Array.from({ length: view.length }, (_, i) => view.key(i));
    expect(keys).not.toContain("starnet_clients_v1");
    expect(store.bigUsage()).toBeGreaterThan(3000);
  });
});

describe("keys the pre-app scripts use", () => {
  it("stay in localStorage only (the safe mode's counter, the theme)", () => {
    expect(isManaged("starnet.safeMode")).toBe(false);
    expect(isManaged("starnet.boots")).toBe(false);
    expect(isManaged("starnet.theme")).toBe(false);
    expect(isManaged("starnet_clients_v1")).toBe(true);
    expect(isManaged("starnet.deviceLinkBase")).toBe(true);
  });
});

describe("💰 money saves go at once (his Dec 12 2026 «كل عملية مالية تُحفظ فورًا»)", () => {
  it("a money record reaches IndexedDB at once, not after the 300 ms gather", async () => {
    const native = phone();
    const backend = new MemBackend();
    const store = new BigStore(backend, native, limits);
    await store.init();
    store.set("starnet_cash_entries_v1", "[7]");
    expect(store.hasPendingFinancial()).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(backend.data.get("starnet_cash_entries_v1")).toBe("[7]");
    await store.flush();
    expect(store.hasPendingFinancial()).toBe(false);
    expect(native.get(DIRTY_KEY)).toBeNull();
  });

  it("confirmFinancial: true once IndexedDB has the money record, false when the write failed", async () => {
    const native = phone();
    const backend = new MemBackend();
    const store = new BigStore(backend, native, limits);
    await store.init();
    expect(await store.confirmFinancial()).toBe(true);
    store.set("starnet_cash_entries_v1", "[1]");
    expect(await store.confirmFinancial()).toBe(true);
    expect(backend.data.get("starnet_cash_entries_v1")).toBe("[1]");
    backend.failPut = true;
    store.set("starnet_cash_entries_v1", "[2]");
    expect(await store.confirmFinancial(200)).toBe(false);
    backend.failPut = false;
    expect(await store.confirmFinancial()).toBe(true);
    expect(backend.data.get("starnet_cash_entries_v1")).toBe("[2]");
  });

  it("an ordinary save still waits for the gather", async () => {
    const native = phone();
    const backend = new MemBackend();
    const store = new BigStore(backend, native, limits);
    await store.init();
    store.set("starnet.someSetting", "x");
    await new Promise((r) => setTimeout(r, 20));
    expect(backend.data.get("starnet.someSetting")).toBeUndefined();
    await store.flush();
    expect(backend.data.get("starnet.someSetting")).toBe("x");
  });
});

describe("⚡ saves gathered (his Nov 25 2026 «يدخل ويخرج تلقائيًا»)", () => {
  it("many saves of a big store = one IndexedDB write with the last value", async () => {
    const native = phone();
    const backend = new MemBackend();
    const store = new BigStore(backend, native, limits);
    await store.init();
    const before = backend.writes;
    for (let i = 0; i < 50; i++) store.set("starnet_clients_v1", big(3000 + i));
    store.set("starnet_cash_entries_v1", "[9]");
    await store.flush();
    expect(backend.writes - before).toBe(1);
    expect(backend.data.get("starnet_clients_v1")).toBe(big(3049));
    expect(backend.data.get("starnet_cash_entries_v1")).toBe("[9]");
    expect(native.get(DIRTY_KEY)).toBeNull();
  });

  it("a save made while a write is running goes in the next one", async () => {
    const native = phone();
    const backend = new MemBackend();
    const store = new BigStore(backend, native, limits, 0);
    await store.init();
    backend.hold = true;
    store.set("starnet_cash_entries_v1", "[1]");
    await new Promise((r) => setTimeout(r, 5));
    store.set("starnet_cash_entries_v1", "[2]");
    backend.hold = false;
    backend.release();
    await store.flush();
    expect(backend.data.get("starnet_cash_entries_v1")).toBe("[2]");
    expect(native.get(DIRTY_KEY)).toBeNull();
  });
});


describe("🔄 two pages on the same data (the app in front, the team link's background page)", () => {
  const LEDGER = "starnet_customer_ledger_v1";
  const DEVICES = "starnet_demo_accounts_v1";
  type Device = { id: string; [field: string]: unknown };
  async function twoPages(delay = 0) {
    const native = phone();
    native.set(DEVICES, JSON.stringify([{ id: "d1", name: "one" }, { id: "d2", name: "two" }]));
    const backend = new MemBackend();
    const front = new BigStore(backend, native, limits, delay);
    await front.init();
    const bg = new BigStore(backend, native, limits, delay, false);
    await bg.init();
    return { native, backend, front, bg };
  }
  const list = (s: BigStore | MemBackend) => JSON.parse((s instanceof BigStore ? s.get(DEVICES) : s.data.get(DEVICES)) ?? "[]") as Device[];
  const ids = (s: BigStore | MemBackend) => list(s).map((d) => d.id).sort();
  const edit = (s: BigStore, change: (d: Device[]) => Device[]) => s.set(DEVICES, JSON.stringify(change(list(s))));

  it("the background page reads what the app saved after it started, and the app reads what the background wrote", async () => {
    const { front, bg } = await twoPages();
    front.set(LEDGER, '[{"id":"a","amount":100},{"id":"b","amount":13500}]');
    await front.flush();
    expect(bg.get(LEDGER)).toBe('[{"id":"a","amount":100}]');
    expect(await bg.syncFromOthers()).toEqual([LEDGER]);
    expect(bg.get(LEDGER)).toContain("13500");
    // nothing new: nothing re-read
    expect(await bg.syncFromOthers()).toEqual([]);
    bg.set(LEDGER, '[{"id":"b","amount":13500}]');
    bg.remove("starnet_clients_v1");
    await bg.flush();
    expect((await front.syncFromOthers()).sort()).toEqual([LEDGER, "starnet_clients_v1"].sort());
    expect(front.get(LEDGER)).toBe('[{"id":"b","amount":13500}]');
    expect(front.get("starnet_clients_v1")).toBeNull();
    // a page never re-reads its own writes
    expect(await bg.syncFromOthers()).toEqual([]);
  });

  it("🤝 the background page writes its older copy after he saved in front: both stay (it used to wipe what he had just added)", async () => {
    const { backend, front, bg } = await twoPages();
    // he opened the app, added a device and archived one, while the background page still waited for an answer …
    edit(front, (l) => [...l.map((d) => (d.id === "d1" ? { ...d, archivedAt: "2026-12-24" } : d)), { id: "mine", name: "his new one" }]);
    await front.flush();
    // … which then puts a rep's device and a changed name on the copy it holds
    edit(bg, (l) => [...l.map((d) => (d.id === "d2" ? { ...d, name: "two, renamed" } : d)), { id: "rep1", name: "the rep's" }]);
    await bg.flush();
    expect(ids(backend)).toEqual(["d1", "d2", "mine", "rep1"]);
    // the page that wrote second holds the whole of it at once, the other one at its next look
    expect(ids(bg)).toEqual(["d1", "d2", "mine", "rep1"]);
    expect(await bg.syncFromOthers()).toEqual([DEVICES]); // (its own memory changed under it: told once)
    expect(await bg.syncFromOthers()).toEqual([]);
    expect(await front.syncFromOthers()).toEqual([DEVICES]);
    expect(list(front)).toEqual(list(backend));
    expect(list(front).find((d) => d.id === "d1")?.archivedAt).toBe("2026-12-24");
    expect(list(front).find((d) => d.id === "d2")?.name).toBe("two, renamed");
  });

  it("🤝 what one page removed stays removed; the same field changed on both is the one of the app in front, whoever writes last", async () => {
    for (const frontFirst of [true, false]) {
      const { backend, front, bg } = await twoPages();
      edit(front, (l) => l.filter((d) => d.id !== "d2").map((d) => ({ ...d, name: "front", phone: "1" })));
      edit(bg, (l) => l.map((d) => (d.id === "d1" ? { ...d, name: "bg", note: "2" } : d)));
      for (const p of frontFirst ? [front, bg] : [bg, front]) await p.flush();
      expect(list(backend)).toEqual([{ id: "d1", name: "front", phone: "1", note: "2" }]);
    }
  });

  it("🤝 saved again while its write was running, and the other page had written: all three stay", async () => {
    const { backend, front, bg } = await twoPages();
    edit(bg, (l) => [...l, { id: "rep1" }]);
    await bg.flush();
    backend.hold = true;
    edit(front, (l) => [...l, { id: "one" }]);
    const write = front.flush();
    await new Promise((r) => setTimeout(r, 5));
    edit(front, (l) => [...l.filter((d) => d.id !== "d1"), { id: "two" }]);
    backend.hold = false;
    backend.release();
    await write;
    await front.flush();
    expect(ids(backend)).toEqual(["d2", "one", "rep1", "two"]);
    expect(ids(front)).toEqual(["d2", "one", "rep1", "two"]);
    expect(await front.syncFromOthers()).toEqual([DEVICES]);
  });

  it("a refused write is tried again on the right common copy", async () => {
    const { backend, front, bg } = await twoPages();
    backend.failPut = true;
    edit(front, (l) => [...l, { id: "one" }]);
    expect(await front.flush()).toBe(false);
    edit(front, (l) => [...l.filter((d) => d.id !== "d1"), { id: "two" }]);
    backend.failPut = false;
    edit(bg, (l) => [...l, { id: "rep1" }]);
    await bg.flush();
    expect(await front.flush()).toBe(true);
    expect(ids(backend)).toEqual(["d2", "one", "rep1", "two"]);
  });

  it("a save made while the other page's copy is being read is kept", async () => {
    const { backend, front, bg } = await twoPages();
    edit(bg, (l) => [...l, { id: "rep1" }]);
    await bg.flush();
    const all = backend.loadAll.bind(backend);
    backend.loadAll = async () => {
      const got = await all();
      // he saves, and it is written, while this answer is on its way
      edit(front, (l) => [...l, { id: "mine" }]);
      await front.flush();
      return got;
    };
    await front.syncFromOthers();
    expect(ids(front)).toEqual(["d1", "d2", "mine", "rep1"]);
    expect(ids(backend)).toEqual(["d1", "d2", "mine", "rep1"]);
  });

  it("killed in front with a save not written yet, and the background page had written that key: the next start keeps both", async () => {
    const { native, backend, front, bg } = await twoPages();
    edit(bg, (l) => [...l, { id: "rep1" }]);
    await bg.flush();
    backend.hold = true;
    edit(front, (l) => [...l, { id: "mine" }]); // (small: its copy is in localStorage)
    backend.hold = false;
    const next = new BigStore(backend, native, limits, 0);
    await next.init();
    expect(ids(next)).toEqual(["d1", "d2", "mine", "rep1"]);
    expect(ids(backend)).toEqual(["d1", "d2", "mine", "rep1"]);
  });

  it("🛟 no room when the app opens again, and the background page had written that key since: both stay", async () => {
    const { native, backend, front, bg } = await twoPages();
    edit(bg, (l) => [...l, { id: "rep1" }]);
    await bg.flush();
    backend.failPut = true;
    edit(front, (l) => [...l, { id: "mine" }]);
    await front.flush();
    const next = new BigStore(backend, native, limits, 0);
    expect((await next.init()).kind).toBe("loaded");
    expect(ids(next)).toEqual(["d1", "d2", "mine", "rep1"]);
    // the background page writes once more before there is room for this one
    backend.failPut = false;
    await bg.syncFromOthers();
    edit(bg, (l) => [...l, { id: "rep2" }]);
    await bg.flush();
    expect(await next.flush()).toBe(true);
    expect(ids(next)).toEqual(["d1", "d2", "mine", "rep1", "rep2"]);
    expect(ids(backend)).toEqual(["d1", "d2", "mine", "rep1", "rep2"]);
  });

  it("each page keeps its own journal: the background page's writes never forget what the app still has to write", async () => {
    const { native, backend, front, bg } = await twoPages(60_000);
    backend.hold = true;
    front.set("starnet.lang", "light");
    bg.set("starnet.repLinkState", "1");
    backend.hold = false;
    await bg.flush();
    expect(native.get(DIRTY_BG_KEY)).toBeNull();
    expect(Object.keys(JSON.parse(native.get(DIRTY_KEY) ?? "{}") as object)).toEqual(["starnet.lang"]);
    // killed now
    const next = new BigStore(backend, native, limits, 0);
    await next.init();
    expect(next.get("starnet.lang")).toBe("light");
  });

  it("🎲 hundreds of saves on both pages, in any order: nothing anyone added is missing, and both pages end with the same list", async () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    for (let game = 0; game < 40; game++) {
      const { backend, front, bg } = await twoPages(60_000);
      const alive = new Set(["d1", "d2"]);
      const gone = new Set<string>();
      let n = 0;
      const pages = [front, bg];
      for (let step = 0; step < 60; step++) {
        const p = pages[rnd(2)]!;
        const what = rnd(10);
        if (what < 4) {
          const id = `n${game}-${n++}`;
          edit(p, (l) => [...l, { id, v: 0 }]);
          alive.add(id);
        } else if (what < 6) {
          edit(p, (l) => l.map((d) => (rnd(4) === 0 ? { ...d, [p === front ? "f" : "b"]: step } : d)));
        } else if (what === 6) {
          const here = ids(p);
          if (here.length > 1) {
            const id = here[rnd(here.length)]!;
            edit(p, (l) => l.filter((d) => d.id !== id));
            alive.delete(id);
            gone.add(id);
          }
        } else if (what < 9) await p.flush();
        else await p.syncFromOthers();
      }
      // both write, both read
      for (const p of [front, bg, front]) await p.flush();
      for (const p of pages) await p.syncFromOthers();
      expect(ids(backend).filter((x) => !alive.has(x) && !gone.has(x))).toEqual([]);
      expect([...alive].filter((x) => !ids(backend).includes(x))).toEqual([]);
      expect(ids(front)).toEqual(ids(backend));
      expect(ids(bg)).toEqual(ids(backend));
    }
  });

  it("the pages' own notes stay out of the managed data", () => {
    for (const k of [WRITES_KEY, DIRTY_KEY, DIRTY_BG_KEY, INFO_KEY, "starnet.linkBgWrote"]) expect(isManaged(k)).toBe(false);
  });
});
