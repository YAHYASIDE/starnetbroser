// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isLinkedKey, loadTeam, refreshTeam, runLinkRound, saveLinkConfig, type LinkConfig, type LinkStorage } from "./deviceLink";
import type { FetchFn } from "./firestoreRest";
import { dataRoute, setTeamFirebase, teamFirebaseOn, teamLinkOn } from "./teamFirebase";
import { firebaseSessions, runSessionRound } from "./teamSessions";
import { chatTargets } from "./chatTransport";

/** 👥 His Dec 13 2026 switch «جلسات ودردشة الفريق (Firebase)»: the sessions and the team chat on Firebase while the data is on Cloudflare. */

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

const firebase: LinkConfig = { apiKey: "AIzaFAKE_key_for_tests_0000000000000", projectId: "demo-project", spaceId: "s".repeat(24), key: "b".repeat(64), memberId: "me", name: "Demo A", enabled: false };
const CF = { url: "https://demo.workers.dev", secret: "a".repeat(64), memberSecret: "b".repeat(64), role: "owner", key: "c".repeat(64), memberId: "m1", name: "Demo A", epoch: 1, ready: true, enabled: true };

/** A fake Firestore that remembers every document path it was asked for. */
function recordingFirestore() {
  const docs = new Map<string, unknown>();
  const touched: string[] = [];
  let all = 0;
  const fn: FetchFn = async (url, init) => {
    all++;
    const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (url.includes("accounts:signUp")) return respond(200, { idToken: "t", refreshToken: "r", expiresIn: "3600" });
    if (url.includes(":batchGet")) {
      const paths = ((JSON.parse(String(init?.body)) as { documents: string[] }).documents ?? []).map((d) => d.split("/documents/")[1] ?? "");
      touched.push(...paths);
      return respond(200, paths.map((p) => (docs.has(p) ? { found: { name: `x/documents/${p}`, ...(docs.get(p) as object) } } : { missing: p })));
    }
    if (url.includes(":runQuery")) {
      touched.push(decodeURIComponent(url.split("/documents/")[1] ?? "").replace(":runQuery", ""));
      return respond(200, [{}]);
    }
    const path = decodeURIComponent(url.split("/documents/")[1] ?? "").split("?")[0]!;
    touched.push(path);
    if (init?.method === "PATCH") {
      docs.set(path, JSON.parse(String(init.body)));
      return respond(200, {});
    }
    return docs.has(path) ? respond(200, docs.get(path)) : respond(404, { error: { status: "NOT_FOUND" } });
  };
  return { fn, touched, calls: () => all };
}

describe("👥 the sessions / team chat switch", () => {
  it("is off by default and phone-only (never travels in the link)", () => {
    const s = memory();
    saveLinkConfig(s, firebase);
    expect(teamFirebaseOn(s)).toBe(false);
    expect(teamLinkOn(s)).toBe(false);
    setTeamFirebase(s, true);
    expect(teamLinkOn(s)).toBe(true);
    expect(isLinkedKey("starnet.teamFirebase")).toBe(false);
    setTeamFirebase(s, false);
    expect(teamLinkOn(s)).toBe(false);
  });

  it("needs this phone's Firebase setup: a phone that joined Cloudflare clean has none", () => {
    const s = memory({ "starnet.cfSync": JSON.stringify(CF) });
    setTeamFirebase(s, true);
    expect(teamLinkOn(s)).toBe(false);
  });

  it("the data stays on Cloudflare with the switch on; Firebase's own data round is never chosen by it", () => {
    const s = memory({ "starnet.cfSync": JSON.stringify(CF) });
    saveLinkConfig(s, firebase);
    setTeamFirebase(s, true);
    expect(teamLinkOn(s)).toBe(true);
    expect(dataRoute(s)).toBe("cloudflare");
    // Cloudflare off (not ready): the switch still doesn't turn the Firebase DATA round on
    const off = memory({ "starnet.cfSync": JSON.stringify({ ...CF, enabled: false }) });
    saveLinkConfig(off, firebase);
    setTeamFirebase(off, true);
    expect(dataRoute(off)).toBe("none");
    // only the full link switches the Firebase data round on
    saveLinkConfig(off, { ...firebase, enabled: true });
    expect(dataRoute(off)).toBe("firebase");
  });

  it("with the switch on, the Firebase DATA round refuses and sends nothing at all", async () => {
    const s = memory({ "starnet.cfSync": JSON.stringify({ ...CF, enabled: false }), starnet_cash_entries_v1: JSON.stringify([{ id: "r1", amount: 5 }]) });
    saveLinkConfig(s, firebase);
    setTeamFirebase(s, true);
    const fb = recordingFirestore();
    const result = await runLinkRound(s, fb.fn, new Date());
    expect(result.ok).toBe(false);
    expect(fb.calls()).toBe(0);
  });

  it("the team list and the sessions touch only team / sessions / sessionIndex - no record, head or batch of the data", async () => {
    const s = memory({ "starnet.cfSync": JSON.stringify(CF), starnet_cash_entries_v1: JSON.stringify([{ id: "r1", amount: 5 }]) });
    saveLinkConfig(s, firebase);
    setTeamFirebase(s, true);
    const fb = recordingFirestore();
    const listed = await refreshTeam(s, fb.fn, new Date());
    expect(listed.ok).toBe(true);
    expect(loadTeam(s).map((m) => m.id)).toEqual(["me"]);
    // a second member the team list knows, a signed-in device here
    const team = [{ id: "me", name: "Demo A", at: "" }, { id: "m2", name: "Demo B", at: "" }];
    const jar: Record<string, Record<string, string>> = { d1: { "https://starlink.com": "_ga=x; Starlink.Com.Access.V1=chunks-2; Starlink.Com.Access.V1C1=demo-ticket" } };
    const settings = new Map<string, string>();
    const round = await runSessionRound(
      {
        store: firebaseSessions(firebase, team, fb.fn),
        accountIds: ["d1"],
        exportSessions: async (ids) => Object.fromEntries(ids.filter((id) => jar[id]).map((id) => [id, jar[id]!])),
        importSessions: async () => ({ ok: true, importedCount: 0 }),
        getSetting: (k) => settings.get(k) ?? null,
        setSetting: (k, v) => void (v === null ? settings.delete(k) : settings.set(k, v)),
        now: Date.now(),
      },
      true,
    );
    expect(round.ok).toBe(true);
    expect(round.sent).toBe(1);
    expect(fb.touched.length).toBeGreaterThan(0);
    const allowed = new RegExp(`^starnet/${firebase.spaceId}/(team/members|sessions/me__d1|sessions/m2__d1|sessionIndex(/m2|/me)?)$`);
    for (const path of fb.touched) expect(path, path).toMatch(allowed);
    expect(fb.touched.some((p) => /\/(link|batches|records|state|head)/.test(p))).toBe(false);
  });

  it("the team's chat conversation is held only with the full link or the switch", () => {
    const s = memory();
    saveLinkConfig(s, firebase);
    window.localStorage.setItem("starnet.deviceLink", JSON.stringify(firebase));
    const hasTeam = () => chatTargets().some((t) => t.conv === "team");
    // (the browser storage is what chatTargets reads)
    expect(hasTeam()).toBe(false);
    window.localStorage.setItem("starnet.teamFirebase", "1");
    expect(hasTeam()).toBe(true);
    window.localStorage.removeItem("starnet.teamFirebase");
    expect(hasTeam()).toBe(false);
    window.localStorage.clear();
  });
});
