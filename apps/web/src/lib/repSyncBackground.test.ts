// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@starnet/local-browser-plugin", () => ({ LocalBrowser: {} }));

import { buildMessages, splitPicks, type SendPick } from "./repSync";
import { runOwnerPull } from "./repSyncRun";
import { loadDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { repsOverview } from "./repSyncCheck";
import { repBackgroundAutoDue } from "./linkBackground";

// Fake data only.
const CODE = "DEMO-CODE-1234";
const NOW = new Date("2026-12-21T12:00:00Z");
const dev = (id: string) => ({ id, name: `Demo ${id}`, expectedEmail: `${id}@example.test`, kitNumber: `KIT-${id}` });
const pick = (id: string, withSession: boolean): SendPick => ({
  id,
  device: dev(id),
  rec: `rec-${id}`,
  ...(withSession ? { sess: `sess-${id}` } : {}),
  sessions: withSession ? { [id]: { "demo-cookie": "demo-value" } } : {},
});

describe("🔔 the rep's phone: a record goes alone, its session in its own message", () => {
  it("a changed record with a session = two messages (record first); an unchanged record = only the session", () => {
    const out = splitPicks([pick("d1", true), pick("d2", false)], {});
    expect(out.map((p) => [p.id, Object.keys(p.sessions).length])).toEqual([["d1", 0], ["d1", 1], ["d2", 0]]);
    expect(out[0]!.sess).toBeUndefined();
    const again = splitPicks([pick("d1", true)], { d1: { rec: "rec-d1" } });
    expect(again.map((p) => Object.keys(p.sessions).length)).toEqual([1]);
  });

  it("a message with a session is of kind «sessions», a record alone «devices»", async () => {
    const msgs = await buildMessages("r1", [pick("d1", false), pick("d1", true)], ["d1"], CODE, NOW);
    expect(msgs.map((m) => m.kind)).toEqual(["devices", "sessions"]);
  });
});

describe("🔔 the operator's background page takes the records and leaves the sessions for the app", () => {
  let calls: { method: string; url: string; body: unknown }[] = [];
  let rows: { id: string; repId: string; kind: string; at: string; data: string }[] = [];

  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("starnet.cfSync", JSON.stringify({ url: "https://demo-sync.invalid", secret: "demo-secret-1", key: "a".repeat(64), memberId: "demo-member", enabled: true, role: "owner", ready: true }));
    window.localStorage.setItem("starnet_representatives_v1", JSON.stringify({ r1: { id: "r1", name: "مندوب تجريبي", commissionPercent: 10 } }));
    window.localStorage.setItem("starnet.repDeviceCodes", JSON.stringify({ r1: CODE }));
    calls = [];
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ method: init?.method ?? "GET", url, body });
      const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
      if (url.includes("/v1/rep/box")) return json({ ok: true, rows });
      if (url.includes("/v1/rep/claim")) return json({ ok: true, claimed: (body as { ids: string[] }).ids });
      if (url.includes("/v1/rep/ack")) rows = rows.filter((r) => !(body as { ids: string[] }).ids.includes(r.id));
      return json({ ok: true });
    });
    window.history.pushState({}, "", "/linkbg");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("asks the box without the sessions, installs the new device from its record, and acknowledges only that", async () => {
    const [record, withSession] = await buildMessages("r1", [pick("dNew", false), pick("dNew", true)], ["dNew"], CODE, NOW);
    // an older rep app sent its session as «devices»; an older Worker ignores `skip` and returns the «sessions» one too
    const [oldStyle] = await buildMessages("r1", [pick("dOld", true)], ["dOld"], CODE, NOW);
    rows = [
      { id: withSession!.id, repId: "r1", kind: "sessions", at: NOW.toISOString(), data: withSession!.data },
      { id: oldStyle!.id, repId: "r1", kind: "devices", at: NOW.toISOString(), data: oldStyle!.data },
      { id: record!.id, repId: "r1", kind: "devices", at: NOW.toISOString(), data: record!.data },
    ];
    const got = await runOwnerPull(NOW, { background: true });
    const box = calls.find((c) => c.url.includes("/v1/rep/box"))!;
    expect(box.url).toContain("skip=sessions");
    expect(got.handled).toBe(1);
    const ack = calls.find((c) => c.url.includes("/v1/rep/ack"));
    expect((ack!.body as { ids: string[] }).ids).toEqual([record!.id]);
    const installed = loadDemoAccounts(demoAccounts).find((a) => a.id === "dNew");
    expect(installed?.representativeId).toBe("r1");
    // the old-style message was opened once and left for the app: the next background round does not open it again
    calls = [];
    await runOwnerPull(NOW, { background: true });
    expect(calls.some((c) => c.url.includes("/v1/rep/ack"))).toBe(false);
  });
});

describe("🤝 every rep's sync in one place", () => {
  it("the worst first; reps with no link counted", () => {
    const lines = repsOverview(
      [
        { repId: "r1", revoked: false, lastSeen: "2026-12-21T11:55:00Z", pending: 0 },
        { repId: "r2", revoked: false, lastSeen: null, pending: 2 },
      ],
      { r1: "مندوب أ", r2: "مندوب ب", r3: "مندوب ج" },
      NOW,
    );
    expect(lines[0]).toMatchObject({ level: "bad" });
    expect(lines[0]!.text).toContain("مندوب ب: هاتفه لم يتصل أبدًا");
    expect(lines[0]!.text).toContain("رسالتان تنتظر");
    expect(lines[1]).toMatchObject({ level: "ok", text: "مندوب أ: آخر اتصال منذ 5 دقيقة" });
    expect(lines[2]!.text).toContain("بلا ربط مزامنة: مندوب واحد");
  });
});

describe("📲 the rep's phone turns the background service on once", () => {
  it("only when linked, and never again after", () => {
    expect(repBackgroundAutoDue(true, null)).toBe(true);
    expect(repBackgroundAutoDue(false, null)).toBe(false);
    expect(repBackgroundAutoDue(true, "1")).toBe(false);
  });
});
