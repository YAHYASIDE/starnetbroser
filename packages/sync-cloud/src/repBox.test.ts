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
    for (const [method, path] of [["GET", "/v1/pull"], ["GET", "/v1/info"], ["POST", "/v1/push"], ["GET", "/v1/rep/box"], ["GET", "/v1/rep/list"], ["POST", "/v1/rep/ack"], ["POST", "/v1/rep/claim"], ["POST", "/v1/rep/token"], ["POST", "/v1/rep/revoke"], ["GET", "/v1/usage"], ["POST", "/v1/rep/inbox"]] as const) {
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

  it("🔔 the background page skips the sessions (it can't put them in the browsers): the rest comes, the sessions wait for the app", async () => {
    const db = await team();
    const many = Array.from({ length: 22 }, (_, n) => msg(`msg-sess-${String(n).padStart(4, "0")}`, "sessions"));
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: many.slice(0, 20) });
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: many.slice(20) });
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-rec-0001", "devices"), msg("msg-renew-01", "renew")] });
    // 22 sessions first in the box: without the filter the page (20) would hold only them
    const bg = (await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "y1", skip: "sessions" })).json.rows as { id: string; kind: string }[];
    expect(bg.map((r) => r.id)).toEqual(["msg-rec-0001", "msg-renew-01"]);
    const app = (await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "y1" })).json.rows as { kind: string }[];
    expect(app.length).toBe(20);
    expect(app.every((r) => r.kind === "sessions")).toBe(true);
    // an unknown kind in `skip` is ignored (no SQL from the query)
    expect(((await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "y1", skip: "x' OR 1=1 --" })).json.rows as unknown[]).length).toBe(20);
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

describe("📥 the owner → rep inbox (phase 2): one sealed snapshot per rep, read only through his own token", () => {
  const snap = (text: string, at = "2026-12-20T10:00:00.000Z") => ({ repId: "repA", at, data: text });

  it("the team writes it (one per rep, replaced each time); the rep reads only HIS; unchanged answers without the data", async () => {
    const db = await team();
    expect((await call(db, "GET", "/v1/rep/inbox", TOKEN_A)).json).toMatchObject({ ok: true, empty: true });
    expect((await call(db, "POST", "/v1/rep/inbox", OWNER, snap("sealed-1"))).status).toBe(200);
    expect((await call(db, "POST", "/v1/rep/inbox", MEMBER, { repId: "repB", at: "2026-12-20T10:01:00.000Z", data: "sealed-b" })).status).toBe(200);
    expect((await call(db, "GET", "/v1/rep/inbox", TOKEN_A)).json).toMatchObject({ at: "2026-12-20T10:00:00.000Z", data: "sealed-1" });
    expect((await call(db, "GET", "/v1/rep/inbox", TOKEN_B)).json).toMatchObject({ data: "sealed-b" });
    expect((await call(db, "GET", "/v1/rep/inbox", TOKEN_A, null, { since: "2026-12-20T10:00:00.000Z" })).json).toEqual({ ok: true, unchanged: true, at: "2026-12-20T10:00:00.000Z" });
    await call(db, "POST", "/v1/rep/inbox", OWNER, snap("sealed-2", "2026-12-20T10:05:00.000Z"));
    expect((await call(db, "GET", "/v1/rep/inbox", TOKEN_A, null, { since: "2026-12-20T10:00:00.000Z" })).json).toMatchObject({ data: "sealed-2" });
  });

  it("a rep can't write any inbox (his own or another's); a stranger can't read; a bad body or a rep with no link is refused", async () => {
    const db = await team();
    expect((await call(db, "POST", "/v1/rep/inbox", TOKEN_A, snap("x"))).status).toBe(401);
    expect((await call(db, "GET", "/v1/rep/inbox", OWNER)).status).toBe(401);
    expect((await call(db, "GET", "/v1/rep/inbox", "z".repeat(48))).status).toBe(401);
    expect((await call(db, "POST", "/v1/rep/inbox", OWNER, { ...snap("x"), at: "now" })).status).toBe(400);
    expect((await call(db, "POST", "/v1/rep/inbox", OWNER, { ...snap(""), data: "" })).status).toBe(400);
    expect((await call(db, "POST", "/v1/rep/inbox", OWNER, { repId: "nobody", at: "2026-12-20T10:00:00.000Z", data: "x" })).status).toBe(404);
  });

  it("cancelling a rep's token deletes his inbox too and he reads nothing afterwards", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/inbox", OWNER, snap("sealed-1"));
    await call(db, "POST", "/v1/rep/revoke", OWNER, { repId: "repA" });
    expect((await call(db, "GET", "/v1/rep/inbox", TOKEN_A)).json).toMatchObject({ code: "revoked" });
    expect((await call(db, "POST", "/v1/rep/inbox", OWNER, snap("again"))).status).toBe(404);
  });

  it("a rep may send renewal requests (kind «renew») - and still nothing else", async () => {
    const db = await team();
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0001-aa", "renew")] })).json).toMatchObject({ accepted: [true] });
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-0002-aa", "shipment")] })).json).toMatchObject({ code: "bad_kind" });
  });
});

describe("🔑 a rep's sessions reach EVERY team phone (his Dec 22 2026 «كل هواتف الفريق»)", () => {
  it("a session one phone took stays for the other; each phone gets it once; a claim never hides it", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-sess-0001", "sessions"), msg("msg-rec-00001", "devices")] });
    // phone 1 claims both: the record is its alone, the session is still offered to phone 2
    expect((await call(db, "POST", "/v1/rep/claim", OWNER, { by: "yahya1", ids: ["msg-sess-0001", "msg-rec-00001"] })).json.claimed).toEqual(["msg-sess-0001", "msg-rec-00001"]);
    expect(((await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" })).json.rows as { id: string }[]).map((r) => r.id)).toEqual(["msg-sess-0001"]);
    expect((await call(db, "POST", "/v1/rep/claim", MEMBER, { by: "yahya2", ids: ["msg-sess-0001"] })).json.claimed).toEqual(["msg-sess-0001"]);
    // phone 1 applied both: the record goes, the session stays for phone 2 - marked as taken once (phone 2 puts in only the session)
    await call(db, "POST", "/v1/rep/ack", OWNER, { by: "yahya1", ids: ["msg-sess-0001", "msg-rec-00001"] });
    expect((await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "yahya1" })).json.rows).toEqual([]);
    const two = (await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" })).json.rows as { id: string; taken?: number }[];
    expect(two).toEqual([expect.objectContaining({ id: "msg-sess-0001", taken: 1 })]);
    // it no longer counts as waiting (the rep's box never fills up with sessions already taken)
    expect((await call(db, "GET", "/v1/rep/me", TOKEN_A)).json).toMatchObject({ pending: 0 });
    expect(((await call(db, "GET", "/v1/rep/list", OWNER)).json.reps as { repId: string; pending: number }[]).find((r) => r.repId === "repA")?.pending).toBe(0);
    await call(db, "POST", "/v1/rep/ack", MEMBER, { by: "yahya2", ids: ["msg-sess-0001"] });
    expect((await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" })).json.rows).toEqual([]);
    // a third phone that joins later still gets it
    expect(((await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "yahya3" })).json.rows as unknown[]).length).toBe(1);
  });

  it("an older app's ack (no phone named) removes it as before; a taken session goes 2 days after it was sent", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-sess-0001", "sessions"), msg("msg-sess-0002", "sessions")] });
    await call(db, "POST", "/v1/rep/ack", OWNER, { ids: ["msg-sess-0001"] });
    await call(db, "POST", "/v1/rep/ack", OWNER, { by: "yahya1", ids: ["msg-sess-0002"] });
    expect(((await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" })).json.rows as { id: string }[]).map((r) => r.id)).toEqual(["msg-sess-0002"]);
    const later = new Date(NOW.getTime() + 3 * 86_400_000);
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-new-00001", "devices", later.toISOString())] }, {}, later);
    expect(((await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" }, later)).json.rows as { id: string }[]).map((r) => r.id)).toEqual(["msg-new-00001"]);
  });

  it("a session nobody took yet waits like any message (14 days, counted as waiting)", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-sess-0001", "sessions")] });
    const later = new Date(NOW.getTime() + 3 * 86_400_000);
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-new-00001", "devices", later.toISOString())] }, {}, later);
    expect(((await call(db, "GET", "/v1/rep/box", OWNER, null, { by: "yahya1" }, later)).json.rows as { id: string }[]).map((r) => r.id)).toEqual(["msg-sess-0001", "msg-new-00001"]);
    expect((await call(db, "GET", "/v1/rep/me", TOKEN_A, null, {}, later)).json).toMatchObject({ pending: 2 });
  });

  it("cancelling the rep's token clears what the phones took of his too", async () => {
    const db = await team();
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [msg("msg-sess-0001", "sessions")] });
    await call(db, "POST", "/v1/rep/ack", OWNER, { by: "yahya1", ids: ["msg-sess-0001"] });
    await call(db, "POST", "/v1/rep/revoke", OWNER, { repId: "repA" });
    expect((await call(db, "GET", "/v1/rep/box", MEMBER, null, { by: "yahya2" })).json.rows).toEqual([]);
  });
});
