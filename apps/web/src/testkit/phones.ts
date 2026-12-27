/**
 * 🧪 Whole phones, for the tests of the links between them: each has its own storage, its own copy of the app's modules (so its own memory
 * too) and its own device browsers; all of them speak to the REAL Worker (packages/sync-cloud) over SQLite, through a network a test can cut.
 * Several phones can run at the same moment: each one's work sees its own `window` (AsyncLocalStorage). The clock is the test's.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { vi } from "vitest";
import { handle } from "../../../../packages/sync-cloud/src/core";
import { testDb, type RawDb } from "../../../../packages/sync-cloud/src/testDb";

// whole phones on the real server code: a busy machine (the build's) needs more than the usual 5 seconds for one test
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

type Cookies = Record<string, string>;

/** What a device's browser holds on one phone: the sign-in ticket («» = signed out) and its mailbox's. */
export interface FakeBrowser {
  ticket: string;
  mail?: string;
}

export interface FakePhone {
  name: string;
  window: EventTarget & { localStorage: Storage; location: { pathname: string } };
  data: Map<string, string>;
  browsers: Map<string, FakeBrowser>;
  /** The app is up (false = the background page: no browsers). */
  app: boolean;
  /** The next native call of the browsers fails. */
  browsersFail: boolean;
  /** Every request this phone made. */
  calls: { method: string; path: string; query: Record<string, string>; body: unknown; status: number }[];
  /** Asked before a request goes out («request») and before its answer comes back («answer»): true = the network drops it there. */
  drop: (call: { method: string; path: string; n: number }, when: "request" | "answer") => boolean;
  /** The storage takes no more than this many characters. */
  quota: number;
  /** Devices whose browsers were read, one entry per call. */
  reads: string[][];
  checks: string[];
  /** Announcements (the app's event list). */
  told: string[];
  /** 🔴🟡 What the phone's own service was told to watch while the app is closed (its last word). */
  watch: string;
}

export interface World {
  raw: RawDb;
  url: string;
  /** Starlink's own truth: the tickets it still accepts. */
  starlink: Set<string>;
  /** 🔥 The operator's older Firebase: path → document. */
  firebase: Map<string, FireDoc>;
  phone(name: string, data?: Record<string, unknown>): FakePhone;
  /** Runs on that phone: `lib` loads one of the app's modules as that phone has it. */
  on<T>(phone: FakePhone, work: (lib: <M>(path: string) => Promise<M>) => Promise<T>): Promise<T>;
  /** The phone's pages are killed and opened again: its memory is gone, its storage stays. */
  restart(phone: FakePhone): void;
  /** Moves the clock. */
  wait(ms: number): void;
  now(): Date;
}

export interface FireDoc {
  fields: Record<string, { stringValue: string }>;
  createTime: string;
}

/** Firestore over HTTPS as the app asks it (lib/firestoreRest.ts): the anonymous sign-in, a document, a collection, a query by one text field. */
function askFirebase(docs: Map<string, FireDoc>, method: string, u: URL, body: unknown): { status: number; json: unknown } {
  if (!u.host.startsWith("firestore.")) return { status: 200, json: { idToken: "t", id_token: "t", refreshToken: "r", refresh_token: "r", expiresIn: "3600", expires_in: "3600" } };
  const path = decodeURIComponent(u.pathname.split("/documents/")[1] ?? "");
  const row = ([p, d]: [string, FireDoc]) => ({ name: `projects/demo/databases/(default)/documents/${p}`, ...d });
  const inside = (col: string) => [...docs].filter(([p]) => p.startsWith(`${col}/`) && !p.slice(col.length + 1).includes("/"));
  if (path.endsWith(":runQuery")) {
    const { from, where } = (body as { structuredQuery: { from: { collectionId: string }[]; where: { fieldFilter: { field: { fieldPath: string }; op: string; value: { stringValue: string } } } } }).structuredQuery;
    const { field, op, value } = where.fieldFilter;
    const found = inside(`${path.slice(0, -":runQuery".length)}/${from[0]!.collectionId}`).filter(([, d]) => {
      const v = d.fields[field.fieldPath]?.stringValue ?? "";
      return op === "LESS_THAN" ? v < value.stringValue : v > value.stringValue;
    });
    return { status: 200, json: found.length ? found.map((f) => ({ document: row(f) })) : [{}] };
  }
  const had = docs.get(path);
  if (method === "PATCH") {
    docs.set(path, { fields: { ...(u.searchParams.has("updateMask.fieldPaths") ? had?.fields : {}), ...(body as FireDoc).fields }, createTime: had?.createTime ?? new Date().toISOString() });
    return { status: 200, json: {} };
  }
  if (method === "DELETE") return docs.delete(path), { status: 200, json: {} };
  if (had) return { status: 200, json: row([path, had]) };
  if (path.split("/").length % 2 === 1) return { status: 200, json: { documents: inside(path).map(row) } };
  return { status: 404, json: { error: { status: "NOT_FOUND" } } };
}

const current = new AsyncLocalStorage<FakePhone>();
const here = (): FakePhone => {
  const phone = current.getStore();
  if (!phone) throw new Error("no phone is running this code");
  return phone;
};

function storageOf(phone: () => FakePhone): Storage {
  const size = (data: Map<string, string>) => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    get length() {
      return phone().data.size;
    },
    key: (i: number) => [...phone().data.keys()][i] ?? null,
    getItem: (k: string) => phone().data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const p = phone();
      if (p.quota < Infinity && size(p.data) - (p.data.get(k)?.length ?? 0) + String(v).length > p.quota) throw new DOMException("full", "QuotaExceededError");
      p.data.set(k, String(v));
    },
    removeItem: (k: string) => void phone().data.delete(k),
    clear: () => phone().data.clear(),
  } as Storage;
}

let visit = 0;
/** A device's cookies as the phone reads them: the ticket, and one that changes at every read. */
const cookiesOf = (b: FakeBrowser): Cookies => {
  visit += 1;
  const line = `${b.ticket ? `Starlink.Com.Access.V1=${b.ticket}; ` : ""}visit=${visit}`;
  return { "https://www.starlink.com": line, "https://www.starlink.com/account": line };
};
const ticketIn = (c: Cookies): string => /Starlink\.Com\.Access\.V1=([^;]+)/.exec(Object.values(c).join("; "))?.[1] ?? "";

/** lib/localBrowser.ts for the phone that is running: its own browsers. */
function fakeBrowsers(starlink: Set<string>) {
  return {
    isRunningInAndroidApp: () => here().app,
    async exportAccountSessions(ids: string[], mailbox = false, opts: { onError?: (m: string) => void } = {}) {
      const p = here();
      p.reads.push(ids);
      await new Promise((r) => setTimeout(r, 0));
      if (!p.app) return {};
      if (p.browsersFail) {
        opts.onError?.("the native side refused");
        return {};
      }
      const out: Record<string, Cookies> = {};
      for (const id of ids) {
        const b = p.browsers.get(id);
        if (!b) continue;
        out[id] = cookiesOf(b);
        if (mailbox && b.mail) out[`mail:${id}`] = { "https://outlook.live.com": b.mail };
      }
      return out;
    },
    async importAccountSessions(sessions: Record<string, Cookies>) {
      const p = here();
      if (!p.app || p.browsersFail) return { ok: false, importedCount: 0 };
      let importedCount = 0;
      for (const [id, c] of Object.entries(sessions)) {
        if (id.startsWith("mail:")) p.browsers.set(id.slice(5), { ...(p.browsers.get(id.slice(5)) ?? { ticket: "" }), mail: Object.values(c)[0]! });
        else {
          p.browsers.set(id, { ...(p.browsers.get(id) ?? {}), ticket: ticketIn(c) });
          importedCount += 1;
        }
      }
      return { ok: true, importedCount };
    },
    async checkAccountSession(id: string) {
      const p = here();
      p.checks.push(id);
      const b = p.browsers.get(id);
      return !b?.ticket ? "none" : starlink.has(b.ticket) ? "loggedIn" : "loginRequired";
    },
    async deleteIsolatedAccountSession(id: string) {
      return here().browsers.delete(id);
    },
    async setAlertWatch(json: string) {
      here().watch = json;
      return { running: true };
    },
  };
}

/** A new world: an empty server, no phones. Call it in the test (it sets the clock and the globals; `closeWorld` puts them back). */
export async function openWorld(start = "2026-12-24T08:00:00.000Z"): Promise<World> {
  const db = await testDb();
  const url = "https://sync-test.example.workers.dev";
  const starlink = new Set<string>();
  const firebase = new Map<string, FireDoc>();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(start) });
  const modules = new Map<FakePhone, Promise<Record<string, unknown>>>();
  Object.defineProperty(globalThis, "window", { configurable: true, get: () => current.getStore()?.window });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => current.getStore()?.window.localStorage });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const phone = here();
    const u = new URL(String(input));
    const call = { method: init?.method ?? "GET", path: u.pathname, n: phone.calls.length };
    if (phone.drop(call, "request")) throw new TypeError("no network");
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    const google = u.host.endsWith(".googleapis.com");
    const body = init?.body && !String(init.body).startsWith("grant_type=") ? (JSON.parse(String(init.body)) as unknown) : null;
    const query = Object.fromEntries(u.searchParams);
    const out = google ? askFirebase(firebase, call.method, u, body) : await handle(db, { method: call.method, path: u.pathname, query, bearer: auth.startsWith("Bearer ") ? auth.slice(7) : null, body, size: String(init?.body ?? "").length }, new Date());
    phone.calls.push({ method: call.method, path: u.pathname, query, body, status: out.status });
    if (phone.drop(call, "answer")) throw new TypeError("no network");
    return new Response(JSON.stringify(out.json), { status: out.status });
  });
  return {
    raw: db.raw,
    url,
    starlink,
    firebase,
    phone(name, data = {}) {
      const phone: FakePhone = {
        name,
        data: new Map(Object.entries(data).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])),
        browsers: new Map(),
        app: true,
        browsersFail: false,
        calls: [],
        drop: () => false,
        quota: Infinity,
        reads: [],
        checks: [],
        told: [],
        watch: "",
        window: undefined as never,
      };
      phone.window = Object.assign(new EventTarget(), {
        localStorage: storageOf(() => phone),
        location: { pathname: "/", href: "/", reload: () => undefined },
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
        setInterval: globalThis.setInterval,
        clearInterval: globalThis.clearInterval,
      }) as unknown as FakePhone["window"];
      return phone;
    },
    on(phone, work) {
      const lib = async <M,>(path: string): Promise<M> => {
        let graph = modules.get(phone);
        if (!graph) modules.set(phone, (graph = load(phone, starlink)));
        const m = (await graph)[path];
        if (!m) throw new Error(`testkit: add «${path}» to GRAPH`);
        return m as M;
      };
      return current.run(phone, () => work(lib));
    },
    restart(phone) {
      modules.delete(phone);
    },
    wait(ms) {
      vi.setSystemTime(Date.now() + ms);
    },
    now: () => new Date(),
  };
}

export function closeWorld(): void {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.doUnmock("../lib/localBrowser");
  vi.doUnmock("../lib/appEvents");
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
}

/** One phone's module graph: everything it uses is loaded in one go, so its modules share their memory with each other - and with no other
 * phone's. (Two phones are never loaded at the same moment: the module registry is one.) */
let loading: Promise<unknown> = Promise.resolve();
const GRAPH = [
  "bigStorage", "cfSync", "cfHints", "repLinkTeam", "repLinkPhone", "repLinkState", "repSyncRun", "repSyncStore", "repDownlinkRun", "repCopy", "repDeviceTransfer", "repWorkspace", "repStore", "repMode",
  "demoAccountStore", "clientStore", "deviceLink", "repSync", "repLinkCrypto", "recentDevices", "currencyStore", "repCopyApply", "repPair", "repCopySend",
  "cloudDocs", "docsState", "docsRound", "chat", "chatIncoming", "chatOutbox", "chatTransport", "teamSelf", "repFlags", "flagSend", "flagsIncoming", "repFlagLink", "teamSessions", "cloudSessions", "sessionPlaces",
  "callLink", "alertWatchRun", "teamFirebase", "firestoreRest", "localBrowser",
  "cashStore", "invoiceStore", "storeStore", "warehouseStore", "posCart", "storeSave", "warehouseReports", "repGoods", "repStoreAccount",
] as const;

function load(phone: FakePhone, starlink: Set<string>): Promise<Record<string, unknown>> {
  const run = loading.then(() =>
    current.run(phone, async () => {
      vi.resetModules();
      vi.doMock("../lib/localBrowser", () => fakeBrowsers(starlink));
      vi.doMock("../lib/appEvents", () => {
        const tell = (text: string) => void here().told.push(text);
        return { announce: tell, notifyPhone: async (text: string) => tell(text), tellOwner: async () => true, HOME_ROUTE: "/", REPS_ROUTE: "/representatives", REP_INBOX_ROUTE: "/representatives#rep-inbox" };
      });
      const out: Record<string, unknown> = {};
      for (const name of GRAPH) out[name] = await import(`../lib/${name}.ts`);
      return out;
    }),
  );
  loading = run.catch(() => undefined);
  return run;
}
