import { describe, expect, it } from "vitest";
import type { FetchFn } from "./firestoreRest";
import type { LinkConfig, TeamMember } from "./deviceLink";
import { cookieNameSample, mergeSessionsStatus, parseSessionsStatus, SESSIONS_STATUS_KEY, statusLines } from "./sessionsStatus";
import { firebaseSessions, noteSessionsSkipped, runSessionRound } from "./teamSessions";

// Fake data only - no real cookie.
const IN = { "https://starlink.com": "_ga=x; Starlink.Com.Access.V1=chunks-1; Starlink.Com.Access.V1C1=abc" };
const RENAMED = { "https://starlink.com": `_ga=x; NewTicketName=${"a".repeat(300)}` };
const base = { apiKey: "AIzaSyD-fake-key-0123456789abcdefghijklmn", projectId: "my-project-123", spaceId: "a".repeat(24), key: "b".repeat(64), enabled: true };
const team: TeamMember[] = [
  { id: "phone", name: "هاتفي", at: "" },
  { id: "m1", name: "المسؤول 2", at: "" },
];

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

function phone(memberId: string, jar: Record<string, Record<string, string>>, opts: { failChunks?: number; keep?: number } = {}) {
  const settings = new Map<string, string>();
  return {
    settings,
    deps: (fetchFn: FetchFn, now: number) => ({
      store: firebaseSessions({ ...base, memberId, name: memberId } as LinkConfig, team, fetchFn),
      accountIds: ["d1", "d2"],
      exportSessions: async (ids: string[], onError?: (m: string) => void) => {
        for (let i = 0; i < (opts.failChunks ?? 0); i++) onError?.("رفض");
        return Object.fromEntries(ids.filter((id) => jar[id]).map((id) => [id, jar[id]!]));
      },
      importSessions: async (s: Record<string, Record<string, string>>) => {
        const ids = Object.keys(s).slice(0, opts.keep ?? 99);
        for (const id of ids) jar[id] = s[id]!;
        return { ok: true, importedCount: ids.length };
      },
      getSetting: (k: string) => settings.get(k) ?? null,
      setSetting: (k: string, v: string | null) => (v === null ? settings.delete(k) : settings.set(k, v)),
      now,
    }),
  };
}

describe("🔐 «آخر إرسال / آخر استقبال» (his Dec 15 2026)", () => {
  it("names cookies by name and length only - never a value", () => {
    const text = cookieNameSample({ "https://starlink.com": "a=secret-value; NewTicket=" + "z".repeat(40) });
    expect(text).toBe("a(12) NewTicket(40)");
    expect(text).not.toContain("secret");
  });

  it("keeps the parts apart and survives a broken text", () => {
    expect(parseSessionsStatus("not json")).toEqual({});
    const one = mergeSessionsStatus(null, { send: { at: 1, count: 2 } });
    const two = mergeSessionsStatus(one, { take: { at: 5, offered: 1, fetched: 1, imported: 1, notKept: 0, failures: [] } });
    expect(parseSessionsStatus(two)).toMatchObject({ send: { count: 2 }, take: { imported: 1 } });
  });

  it("a round writes what it sent and what it took (counts and times)", async () => {
    const firebase = fakeFirebase();
    const a = phone("phone", { d1: IN });
    const b = phone("m1", {});
    await runSessionRound(a.deps(firebase, 1000));
    await runSessionRound(b.deps(firebase, 2000));
    const sa = parseSessionsStatus(a.settings.get(SESSIONS_STATUS_KEY) ?? null);
    expect(sa.send).toMatchObject({ count: 1 });
    expect(sa.round).toMatchObject({ kind: "full", stage: "done", asked: 2, withCookies: 1, withTicket: 1, noTicket: 0 });
    const sb = parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null);
    expect(sb.take).toMatchObject({ offered: 1, fetched: 1, imported: 1, notKept: 0, failures: [] });
  });

  it("cookies that are not a recognised ticket are counted, named and said never to be sent (the manual copy has no such test)", async () => {
    const firebase = fakeFirebase();
    const a = phone("phone", { d1: RENAMED });
    await runSessionRound(a.deps(firebase, 1000));
    const s = parseSessionsStatus(a.settings.get(SESSIONS_STATUS_KEY) ?? null);
    expect(s.send).toBeUndefined();
    expect(s.round).toMatchObject({ stage: "done", withCookies: 1, withTicket: 0, noTicket: 1 });
    expect(s.round?.noTicketSample).toContain("NewTicketName(300)");
    expect(s.round?.message).toContain("لم تُعرف تذكرة دخوله");
    const lines = statusLines(s, 2000).join("\n");
    expect(lines).toContain("لم يُرسل هذا الهاتف أي جلسة بعد");
    expect(lines).toContain("1 كوكيز بلا تذكرة (لا يُرسل)");
    expect(lines).toContain("NewTicketName(300)");
  });

  it("a refused export chunk and an import that kept fewer are shown, not hidden", async () => {
    const firebase = fakeFirebase();
    const a = phone("phone", { d1: IN, d2: IN }, { failChunks: 2 });
    await runSessionRound(a.deps(firebase, 1000));
    expect(parseSessionsStatus(a.settings.get(SESSIONS_STATUS_KEY) ?? null).round?.chunksFailed).toBe(2);
    const b = phone("m1", {}, { keep: 1 });
    await runSessionRound(b.deps(firebase, 2000));
    const t = parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null).take;
    expect(t).toMatchObject({ fetched: 2, imported: 1, notKept: 1 });
    expect(statusLines(parseSessionsStatus(b.settings.get(SESSIONS_STATUS_KEY) ?? null), 3000).join("\n")).toContain("رُفض 1 (1: الهاتف لم يثبّتها في متصفح الجهاز)");
  });

  it("a skipped round and a member whose index is missing leave a reason", async () => {
    const a = phone("phone", { d1: IN });
    noteSessionsSkipped(a.deps(fakeFirebase(), 1), "full", "مفتاح «تشغيل الجلسات والدردشة» مطفأ على هذا الهاتف", 5000);
    expect(statusLines(parseSessionsStatus(a.settings.get(SESSIONS_STATUS_KEY) ?? null), 6000).join("\n")).toContain("تخطّتها - مفتاح «تشغيل الجلسات والدردشة» مطفأ");
    await runSessionRound(a.deps(fakeFirebase(), 7000));
    expect(parseSessionsStatus(a.settings.get(SESSIONS_STATUS_KEY) ?? null).round?.message).toContain("لم يعرض أي جلسة على الخادم");
  });
});
