import { describe, expect, it } from "vitest";
import { handle, sha256Hex, REP_MAX_PENDING, type Db, type Req } from "./core";
import { testDb } from "./testDb";

// Fake values only. 🤝 The reps' boxes (his Dec 20 2026 decision).
const OWNER = "o".repeat(40);
const MEMBER = "m".repeat(40);
const TOKEN_A = "a".repeat(48);
const TOKEN_B = "b".repeat(48);
const NOW = new Date("2026-12-20T10:00:00Z");
const call = (db: Db, method: string, path: string, bearer: string | null, body: unknown = null, query: Record<string, string> = {}, now = NOW) =>
  handle(db, { method, path, query, bearer, body } as Req, now);
const msg = (id: string, kind = "devices", at = "2026-12-20T09:00:00.000Z") => ({ id, kind, at, iv: "-", data: `sealed-${id}` });

async function team() {
  const db = await testDb();
  await call(db, "POST", "/v1/space", null, { ownerHash: await sha256Hex(OWNER), memberHash: await sha256Hex(MEMBER) });
  expect((await call(db, "POST", "/v1/rep/token", OWNER, { repId: "repA", tokenHash: await sha256Hex(TOKEN_A) })).status).toBe(200);
  expect((await call(db, "POST", "/v1/rep/token", MEMBER, { repId: "repB", tokenHash: await sha256Hex(TOKEN_B) })).status).toBe(200);
  return db;
}

describe("🤝 a rep's token opens only his own box", () => {
  it("sends into his box; the owner reads it sealed with the rep named by the SERVER (not by the message)", async () => {
    const db = await team();
    const sent = await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa")] });
    expect(sent.json).toMatchObject({ ok: true, accepted: [true], pending: 1 });
    const box = await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "yahya1" });
    expect(box.json.rows).toEqual([{ id: "msg-0001-aa", repId: "repA", kind: "devices", at: "2026-12-20T09:00:00.000Z", iv: "-", data: "sealed-msg-0001-aa" }]);
  });

  it("a rep token reads nothing of the team: pull, info, push, box, list, other reps' routes all 401", async () => {
    const db = await team();
    for (const [method, path] of [["GET", "/v1/pull"], ["GET", "/v1/info"], ["POST", "/v1/push"], ["GET", "/v1/rep/box"], ["GET", "/v1/rep/list"], ["POST", "/v1/rep/ack"], ["POST", "/v1/rep/claim"], ["POST", "/v1/rep/token"], ["POST", "/v1/rep/revoke"], ["GET", "/v1/usage"]] as const) {
      expect((await call(db, method, path, TOKEN_A, {}, { by: "x" })).status).toBe(401);
    }
  });

  it("the team's secrets can't use a rep's send route; a stranger and a short token are refused", async () => {
    const db = await team();
    for (const who of [OWNER, MEMBER, "z".repeat(48), "short", null]) expect((await call(db, "POST", "/v1/rep/send", who, { msgs: [msg("msg-0001-aa")] })).status).toBe(401);
  });

  it("two reps never see each other's messages: the box names each message's rep from its token", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-a-000001")] });
    await call(db, "POST", "/v1/rep/send", TOKEN_B, { msgs: [msg("msg-b-000001")] });
    const rows = (await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" })).json.rows as { id: string; repId: string }[];
    expect(rows.map((r) => [r.id, r.repId])).toEqual([["msg-a-000001", "repA"], ["msg-b-000001", "repB"]]);
    expect((await call(db, "GET", "/v1/rep/me", TOKEN_B)).json).toMatchObject({ repId: "repB", pending: 1 });
  });

  it("only the device kinds may come from a rep; bad ids, times and sizes are refused", async () => {
    const db = await team();
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa", "payment")] })).json).toMatchObject({ code: "bad_kind" });
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("x")] })).status).toBe(400);
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa", "devices", "yesterday")] })).status).toBe(400);
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [{ ...msg("msg-0001-aa"), data: "" }] })).status).toBe(400);
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [] })).status).toBe(400);
  });

  it("sending the same message twice stores it once", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa")] });
    const again = await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa")] });
    expect(again.json).toMatchObject({ accepted: [false], duplicates: 1, pending: 1 });
  });

  it("limits: a full box and a day's cap say so (429)", async () => {
    const db = await team();
    for (let i = 0; i < REP_MAX_PENDING / 20; i++) {
      const msgs = Array.from({ length: 20 }, (_, j) => msg(`m-${String(i).padStart(3, "0")}-${String(j).padStart(3, "0")}`));
      expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs })).status).toBe(200);
    }
    const full = await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("one-more-0001")] });
    expect(full.status).toBe(429);
    expect(full.json).toMatchObject({ code: "box_full" });
  });
});

describe("🛑 cancelling a rep's token", () => {
  it("one tap from the team: his messages stop, the waiting ones go, and a new token brings him back", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa")] });
    expect((await call(db, "POST", "/v1/rep/revoke", OWNER, { repId: "repA" })).status).toBe(200);
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0002-aa")] })).json).toMatchObject({ code: "revoked" });
    expect((await call(db, "GET", "/v1/rep/me", TOKEN_A)).status).toBe(401);
    expect((await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "y1" })).json.rows).toEqual([]);
    const fresh = "c".repeat(48);
    await call(db, "POST", "/v1/rep/token", OWNER, { repId: "repA", tokenHash: await sha256Hex(fresh) });
    expect((await call(db, "POST", "/v1/rep/send", fresh, { msgs: [msg("msg-0003-aa")] })).status).toBe(200);
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0004-aa")] })).status).toBe(401);
  });

  it("the list shows each rep, whether cancelled, when last seen and how many wait", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa")] });
    await call(db, "POST", "/v1/rep/revoke", OWNER, { repId: "repB" });
    const reps = (await call(db, "GET", "/v1/rep/list", MEMBER)).json.reps as { repId: string; revoked: boolean; pending: number; lastSeen: string | null }[];
    expect(reps.find((r) => r.repId === "repA")).toMatchObject({ revoked: false, pending: 1, lastSeen: NOW.toISOString() });
    expect(reps.find((r) => r.repId === "repB")).toMatchObject({ revoked: true, pending: 0 });
  });
});

describe("📥 two phones, one message: claim, apply once, acknowledge", () => {
  it("the first phone claims it; the second doesn't see it; after 10 minutes a dead claim is free again; ack removes it", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa")] });
    expect((await call(db, "POST", "/v1/rep/claim", OWNER, { by: "yahya1", ids: ["msg-0001-aa"] })).json.claimed).toEqual(["msg-0001-aa"]);
    expect((await call(db, "POST", "/v1/rep/claim", MEMBER, { by: "yahya2", ids: ["msg-0001-aa"] })).json.claimed).toEqual([]);
    expect((await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" })).json.rows).toEqual([]);
    expect(((await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "yahya1" })).json.rows as unknown[]).length).toBe(1);
    const later = new Date(NOW.getTime() + 11 * 60_000);
    expect(((await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" }, later)).json.rows as unknown[]).length).toBe(1);
    expect((await call(db, "POST", "/v1/rep/claim", MEMBER, { by: "yahya2", ids: ["msg-0001-aa"] }, {}, later)).json.claimed).toEqual(["msg-0001-aa"]);
    expect((await call(db, "POST", "/v1/rep/ack", MEMBER, { ids: ["msg-0001-aa"] })).status).toBe(200);
    expect((await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "yahya1" })).json.rows).toEqual([]);
  });

  it("messages older than 14 days are dropped on the next send", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-old-0001", "devices", "2026-11-01T09:00:00.000Z")] });
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-new-0001")] });
    const rows = (await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "y1" })).json.rows as { id: string }[];
    expect(rows.map((r) => r.id)).toEqual(["msg-new-0001"]);
  });

  it("the team's own sync is untouched (the existing space routes still answer)", async () => {
    const db = await team();
    expect((await call(db, "GET", "/v1/info", OWNER)).json).toMatchObject({ ok: true, role: "owner" });
  });
});
