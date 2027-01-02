// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@starnet/local-browser-plugin", () => ({ LocalBrowser: {} }));
const browser = vi.hoisted(() => ({ imported: [] as Record<string, Record<string, string>>[], signedIn: new Set<string>() }));
vi.mock("./localBrowser", async (orig) => ({
  ...(await orig<typeof import("./localBrowser")>()),
  exportAccountSessions: async (ids: string[]) => Object.fromEntries(ids.filter((id) => browser.signedIn.has(id)).map((id) => [id, { "Starlink.Com.Access.V1": "demo-ticket" }])),
  importAccountSessions: async (sessions: Record<string, Record<string, string>>) => {
    browser.imported.push(sessions);
    return { ok: true, importedCount: Object.keys(sessions).length };
  },
}));

import { buildMessages, openedRecently, sharedSessionPlan, type SendPick } from "./repSync";
import { runOwnerPull } from "./repSyncRun";
import { loadDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { loadClientStore } from "./clientStore";

// Fake data only. 🔑 His Dec 22 2026 report «المندوب الحافظ أي جهاز أرسله ثبته… لا تأتيني جلسته» - his choice «كل هواتف الفريق».
const CODE = "DEMO-CODE-1234";
const NOW = new Date("2026-12-22T12:00:00Z");
const dev = (id: string) => ({ id, name: `Demo ${id}`, expectedEmail: `${id}@example.test`, kitNumber: `KIT-${id}` });
const pick = (id: string, client = false): SendPick => ({
  id,
  device: dev(id),
  rec: `rec-${id}`,
  sess: `sess-${id}`,
  sessions: { [id]: { "Starlink.Com.Access.V1": "demo-ticket" } },
  ...(client ? { client: { id: `c-${id}`, name: "زبون تجريبي" } } : {}),
});

describe("🔑 the rep's phone reads the session of a device he just opened", () => {
  it("opened in the last 30 minutes, newest first, at most 10; never a device he no longer has", () => {
    const at = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
    expect(openedRecently(["a", "b", "c"], { a: at(5), b: at(1), c: at(45), gone: at(2) }, NOW)).toEqual(["b", "a"]);
    const many = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`d${i}`, at(i)]));
    expect(openedRecently(Object.keys(many), many, NOW)).toHaveLength(10);
    expect(openedRecently(["a"], {}, NOW)).toEqual([]);
  });
});

describe("🔑 a session another phone of the team took first goes in here too - the session ONLY", () => {
  let calls: { url: string; body: unknown }[] = [];
  let rows: { id: string; repId: string; kind: string; at: string; data: string; taken?: number }[] = [];

  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("starnet.cfSync", JSON.stringify({ url: "https://demo-sync.invalid", secret: "demo-secret-1", key: "a".repeat(64), memberId: "demo-member-2", enabled: true, role: "member", ready: true }));
    window.localStorage.setItem("starnet_representatives_v1", JSON.stringify({ r1: { id: "r1", name: "مندوب تجريبي", commissionPercent: 10 } }));
    window.localStorage.setItem("starnet.repDeviceCodes", JSON.stringify({ r1: CODE }));
    browser.imported = [];
    browser.signedIn = new Set();
    calls = [];
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, body });
      const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
      if (url.includes("/v1/rep/box")) return json({ ok: true, rows });
      if (url.includes("/v1/rep/claim")) return json({ ok: true, claimed: (body as { ids: string[] }).ids });
      if (url.includes("/v1/rep/ack")) rows = rows.filter((r) => !(body as { ids: string[] }).ids.includes(r.id));
      return json({ ok: true });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const acked = () => calls.filter((c) => c.url.includes("/v1/rep/ack")).map((c) => c.body as { ids: string[]; by?: string });

  it("the plan: a device not here yet waits for the team sync; the others keep their decisions", () => {
    const plan = { install: [{ id: "a", name: "A" }], lend: [{ fileId: "b", ownerId: "b", name: "B" }], keep: [], noSession: [], trashed: [] };
    expect(sharedSessionPlan(plan)).toEqual({ wait: true, plan: { ...plan, install: [] } });
    expect(sharedSessionPlan({ ...plan, install: [] }).wait).toBe(false);
  });

  it("a device this phone does not have yet: nothing installed, no customer - tried again next round (not acknowledged)", async () => {
    const [msg] = await buildMessages("r1", [pick("dNew", true)], ["dNew"], CODE, NOW);
    rows = [{ id: msg!.id, repId: "r1", kind: "sessions", at: NOW.toISOString(), data: msg!.data, taken: 1 }];
    const got = await runOwnerPull(NOW);
    expect(got.handled).toBe(0);
    expect(acked()).toEqual([]);
    expect(loadDemoAccounts(demoAccounts).some((a) => a.id === "dNew")).toBe(false);
    expect(Object.keys(loadClientStore())).not.toContain("c-dNew");
    expect(browser.imported).toEqual([]);
  });

  it("the device came by the team sync: its session goes in, acknowledged in this phone's name", async () => {
    window.localStorage.setItem("starnet_demo_accounts_v1", JSON.stringify([{ ...dev("dNew"), name: "اسم أحدث", representativeId: "r1" }]));
    const [msg] = await buildMessages("r1", [pick("dNew")], ["dNew"], CODE, NOW);
    rows = [{ id: msg!.id, repId: "r1", kind: "sessions", at: NOW.toISOString(), data: msg!.data, taken: 1 }];
    const got = await runOwnerPull(NOW);
    expect(got.handled).toBe(1);
    expect(browser.imported).toEqual([{ dNew: { "Starlink.Com.Access.V1": "demo-ticket" } }]);
    expect(acked()).toEqual([{ ids: [msg!.id], by: "demo-member-2" }]);
    // the older record in the message never replaces the newer one here
    expect(loadDemoAccounts(demoAccounts).find((a) => a.id === "dNew")?.name).toBe("اسم أحدث");
  });

  it("a device already signed in on this phone keeps its own session (acknowledged, nothing put in)", async () => {
    window.localStorage.setItem("starnet_demo_accounts_v1", JSON.stringify([{ ...dev("dNew"), representativeId: "r1" }]));
    browser.signedIn.add("dNew");
    const [msg] = await buildMessages("r1", [pick("dNew")], ["dNew"], CODE, NOW);
    rows = [{ id: msg!.id, repId: "r1", kind: "sessions", at: NOW.toISOString(), data: msg!.data, taken: 1 }];
    expect((await runOwnerPull(NOW)).handled).toBe(1);
    expect(browser.imported).toEqual([]);
  });

  it("the first phone to take it does it all as before (installs the device with its session)", async () => {
    const [msg] = await buildMessages("r1", [pick("dNew", true)], ["dNew"], CODE, NOW);
    rows = [{ id: msg!.id, repId: "r1", kind: "sessions", at: NOW.toISOString(), data: msg!.data }];
    expect((await runOwnerPull(NOW)).handled).toBe(1);
    expect(loadDemoAccounts(demoAccounts).find((a) => a.id === "dNew")?.representativeId).toBe("r1");
    expect(browser.imported).toEqual([{ dNew: { "Starlink.Com.Access.V1": "demo-ticket" } }]);
    expect(acked()).toEqual([{ ids: [msg!.id], by: "demo-member-2" }]);
  });
});
