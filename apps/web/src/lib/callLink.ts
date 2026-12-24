"use client";

/**
 * 📞 Where the two phones of a call meet (callSignal.ts, components/CallManager.tsx): one small document, `calls/<id>` - its state plain, the
 * connection's descriptions sealed - on the operator's Cloudflare, looked at every second or so while it rings; and on the older Firebase too
 * for a conversation whose other side may still be only there (chatTransport.ts). The caller puts the call on each way; the first one it is
 * answered on is the call's from then on, and the phones ringing on the other are told.
 */

import { callDocPath, type CallState } from "./callSignal";
import { firestoreFor, type ChatTarget, type FbRoute } from "./chatTransport";
import { docsLink, openDoc, sealDoc, spaceKey, type DocsLink } from "./cloudDocs";
import { updateDocumentFields, writeDocument } from "./firestoreRest";

export interface CallDoc {
  state?: string;
  offer?: string;
  answer?: string;
  /** 🔄 A new path for the voice after a drop: the caller's offer and its number, the answer to it, and the other side asking for one. */
  reoffer?: string;
  rev?: string;
  reanswer?: string;
  rerev?: string;
  ask?: string;
}
const SEALED = ["offer", "answer", "reoffer", "reanswer"] as const;

/** One way to the call's document. */
export interface CallWay {
  key: string;
  create(f: Record<string, string>): Promise<boolean>;
  set(f: Record<string, string>): Promise<boolean>;
  /** Null = it is not there; throws when it could not be read. */
  read(): Promise<CallDoc | null>;
  /** Every change, until the returned function is called. `failed` = this way can't be followed. */
  follow(on: (d: CallDoc) => void, failed: () => void): { stop(): void; hurry(): void };
}

export interface CallLine {
  /** (The caller) the call, on every way; false = none took it. */
  open(offer: string): Promise<boolean>;
  /** (The one called) what it says now, opened. Null = it is not there, or could not be read. */
  look(): Promise<CallDoc | null>;
  set(f: CallDoc): Promise<boolean>;
  follow(on: (d: CallDoc) => void, failed: () => void): void;
  /** A drop: look now, not at the next turn. */
  hurry(): void;
  /** They talk: the looks may be rarer. */
  talking: boolean;
  close(): void;
}

const seal = async (f: CallDoc, key: string): Promise<Record<string, string>> => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) if (typeof v === "string") out[k] = (SEALED as readonly string[]).includes(k) ? await sealDoc(v, key) : v;
  return out;
};

async function unseal(d: CallDoc, key: string): Promise<CallDoc> {
  const out: CallDoc = { ...d };
  for (const k of SEALED) {
    const text = d[k] ? await openDoc(d[k], key) : null;
    if (text === null) delete out[k];
    else out[k] = text;
  }
  return out;
}

/** The call over the ways there are. `mine` = this phone calls. */
export function lineOver(ways: CallWay[], mine: boolean): CallLine {
  let chosen: CallWay | null = ways.length === 1 ? ways[0]! : null;
  const follows = new Map<CallWay, { stop(): void; hurry(): void }>();
  const choose = (way: CallWay) => {
    chosen = way;
    for (const [w, f] of follows) {
      if (w === way) continue;
      f.stop();
      follows.delete(w);
    }
  };
  const settle = async (jobs: Promise<boolean>[]) => (await Promise.all(jobs.map((j) => j.catch(() => false)))).some(Boolean);
  const line: CallLine = {
    talking: false,
    open: (offer) => settle(ways.map(async (w) => w.create(await seal({ state: "ringing" satisfies CallState, offer }, w.key)))),
    async look() {
      let found: CallDoc | null = null;
      for (const way of ways) {
        let d: CallDoc | null = null;
        try {
          d = await way.read();
        } catch {
          continue; // a weak network: the other way may answer
        }
        if (!d) continue;
        // over, or taken by another phone: whatever the other way still says
        if (d.state !== "ringing") return { state: d.state };
        if (found) continue;
        const opened = await unseal(d, way.key);
        if (!opened.offer) continue; // another key: not readable here
        found = opened;
        choose(way);
      }
      return found;
    },
    set: (f) => settle((chosen ? [chosen] : ways).map(async (w) => w.set(await seal(f, w.key)))),
    follow(on, failed) {
      let left = 0;
      for (const way of chosen ? [chosen] : ways) {
        left += 1;
        // one after the other, as they came
        let turn = Promise.resolve();
        const f = way.follow(
          (raw) => {
            turn = turn.then(async () => {
              if (!follows.has(way)) return;
              const d = await unseal(raw, way.key);
              if (!follows.has(way)) return;
              if (mine && !chosen && (d.state === "answered" || d.state === "declined")) {
                // taken here: the phones that ring on the other way stop
                const others = ways.filter((w) => w !== way);
                choose(way);
                for (const w of others) void w.set({ state: d.state === "answered" ? "answered" : "ended" }).catch(() => undefined);
              }
              on(d);
            });
          },
          () => {
            follows.delete(way);
            if (--left === 0) failed();
          },
        );
        follows.set(way, f);
      }
    },
    hurry: () => follows.forEach((f) => f.hurry()),
    close() {
      for (const f of follows.values()) f.stop();
      follows.clear();
    },
  };
  return line;
}

/** ☁️ Looks this often while it rings and connects, and while they talk. */
const RINGING_MS = 1_200;
const TALKING_MS = 3_000;

export function cloudWay(link: DocsLink, space: string, key: string, id: string, talking: () => boolean): CallWay {
  const col = `${space}/calls`;
  const get = async () => {
    const r = await link.read({ get: [{ col, id }] });
    if (!r.ok) throw new Error(r.message);
    return r.value.docs[0] ?? null;
  };
  const write = (op: "put" | "set") => async (f: Record<string, string>) => (await link.write([{ op, col, id, f }])).ok;
  return {
    key,
    create: write("put"),
    set: write("set"),
    read: async () => (await get())?.f ?? null,
    follow(on) {
      let stopped = false;
      let timer = 0;
      let last = 0;
      const look = async () => {
        window.clearTimeout(timer);
        try {
          const d = await get();
          if (!stopped && d && d.seq > last) {
            last = d.seq;
            on(d.f);
          }
        } catch {
          // no connection for a moment: the next look
        }
        if (stopped) return;
        window.clearTimeout(timer);
        timer = window.setTimeout(look, talking() ? TALKING_MS : RINGING_MS);
      };
      void look();
      return {
        stop() {
          stopped = true;
          window.clearTimeout(timer);
        },
        hurry: () => void look(),
      };
    },
  };
}

function firebaseWay(fb: FbRoute, id: string): CallWay {
  const path = callDocPath(fb.spaceId, id);
  return {
    key: fb.key,
    create: async (f) => (await writeDocument(fb, path, { ...f, at: String(Date.now()) })).ok,
    set: async (f) => (await updateDocumentFields(fb, path, f)).ok,
    async read() {
      const { db, fs } = await firestoreFor(fb);
      return ((await fs.getDoc(fs.doc(db, "starnet", fb.spaceId, "calls", id))).data() as CallDoc | undefined) ?? null;
    },
    follow(on, failed) {
      let stopped = false;
      let off: (() => void) | null = null;
      void (async () => {
        try {
          const { db, fs } = await firestoreFor(fb);
          if (stopped) return;
          off = fs.onSnapshot(
            fs.doc(db, "starnet", fb.spaceId, "calls", id),
            (snap) => {
              const d = snap.data() as CallDoc | undefined;
              if (d) on(d);
            },
            () => undefined,
          );
        } catch {
          if (!stopped) failed();
        }
      })();
      return {
        stop() {
          stopped = true;
          off?.();
        },
        hurry: () => undefined, // it tells by itself
      };
    },
  };
}

/** Null = this phone has no way to that conversation now. */
export async function callLine(target: ChatTarget, id: string, mine: boolean): Promise<CallLine | null> {
  const ways: CallWay[] = [];
  let line: CallLine | null = null;
  if (target.cloud) {
    const [link, key] = [await docsLink(), await spaceKey(target.cloud)];
    if (link && key) ways.push(cloudWay(link, target.cloud, key, id, () => line?.talking ?? false));
  }
  if (target.fb) ways.push(firebaseWay(target.fb, id));
  if (ways.length === 0) return null;
  line = lineOver(ways, mine);
  return line;
}
