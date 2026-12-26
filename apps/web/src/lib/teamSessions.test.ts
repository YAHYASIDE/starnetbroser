import { describe, expect, it } from "vitest";
import type { FetchFn } from "./firestoreRest";
import type { LinkConfig, TeamMember } from "./deviceLink";
import { firebaseSessions, SESSION_SLICE_MS, sessionPacer, candidatesToTake, cleanSent, diagnoseSessions, isSignedInSession, runFastSessionRound, runSessionRound, sessionCandidates, sessionsNoteText, sessionFingerprint, sessionsToSend, sessionsToTake, ticketFingerprint } from "./teamSessions";

// Fake data only - no real cookie.
const IN = (v: string) => ({ "https://starlink.com": `_ga=x; Starlink.Com.Access.V1=chunks-2; Starlink.Com.Access.V1C1=${v}` });
const OUT = { "https://starlink.com": "_ga=x; cf_bm=y" };
function fakeFirebase(): FetchFn {
  const docs = new Map<string, unknown>();
  return async (url, init) => {
    const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (url.includes("accounts:signUp")) return respond(200, { idToken: "t", refreshToken: "r", expiresIn: "3600" });
    const path = decodeURIComponent(url.split("/documents/")[1] ?? "");
    if (init?.method === "PATCH") {
      docs.set(path, JSON.parse(String(init.body)));
      return respond(200, {});
    }
    return docs.has(path) ? respond(200, docs.get(path)) : respond(404, { error: { status: "NOT_FOUND" } });
  };
}

const base = { apiKey: "AIzaSyD-fake-key-0123456789abcdefghijklmn", projectId: "my-project-123", spaceId: "a".repeat(24), key: "b".repeat(64), enabled: true };
const team: TeamMember[] = [
  { id: "phone", name: "هاتفي", at: "" },
  { id: "m1", name: "المسؤول 2", at: "" },
];

function member(memberId: string, cookies: Record<string, Record<string, string>>) {
  const settings = new Map<string, string>();
  const jar = { ...cookies };
  return {
    jar,
    deps: (fetchFn: FetchFn, now: number) => ({
      store: firebaseSessions({ ...base, memberId, name: memberId } as LinkConfig, team, fetchFn),
      accountIds: ["d1", "d2"],
      exportSessions: async (ids: string[]) => Object.fromEntries(ids.filter((id) => jar[id]).map((id) => [id, jar[id]!])),
      importSessions: async (s: Record<string, Record<string, string>>) => {
        Object.assign(jar, s);
        return { ok: true, importedCount: Object.keys(s).length };
      },
      getSetting: (k: string) => settings.get(k) ?? null,
      setSetting: (k: string, v: string | null) => (v === null ? settings.delete(k) : settings.set(k, v)),
      now,
    }),
  };
}

describe("🔐 Starlink sessions in the team (his Oct 31 2026 choice)", () => {
  it("sends a new session, resends a changed one only after 6 hours", () => {
    const local = { d1: IN("1"), d2: {}, d3: OUT };
    expect(sessionsToSend(local, {}, 0)).toEqual(["d1"]);
    const sent = { d1: { h: sessionFingerprint(IN("1")), at: 0 } };
    expect(sessionsToSend(local, sent, 1)).toEqual([]);
    const changed = { d1: IN("2") };
    expect(sessionsToSend(changed, sent, 60_000)).toEqual([]);
    expect(sessionsToSend(changed, sent, 6 * 3_600_000)).toEqual(["d1"]);
  });

  it("a new sign-in (another ticket) goes at once; other cookies changing still wait 6 hours (his Nov 8 2026 report)", () => {
    const before = { "https://starlink.com": "_ga=x; Starlink.Com.Access.V1C1=old" };
    const sent = { d1: { h: sessionFingerprint(before), at: 0, t: ticketFingerprint(before) } };
    expect(sessionsToSend({ d1: { "https://starlink.com": "_ga=y; Starlink.Com.Access.V1C1=old" } }, sent, 60_000)).toEqual([]);
    expect(sessionsToSend({ d1: { "https://starlink.com": "_ga=x; Starlink.Com.Access.V1C1=new" } }, sent, 60_000)).toEqual(["d1"]);
    expect(ticketFingerprint(OUT)).toBe("");
  });

  it("takes the team's newest session - also over an older one held here (his Nov 9 2026 «يخرجه مرات ويخرجني مرات»)", () => {
    const newest = { d1: { member: "m1", at: 10 }, d2: { member: "m1", at: 10 } };
    const local = { d1: IN("mine"), d2: OUT };
    expect(sessionsToTake(newest, {}, local, {}, false).map((t) => t.id)).toEqual(["d1", "d2"]);
    // mine is newer than theirs: kept
    expect(sessionsToTake(newest, {}, local, { d1: { h: "x", at: 20 } }, false).map((t) => t.id)).toEqual(["d2"]);
    // signed out here: what this phone sent before (an older build sent the empty one) doesn't stop it
    expect(sessionsToTake(newest, {}, local, { d1: { h: "x", at: 20 }, d2: { h: "x", at: 99 } }, false).map((t) => t.id)).toEqual(["d2"]);
    expect(sessionsToTake(newest, {}, local, {}, true).map((t) => t.id)).toEqual(["d1", "d2"]);
    expect(sessionsToTake(newest, { d1: 10, d2: 10 }, local, {}, false)).toEqual([]);
  });

  it("a device signed in on the phone opens signed in on «المسؤول 2», and is not sent back", async () => {
    const firebase = fakeFirebase();
    const phone = member("phone", { d1: IN("1") });
    const admin = member("m1", {});
    expect(await runSessionRound(phone.deps(firebase, 1000))).toMatchObject({ ok: true, sent: 1 });
    expect(await runSessionRound(admin.deps(firebase, 2000))).toMatchObject({ ok: true, sent: 0, taken: 1 });
    expect(admin.jar.d1).toEqual(IN("1"));
    expect(await runSessionRound(admin.deps(firebase, 3000))).toMatchObject({ sent: 0, taken: 0 });
  });

  it("🔑 tells a Starlink sign-in from what any visit leaves", () => {
    expect(isSignedInSession(IN("abc"))).toBe(true);
    expect(isSignedInSession({ "Starlink.Com.Access.V1": "chunks-1" })).toBe(true);
    expect(isSignedInSession(OUT)).toBe(false);
    expect(isSignedInSession({ "https://starlink.com": "Starlink.Com.Access.V1=" })).toBe(false);
    expect(isSignedInSession(undefined)).toBe(false);
    expect(cleanSent({ d1: { h: "a", at: 1 }, d2: { h: "b", at: 2 } }, { d1: IN("1"), d2: OUT })).toEqual({ sent: { d1: { h: "a", at: 1 } }, dropped: 1 });
  });

  it("his Nov 5 2026 report: «المسؤول 2» opened the devices signed out first - the team's sessions still come in", async () => {
    const firebase = fakeFirebase();
    const phone = member("phone", { d1: IN("1"), d2: IN("2") });
    // «المسؤول 2» opened both devices once (signed out), and an older build sent those as its own, newer
    const admin = member("m1", { d1: OUT, d2: OUT });
    expect(await runSessionRound(phone.deps(firebase, 1000))).toMatchObject({ ok: true, sent: 2 });
    const older = admin.deps(firebase, 2000);
    older.setSetting("starnet.teamSessionsSent", JSON.stringify({ d1: { h: "x", at: 2000 }, d2: { h: "y", at: 2000 } }));
    // its round: nothing of its own goes out, both of the phone's come in
    expect(await runSessionRound(older)).toMatchObject({ ok: true, sent: 0, taken: 2 });
    expect(admin.jar.d1).toEqual(IN("1"));
    expect(admin.jar.d2).toEqual(IN("2"));
    // the phone, asked to take the team's («📥»), never gets an empty one back
    expect(await runSessionRound(phone.deps(firebase, 3000), true)).toMatchObject({ ok: true });
    expect(phone.jar.d1).toEqual(IN("1"));
  });

  it("a ticket under another name shows by its size; the note says where a session stops", async () => {
    expect(isSignedInSession({ "https://starlink.com": `x=1; Starlink.Com.Sso=t` })).toBe(true);
    expect(isSignedInSession({ "https://api.starlink.com": `tk=${"a".repeat(1200)}` })).toBe(true);
    expect(isSignedInSession({ "https://starlink.com": `tk=${"a".repeat(300)}` })).toBe(false);
    const firebase = fakeFirebase();
    const phone = member("phone", { d1: IN("1"), d2: OUT });
    const admin = member("m1", { d1: OUT });
    const p = await runSessionRound(phone.deps(firebase, 1000));
    expect(sessionsNoteText(p)).toBe("🔐 هنا: 1 مسجّلة · 1 بلا دخول | من الفريق: 0 متاحة · أُخذت 0 | أُرسلت 1");
    expect(p.missing).toEqual([{ id: "d2", reason: "none" }]);
    const a = await runSessionRound(admin.deps(firebase, 2000), true);
    expect(sessionsNoteText(a)).toBe("🔐 هنا: 1 مسجّلة · 1 بلا دخول | من الفريق: 1 متاحة · أُخذت 1 | أُرسلت 0");
    expect(a.missing).toEqual([{ id: "d2", reason: "none" }]);
    expect(sessionsNoteText({ ok: false, sent: 0, taken: 0, message: "الربط غير مفعّل" })).toBe("⚠️ الجلسات: الربط غير مفعّل");
  });

  it("📊 the % while sessions come in; one that came and didn't work is named", async () => {
    const firebase = fakeFirebase();
    const phone = member("phone", { d1: IN("1"), d2: IN("2") });
    const admin = member("m1", {});
    await runSessionRound(phone.deps(firebase, 1000));
    const steps: string[] = [];
    const deps = { ...admin.deps(firebase, 2000), onProgress: (done: number, total: number) => steps.push(`${done}/${total}`) };
    expect(await runSessionRound(deps)).toMatchObject({ taken: 2, missing: [] });
    expect(steps).toEqual(["0/2", "1/2", "2/2"]);
    // its d1 stops working (signed out) - the same team session is not taken again, and he is told why
    admin.jar.d1 = OUT;
    const again = await runSessionRound(admin.deps(firebase, 3000));
    expect(again.missing).toEqual([{ id: "d1", reason: "stale" }]);
  });

  it("⚡ the fast round: a device he just opened goes out at once, only it is read, and the others' sent list stays", async () => {
    const fb = fakeFirebase();
    const phone = member("phone", { d1: IN("1"), d2: IN("2") });
    // the full round sent both
    await runSessionRound(phone.deps(fb, 1_000));
    // a new sign-in on d1 only
    phone.jar.d1 = IN("9");
    const read: string[][] = [];
    const deps = phone.deps(fb, 2_000);
    const exportSessions = deps.exportSessions;
    deps.exportSessions = async (ids: string[]) => {
      read.push(ids);
      return exportSessions(ids);
    };
    const r = await runFastSessionRound(deps, ["d1"]);
    expect(r).toMatchObject({ ok: true, sent: 1 });
    expect(read).toEqual([["d1"]]);
    // «المسؤول 2» gets it by a fast round of its own (it only looks at what the index offers newer)
    const m1 = member("m1", {});
    const took = await runFastSessionRound(m1.deps(fb, 3_000), []);
    expect(took.taken).toBe(2);
    expect(m1.jar.d1).toEqual(IN("9"));
    // the phone's sent list still knows d2 (a partial round never drops the others)
    const again = await runSessionRound(phone.deps(fb, 4_000));
    expect(again.sent).toBe(0);
  });

  it("⚡ nothing to send and nothing newer offered = no work (no cookie read)", async () => {
    const fb = fakeFirebase();
    const phone = member("phone", { d1: IN("1") });
    await runSessionRound(phone.deps(fb, 1_000));
    let reads = 0;
    const deps = phone.deps(fb, 2_000);
    deps.exportSessions = async () => {
      reads += 1;
      return {};
    };
    const r = await runFastSessionRound(deps, []);
    expect(r).toMatchObject({ ok: true, sent: 0, taken: 0 });
    expect(reads).toBe(0);
  });

  it("🔍 the check says what each member offers and what is newer than what this phone holds (counts only)", async () => {
    const fb = fakeFirebase();
    const phone = member("phone", { d1: IN("1"), d2: IN("2") });
    await runSessionRound(phone.deps(fb, 5 * 60_000));
    const m1 = member("m1", {});
    const lines = await diagnoseSessions({ ...base, memberId: "m1", name: "m1" } as LinkConfig, team, (k) => m1.deps(fb, 0).getSetting(k), fb, 10 * 60_000);
    expect(lines[0]).toContain("أرسل 0");
    expect(lines.join("\n")).toContain("هاتفي: يعرض 2 جلسة");
    expect(lines.join("\n")).toContain("أحدث مما عندي: 2");
    expect(lines.join("\n")).toContain("منذ 5 د");
    expect(lines.join("\n")).not.toContain("Starlink.Com");
    // a member that never offered anything
    const alone = await diagnoseSessions({ ...base, memberId: "phone", name: "phone" } as LinkConfig, [{ id: "phone", name: "هاتفي", at: "" }, { id: "zz", name: "جديد", at: "" }], () => null, fb, 0);
    expect(alone.join("\n")).toContain("جديد: لم يعرض أي جلسة على الخادم بعد");
  });

  it("🩺 the check stops asking members once its time budget is spent (the screen never waits for the whole team)", async () => {
    let calls = 0;
    const counting: typeof fetch = async () => {
      calls++;
      return new Response("{}", { status: 404 });
    };
    const lines = await diagnoseSessions(
      { ...base, memberId: "phone", name: "phone" } as LinkConfig,
      [{ id: "m1", name: "أ", at: "" }, { id: "m2", name: "ب", at: "" }],
      () => null,
      counting,
      0,
      0,
    );
    expect(calls).toBe(0);
    expect(lines.join("\n")).toContain("توقف الفحص");
  });

  it("🩺 a member the phone cannot reach is reported as a read problem, never as a wrong key", async () => {
    const offline: typeof fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    const lines = await diagnoseSessions({ ...base, memberId: "phone", name: "phone" } as LinkConfig, [{ id: "m1", name: "أ", at: "" }], () => null, offline, 0);
    expect(lines.find((l) => l.startsWith("أ:"))).toBeTruthy();
    expect(lines.join("\n")).not.toContain("مفتاح مختلف");
  });
});


describe("📥 «خذ جلسات الفريق» searches every phone (fix after his Dec 9 2026 report)", () => {
  it("lists every offer of a device, newest first", () => {
    expect(
      sessionCandidates([
        { member: "m1", index: { d1: 5, d2: 9 } },
        { member: "m2", index: { d1: 7 } },
      ]),
    ).toEqual({
      d1: [
        { member: "m2", at: 7 },
        { member: "m1", at: 5 },
      ],
      d2: [{ member: "m1", at: 9 }],
    });
  });

  it("a device signed out here tries every offer when asked with «📥»; the automatic round keeps the rule of newer only", () => {
    const cands = { d1: [{ member: "m1", at: 20 }, { member: "m2", at: 10 }] };
    const out = { d1: OUT };
    expect(candidatesToTake(cands, { d1: 20 }, out, {}, true).d1?.map((c) => c.member)).toEqual(["m1", "m2"]);
    expect(candidatesToTake(cands, { d1: 20 }, out, {}, false)).toEqual({});
  });

  it("a session signed in here is replaced only by an offer newer than what was sent here", () => {
    const cands = { d1: [{ member: "m1", at: 20 }, { member: "m2", at: 10 }] };
    const mine = { d1: IN("mine") };
    expect(candidatesToTake(cands, {}, mine, { d1: { h: "x", at: 15 } }, true).d1?.map((c) => c.member)).toEqual(["m1"]);
    expect(candidatesToTake(cands, {}, mine, { d1: { h: "x", at: 30 } }, true)).toEqual({});
  });

  it("an offer that can't be read falls back to the next phone's working session", async () => {
    const fb = fakeFirebase();
    // «المسؤول 2»'s newest copy cannot be read from this phone; the team's other phone (m2) holds a working one
    const noM1 = (async (url: string, init?: RequestInit) =>
      url.includes("/sessions/m1__") ? new Response("{}", { status: 404 }) : fb(url, init)) as FetchFn;
    const m1 = member("m1", { d1: IN("old") });
    const m2 = member("m2", { d1: IN("2") });
    expect(await runSessionRound(m1.deps(fb, 2000))).toMatchObject({ ok: true, sent: 1 });
    expect(await runSessionRound(m2.deps(fb, 1000))).toMatchObject({ ok: true, sent: 1 });
    const phone = member("phone", { d1: OUT });
    const deps = { ...phone.deps(noM1, 3000), store: firebaseSessions({ ...base, memberId: "phone", name: "phone" } as LinkConfig, [...team, { id: "m2", name: "m2", at: "" }], noM1) };
    expect(await runSessionRound(deps, true)).toMatchObject({ ok: true, taken: 1, missing: [{ id: "d2", reason: "none" }] });
    expect(phone.jar.d1).toEqual(IN("2"));
  });

  it("🎞️ the pacer lets the screen draw only when its slice is used up, and always between phases", async () => {
    let t = 0;
    let pauses = 0;
    const pacer = sessionPacer({ pace: { clock: () => t, pause: async () => void (pauses += 1) } });
    await pacer.tick();
    t += SESSION_SLICE_MS - 1;
    await pacer.tick();
    expect(pauses).toBe(0);
    t += 2;
    await pacer.tick();
    expect(pauses).toBe(1);
    await pacer.tick(); // the slice restarted
    expect(pauses).toBe(1);
    await pacer.now();
    expect(pauses).toBe(2);
    // no pace = no pauses at all
    const none = sessionPacer({});
    await none.tick();
    await none.now();
  });

  it("🎞️ a paced fast round gives the same result as an unpaced one, with pauses in between", async () => {
    const fb = fakeFirebase();
    const phone = member("phone", { d1: IN("1"), d2: IN("2") });
    await runSessionRound(phone.deps(fb, 1_000));
    phone.jar.d1 = IN("9");
    let pauses = 0;
    let t = 0;
    const deps = { ...phone.deps(fb, 2_000), pace: { clock: () => (t += 20), pause: async () => void (pauses += 1) } };
    const r = await runFastSessionRound(deps, ["d1"]);
    expect(r).toMatchObject({ ok: true, sent: 1 });
    expect(pauses).toBeGreaterThan(3);
    const m1 = member("m1", {});
    const took = await runFastSessionRound({ ...m1.deps(fb, 3_000), pace: deps.pace }, []);
    expect(took.taken).toBe(2);
    expect(m1.jar.d1).toEqual(IN("9"));
  });
});
