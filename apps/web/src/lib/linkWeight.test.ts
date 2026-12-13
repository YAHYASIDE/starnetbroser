import { describe, expect, it } from "vitest";
import { CONFLICTS_CHARS, CONFLICTS_KEEP, LOG_KEEP_DAYS, LOG_SIZE, capConflicts, capLog, dropFirebaseBase, isLinkedKey, LINK_BASE_KEY, linkPending, loadActivityLog, loadConflicts, saveLinkConfig, trimLinkNotes, type LinkStorage } from "./deviceLink";
import { handle } from "../../../../packages/sync-cloud/src/core";
import { testDb } from "../../../../packages/sync-cloud/src/testDb";
import type { FetchFn } from "./firestoreRest";
import { cfBackToFirebase, cfCreate, cfOn, cfResume, cfSeed, CF_BASE_KEY } from "./cfSync";
import { baselineOf, flattenAll } from "./deviceSync";

/** 🧹 His Dec 12 2026: the link's log (574 KB), conflicts (340 KB) and the Firebase base (354 KB) weighed on YAHYA 1. */

const NOW = Date.parse("2026-12-12T12:00:00Z");
const day = 24 * 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();

function memory(initial: Record<string, string> = {}): LinkStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    readAll: () => Object.fromEntries([...data].filter(([k]) => isLinkedKey(k))),
    read: (k) => data.get(k) ?? null,
    write: (k, v) => (v === null ? data.delete(k) : data.set(k, v)),
    getSetting: (k) => data.get(k) ?? null,
    setSetting: (k, v) => (v === null ? data.delete(k) : data.set(k, v)),
  };
}
const act = (at: string, n: number) => ({ at, by: "Demo", kind: "add" as const, k: "starnet_cash_entries_v1", r: `r${n}`, label: `fake ${n}`, notable: false });
const conflict = (at: string, n: number) => ({ k: "starnet_cash_entries_v1", r: `r${n}`, kept: "local" as const, lost: JSON.stringify({ id: `r${n}` }), at, seenAt: at });

describe("🧹 the link's notes stay small", () => {
  it("the log keeps the last 30 days and at most LOG_SIZE lines, newest first", () => {
    const list = [act(iso(NOW - 1 * day), 1), act(iso(NOW - 29 * day), 2), act(iso(NOW - 31 * day), 3), act(iso(NOW - 90 * day), 4)];
    expect(capLog(list, NOW).map((a) => a.r)).toEqual(["r1", "r2"]);
    const many = Array.from({ length: LOG_SIZE + 50 }, (_, i) => act(iso(NOW - i * 1000), i));
    expect(capLog(many, NOW)).toHaveLength(LOG_SIZE);
    expect(capLog(many, NOW)[0]!.r).toBe("r0");
    expect(LOG_KEEP_DAYS).toBe(30);
  });

  it("the conflicts keep the last 30 days and at most CONFLICTS_KEEP", () => {
    const list = [conflict(iso(NOW - 2 * day), 1), conflict(iso(NOW - 40 * day), 2)];
    expect(capConflicts(list, NOW).map((c) => c.r)).toEqual(["r1"]);
    const many = Array.from({ length: CONFLICTS_KEEP + 20 }, (_, i) => conflict(iso(NOW - i * 1000), i));
    expect(capConflicts(many, NOW)).toHaveLength(CONFLICTS_KEEP);
  });

  it("big conflicts (3.5 KB of lost text each) are cut by size, newest kept, and the cut is written once", () => {
    const big = (at: string, n: number) => ({ ...conflict(at, n), lost: JSON.stringify({ id: `r${n}`, note: "x".repeat(3500) }) });
    const list = Array.from({ length: CONFLICTS_KEEP }, (_, i) => big(iso(NOW - i * 1000), i));
    expect(JSON.stringify(list).length).toBeGreaterThan(340_000);
    const kept = capConflicts(list, NOW);
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(CONFLICTS_CHARS + 4000);
    expect(kept.length).toBeLessThan(CONFLICTS_KEEP);
    expect(kept[0]!.r).toBe("r0");
    const s = memory({ "starnet.deviceLinkConflicts": JSON.stringify(list) });
    expect(trimLinkNotes(s, NOW).conflicts).toBeGreaterThan(0);
    expect(s.getSetting("starnet.deviceLinkConflicts")!.length).toBeLessThanOrEqual(CONFLICTS_CHARS + 4000);
    expect(trimLinkNotes(s, NOW).conflicts).toBe(0);
  });

  it("an old phone's big notes are cut once at start, and only rewritten when they shrink", () => {
    const s = memory({
      "starnet.deviceLinkLog": JSON.stringify(Array.from({ length: 3000 }, (_, i) => act(iso(NOW - i * 3600_000), i))),
      "starnet.deviceLinkConflicts": JSON.stringify(Array.from({ length: 200 }, (_, i) => conflict(iso(NOW - i * 3600_000), i))),
    });
    const cut = trimLinkNotes(s, NOW);
    expect(cut.log).toBeGreaterThan(0);
    expect(cut.conflicts).toBeGreaterThan(0);
    expect(loadActivityLog(s).length).toBeLessThanOrEqual(LOG_SIZE);
    expect(loadConflicts(s).length).toBeLessThanOrEqual(CONFLICTS_KEEP);
    // everything left is newer than 30 days
    expect(loadActivityLog(s).every((a) => NOW - Date.parse(a.at) <= 30 * day)).toBe(true);
    const text = s.getSetting("starnet.deviceLinkLog");
    expect(trimLinkNotes(s, NOW)).toEqual({ log: 0, conflicts: 0 });
    expect(s.getSetting("starnet.deviceLinkLog")).toBe(text);
  });

  it("a read of unchanged notes is served from memory (same lines), and a changed text is parsed again", () => {
    const s = memory({ "starnet.deviceLinkLog": JSON.stringify([act(iso(NOW), 1)]) });
    expect(loadActivityLog(s)).toEqual(loadActivityLog(s));
    s.setSetting("starnet.deviceLinkLog", JSON.stringify([act(iso(NOW), 2)]));
    expect(loadActivityLog(s)[0]!.r).toBe("r2");
    s.setSetting("starnet.deviceLinkLog", null);
    expect(loadActivityLog(s)).toEqual([]);
  });
});

async function fakeCloudflare() {
  const db = await testDb();
  const fetchFn: FetchFn = async (url, init) => {
    const u = new URL(url);
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const out = await handle(db, { method: init?.method ?? "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), bearer: auth.startsWith("Bearer ") ? auth.slice(7) : null, body, size: String(init?.body ?? "").length }, new Date());
    return new Response(JSON.stringify(out.json), { status: out.status });
  };
  return fetchFn;
}

describe("🧹 the Firebase copy of the agreed state", () => {
  const link = { apiKey: "k", projectId: "p", spaceId: "s", key: "ab".repeat(32), memberId: "phone", name: "YAHYA", enabled: true };
  const cash = JSON.stringify([{ id: "c1", amount: 5 }, { id: "c2", amount: 6 }]);

  it("is removed when Cloudflare takes over, and the Cloudflare copy stays", async () => {
    const fetchFn = await fakeCloudflare();
    const s = memory({ starnet_cash_entries_v1: cash, [LINK_BASE_KEY]: JSON.stringify(baselineOf(flattenAll({ starnet_cash_entries_v1: cash }))) });
    saveLinkConfig(s, link);
    await cfCreate(s, "https://sync-test.example.workers.dev", "YAHYA 1", fetchFn);
    await cfSeed(s, fetchFn, new Date("2026-12-12T08:00:00Z"));
    expect(s.getSetting(LINK_BASE_KEY)).toBeNull();
    expect(s.getSetting(CF_BASE_KEY)).not.toBeNull();
    expect(cfOn(s)).toBe(true);
  });

  it("dropFirebaseBase says whether it removed anything", () => {
    const s = memory({ [LINK_BASE_KEY]: "{}" });
    expect(dropFirebaseBase(s)).toBe(true);
    expect(dropFirebaseBase(s)).toBe(false);
  });

  it("going back to Firebase rebuilds it from Cloudflare's agreed copy: nothing is re-sent, a later change is", async () => {
    const fetchFn = await fakeCloudflare();
    const s = memory({ starnet_cash_entries_v1: cash });
    saveLinkConfig(s, { ...link, enabled: false });
    await cfCreate(s, "https://sync-test.example.workers.dev", "YAHYA 1", fetchFn);
    await cfSeed(s, fetchFn, new Date("2026-12-12T08:00:00Z"));
    expect(s.getSetting(LINK_BASE_KEY)).toBeNull();
    expect(cfBackToFirebase(s).ok).toBe(true);
    const rebuilt = JSON.parse(s.getSetting(LINK_BASE_KEY)!) as Record<string, { hashes: Record<string, string> }>;
    expect(Object.keys(rebuilt.starnet_cash_entries_v1!.hashes).sort()).toEqual(["c1", "c2"]);
    // «ما في الطريق» against the rebuilt copy: nothing waiting; after a change, exactly that record
    expect(linkPending(s).outgoing).toEqual([]);
    s.write("starnet_cash_entries_v1", JSON.stringify([{ id: "c1", amount: 5 }, { id: "c2", amount: 6 }, { id: "c3", amount: 7 }]));
    expect(linkPending(s).outgoing.map((o) => o.r)).toEqual(["c3"]);
    // and Cloudflare again: the Firebase copy goes again
    expect(cfResume(s).ok).toBe(true);
    expect(s.getSetting(LINK_BASE_KEY)).toBeNull();
  });

  it("«ما في الطريق» while Cloudflare runs reads Cloudflare's copy", async () => {
    const fetchFn = await fakeCloudflare();
    const s = memory({ starnet_cash_entries_v1: cash });
    await cfCreate(s, "https://sync-test.example.workers.dev", "YAHYA 1", fetchFn);
    await cfSeed(s, fetchFn, new Date("2026-12-12T08:00:00Z"));
    expect(linkPending(s, CF_BASE_KEY).outgoing).toEqual([]);
    // against a missing Firebase copy everything would look new - the reason the screen passes Cloudflare's
    expect(linkPending(s).outgoing.length).toBeGreaterThan(0);
  });
});
