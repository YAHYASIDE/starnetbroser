import { describe, expect, it } from "vitest";
import type { FetchFn } from "./firestoreRest";
import type { LinkConfig, TeamMember } from "./deviceLink";
import { parseSessionsStatus, SESSIONS_STATUS_KEY, statusLines } from "./sessionsStatus";
import { firebaseSessions, runSessionRound, ticketFingerprint } from "./teamSessions";

// Fake data only - no real cookie. «stale» = a restored session Starlink has already ended (the phone keeps it a year).
const fresh = { "https://starlink.com": "_ga=x; Starlink.Com.Access.V1=chunks-1; Starlink.Com.Access.V1C1=NEW" };
const stale = { "https://starlink.com": "_ga=x; Starlink.Com.Access.V1=chunks-1; Starlink.Com.Access.V1C1=OLD" };
const base = { apiKey: "AIzaSyD-fake-key-0123456789abcdefghijklmn", projectId: "my-project-123", spaceId: "a".repeat(24), key: "b".repeat(64), enabled: true };
const team: TeamMember[] = [
  { id: "phone", name: "YAHYA 1", at: "" },
  { id: "m1", name: "الهاتف 2", at: "" },
];

function fakeFirebase(): { fetchFn: FetchFn; writes: () => number } {
  const docs = new Map<string, unknown>();
  let writes = 0;
  const fetchFn: FetchFn = async (url, init) => {
    const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (url.includes("accounts:signUp")) return respond(200, { idToken: "t", refreshToken: "r", expiresIn: "3600" });
    const path = decodeURIComponent(url.split("/documents/")[1] ?? "");
    if (init?.method === "PATCH") {
      writes += 1;
      docs.set(path, JSON.parse(String(init.body)));
      return respond(200, {});
    }
    return docs.has(path) ? respond(200, docs.get(path)) : respond(404, { error: { status: "NOT_FOUND" } });
  };
  return { fetchFn, writes: () => writes };
}

type Status = "loggedIn" | "loginRequired" | "none" | "unknown";
function phone(memberId: string, jar: Record<string, Record<string, string>>, extra: { probe?: Record<string, Status>; fresh?: (id: string) => boolean; reshape?: boolean } = {}) {
  const settings = new Map<string, string>();
  const probed: string[] = [];
  return {
    jar,
    settings,
    probed,
    deps: (fetchFn: FetchFn, now: number) => ({
      store: firebaseSessions({ ...base, memberId, name: memberId } as LinkConfig, team, fetchFn),
      accountIds: ["d1", "d2"],
      exportSessions: async (ids: string[]) => Object.fromEntries(ids.filter((id) => jar[id]).map((id) => [id, jar[id]!])),
      importSessions: async (s: Record<string, Record<string, string>>) => {
        for (const [id, c] of Object.entries(s)) {
          // the phone's own jar after a restore: the same ticket, in another shape (an extra cookie, another order)
          jar[id] = extra.reshape ? Object.fromEntries(Object.entries(c).map(([u, line]) => [u, `zz=1; ${line.split("; ").reverse().join("; ")}`])) : c;
        }
        return { ok: true, importedCount: Object.keys(s).length };
      },
      ...(extra.probe ? { checkSession: async (id: string) => (probed.push(id), extra.probe![id] ?? "unknown") } : {}),
      ...(extra.fresh ? { isFresh: extra.fresh } : {}),
      getSetting: (k: string) => settings.get(k) ?? null,
      setSetting: (k: string, v: string | null) => (v === null ? settings.delete(k) : settings.set(k, v)),
      now,
    }),
  };
}

describe("📥 an incoming session on a device that holds old cookies (his Dec 15 2026: «تصل ولا تُثبَّت»)", () => {
  it("the stale copy here is not sent over the sender's newer one, and the newer one is installed (the same import as «📋 لصق جلسة»)", async () => {
    const fb = fakeFirebase();
    const a = phone("phone", { d1: fresh });
    const b = phone("m1", { d1: stale }, { probe: { d1: "loginRequired" } });
    await runSessionRound(a.deps(fb.fetchFn, 1_000));
    // before: B sent its own stale copy first (never sent = «new»), which made its «sent» newer than A's offer - so A's was never taken
    const r = await runSessionRound(b.deps(fb.fetchFn, 2_000));
    expect(r).toMatchObject({ ok: true, sent: 0, taken: 1 });
    expect(b.jar.d1).toEqual(fresh);
  });

  it("no answer from the check: the copy here stays and the card says it is not verified yet", async () => {
    const fb = fakeFirebase();
    const a = phone("phone", { d1: fresh });
    const b = phone("m1", { d1: stale }, { probe: { d1: "unknown" }, fresh: () => false });
    await runSessionRound(a.deps(fb.fetchFn, 1_000));
    expect(await runSessionRound(b.deps(fb.fetchFn, 2_000))).toMatchObject({ ok: true, sent: 0, taken: 0 });
    expect(b.jar.d1).toEqual(stale);
    expect(parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null).take?.failures).toEqual([{ id: "d1", reason: "unverified" }]);
  });

  it("a device really signed in here is never written over (the check says so), and the card says why", async () => {
    const fb = fakeFirebase();
    const a = phone("phone", { d1: fresh });
    const b = phone("m1", { d1: stale }, { probe: { d1: "loggedIn" } });
    await runSessionRound(a.deps(fb.fetchFn, 1_000));
    const r = await runSessionRound(b.deps(fb.fetchFn, 2_000));
    expect(r).toMatchObject({ ok: true, taken: 0 });
    expect(b.jar.d1).toEqual(stale);
    expect(b.probed).toEqual(["d1"]);
    // declined offers are not asked about again (no check every round) - until a newer one comes
    await runSessionRound(b.deps(fb.fetchFn, 3_000_000));
    expect(b.probed).toEqual(["d1"]);
    const t = parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null).take;
    expect(t).toMatchObject({ fetched: 0, imported: 0, failures: [{ id: "d1", reason: "keptSignedIn" }] });
    expect(statusLines(parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null), 3_000).join("\n")).toContain("مسجّل الدخول هنا فعلًا");
  });

  it("a device the check finds signed out here (old cookies) takes the incoming one", async () => {
    const fb = fakeFirebase();
    const a = phone("phone", { d1: fresh });
    const b = phone("m1", { d1: stale }, { probe: { d1: "loginRequired" } });
    await runSessionRound(a.deps(fb.fetchFn, 1_000));
    const r = await runSessionRound(b.deps(fb.fetchFn, 2_000));
    expect(r).toMatchObject({ ok: true, taken: 1 });
    expect(b.jar.d1).toEqual(fresh);
    expect(parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null).take).toMatchObject({ fetched: 1, imported: 1, failures: [] });
  });

  it("what came in is not sent back, even when the phone reports it in another shape (no echo between the phones)", async () => {
    const fb = fakeFirebase();
    const a = phone("phone", { d1: fresh });
    const b = phone("m1", {}, { reshape: true });
    await runSessionRound(a.deps(fb.fetchFn, 1_000));
    await runSessionRound(b.deps(fb.fetchFn, 2_000));
    const before = fb.writes();
    expect(await runSessionRound(b.deps(fb.fetchFn, 60_000))).toMatchObject({ sent: 0, taken: 0 });
    expect(await runSessionRound(a.deps(fb.fetchFn, 120_000))).toMatchObject({ sent: 0, taken: 0 });
    expect(fb.writes()).toBe(before);
    expect(ticketFingerprint({ x: "a=1; Starlink.Com.Access.V1C1=t; Starlink.Com.Access.V1C1=t" })).toBe(ticketFingerprint({ x: "Starlink.Com.Access.V1C1=t; a=2" }));
  });

  it("an old session never sent from here goes out only when the device is known fresh (opened lately or read lately)", async () => {
    const fb = fakeFirebase();
    const a = phone("phone", { d1: stale, d2: fresh }, { fresh: (id) => id === "d2" });
    expect(await runSessionRound(a.deps(fb.fetchFn, 1_000))).toMatchObject({ ok: true, sent: 1 });
    const b = phone("m1", {});
    expect(await runSessionRound(b.deps(fb.fetchFn, 2_000))).toMatchObject({ taken: 1 });
    expect(b.jar.d2).toEqual(fresh);
    expect(b.jar.d1).toBeUndefined();
  });

  it("offers for devices that this phone does not have (another id) are counted on the card", async () => {
    const fb = fakeFirebase();
    const a = phone("phone", { d1: fresh, d9: fresh });
    const aDeps = a.deps(fb.fetchFn, 1_000);
    await runSessionRound({ ...aDeps, accountIds: ["d1", "d9"] });
    const b = phone("m1", {});
    await runSessionRound(b.deps(fb.fetchFn, 2_000));
    expect(parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null).take).toMatchObject({ foreign: 1, imported: 1 });
  });
});
