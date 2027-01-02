import { describe, expect, it } from "vitest";
import { handle, sha256Hex, type Db } from "./core";
import { DOC_REP_MAX_PER_DAY } from "./docs";
import { testDb } from "./testDb";

const OWNER = "o".repeat(40);
const MEMBER = "m".repeat(40);
const TOKEN_A = "a".repeat(64);
const TOKEN_B = "b".repeat(64);
const T0 = new Date("2026-12-24T10:00:00.000Z");
const later = (ms: number) => new Date(T0.getTime() + ms);

const call = (db: Db, path: string, bearer: string | null, body: unknown = null, now: Date = T0) =>
  handle(db, { method: "POST", path, query: bearer === TOKEN_A || bearer === TOKEN_B ? { p: `phone-${bearer.slice(0, 4)}` } : {}, bearer, body, size: JSON.stringify(body ?? "").length }, now);

async function team() {
  const db = await testDb();
  await call(db, "/v1/space", null, { ownerHash: await sha256Hex(OWNER), memberHash: await sha256Hex(MEMBER) });
  await call(db, "/v1/seal", OWNER, { count: 0 });
  await call(db, "/v1/rep/token", OWNER, { repId: "A", tokenHash: await sha256Hex(TOKEN_A) });
  await call(db, "/v1/rep/token", OWNER, { repId: "B", tokenHash: await sha256Hex(TOKEN_B) });
  return db;
}
type Doc = { col: string; id: string; seq: number; created: string; at: string; by: string; f: Record<string, string> };
const write = (db: Db, ops: unknown[], bearer = MEMBER, now = T0) => call(db, bearer === MEMBER || bearer === OWNER ? "/v1/docs/write" : "/v1/r2/docs/write", bearer, { by: "p1", ops }, now);
const read = async (db: Db, body: unknown, bearer = MEMBER) => {
  const got = (await call(db, bearer === MEMBER || bearer === OWNER ? "/v1/docs/read" : "/v1/r2/docs/read", bearer, body)).json as unknown as { ok: boolean; docs: (Omit<Doc, "f"> & { f: string })[]; seq: number; more: boolean; code?: string };
  return { ...got, docs: (got.docs ?? []).map((d) => ({ ...d, f: JSON.parse(d.f) as Record<string, string> })) as Doc[] };
};

describe("the documents", () => {
  it("🗂️ a rep's own copy: his phone writes it and reads it back; no other rep reaches it; it goes with a cancelled link; what the operator gave back stays as written", async () => {
    const db = await team();
    expect((await write(db, [{ op: "put", col: "r/A/own", id: "phone", f: { sealed: "S1" } }], TOKEN_A)).status).toBe(200);
    expect((await read(db, { get: [{ col: "r/A/own", id: "phone" }] }, TOKEN_A)).docs[0]).toMatchObject({ by: "rep", f: { sealed: "S1" } });
    expect((await write(db, [{ op: "put", col: "r/A/own", id: "phone", f: { sealed: "X" } }], TOKEN_B)).status).toBe(403);
    expect((await call(db, "/v1/r2/docs/read", TOKEN_B, { get: [{ col: "r/A/own", id: "phone" }] })).status).toBe(403);
    // what the operator's phone put aside is the team's
    await write(db, [{ op: "put", col: "t/repOwn", id: "A", f: { sealed: "T" } }]);
    expect((await call(db, "/v1/r2/docs/read", TOKEN_A, { get: [{ col: "t/repOwn", id: "A" }] })).status).toBe(403);
    await call(db, "/v1/rep/revoke", OWNER, { repId: "A" });
    expect((await read(db, { get: [{ col: "r/A/own", id: "phone" }, { col: "t/repOwn", id: "A" }] })).docs.map((d) => d.col)).toEqual(["t/repOwn"]);
    await call(db, "/v1/rep/token", OWNER, { repId: "A", tokenHash: await sha256Hex(TOKEN_A) });
    await write(db, [{ op: "put", col: "r/A/own", id: "kept", f: { sealed: "K" } }]);
    await write(db, [{ op: "put", col: "r/A/own", id: "kept", f: { sealed: "X" } }], TOKEN_A);
    expect((await read(db, { get: [{ col: "r/A/own", id: "kept" }] }, TOKEN_A)).docs[0]!.f).toEqual({ sealed: "K" });
  });

  it("put, set (only the named fields), get, list, del", async () => {
    const db = await team();
    await write(db, [
      { op: "put", col: "t/calls", id: "c1", f: { state: "ringing", offer: "O" } },
      { op: "put", col: "t/chat", id: "m1", f: { sealed: "hello", at: "001" } },
    ]);
    // the answer never erases the offer
    await write(db, [{ op: "set", col: "t/calls", id: "c1", f: { state: "answered", answer: "A" } }], MEMBER, later(5000));
    const got = await read(db, { get: [{ col: "t/calls", id: "c1" }, { col: "t/calls", id: "none" }] });
    expect(got.docs).toEqual([{ col: "t/calls", id: "c1", seq: 3, created: T0.toISOString(), at: later(5000).toISOString(), by: "p1", f: { state: "answered", offer: "O", answer: "A" } }]);
    expect((await read(db, { list: [{ col: "t/chat" }] })).docs.map((d) => d.f.sealed)).toEqual(["hello"]);
    // «put» replaces the whole document
    await write(db, [{ op: "put", col: "t/calls", id: "c1", f: { state: "ended" } }]);
    expect((await read(db, { get: [{ col: "t/calls", id: "c1" }] })).docs[0]!.f).toEqual({ state: "ended" });
    await write(db, [{ op: "del", col: "t/calls", id: "c1" }]);
    expect((await read(db, { get: [{ col: "t/calls", id: "c1" }] })).docs).toEqual([]);
  });

  it("«what came after N»: only the asked collections, in order, each with its own N", async () => {
    const db = await team();
    await write(db, [
      { op: "put", col: "t/chat", id: "m1", f: { sealed: "1" } },
      { op: "put", col: "t/sessionIndex", id: "p1", f: { iv: "x" } },
      { op: "put", col: "r/A/chat", id: "a1", f: { sealed: "a" } },
      { op: "put", col: "t/chat", id: "m2", f: { sealed: "2" } },
    ]);
    const first = await read(db, { after: [{ col: "t/chat", seq: 0 }, { col: "r/A/chat", seq: 0 }] });
    expect([first.docs.map((d) => d.id), first.seq, first.more]).toEqual([["m1", "a1", "m2"], 4, false]);
    expect((await read(db, { after: [{ col: "t/chat", seq: 1 }, { col: "r/A/chat", seq: 3 }] })).docs.map((d) => d.id)).toEqual(["m2"]);
    expect((await read(db, { after: [{ col: "t/chat", seq: 4 }] })).docs).toEqual([]);
    // it goes alone: its number is the caller's next N
    expect((await call(db, "/v1/docs/read", MEMBER, { after: [{ col: "t/chat", seq: 0 }], list: [{ col: "t/chat" }] })).status).toBe(400);
  });

  it("the heads: what is there after N with its tag, never its contents, beside the documents that came", async () => {
    const db = await team();
    await write(db, [
      { op: "put", col: "t/sessions", id: "p1__d1", t: "aa11", f: { z: "one" } },
      { op: "put", col: "t/chat", id: "m1", f: { sealed: "hi" } },
      { op: "put", col: "t/sessions", id: "p1__d2", f: { z: "two" } },
    ]);
    const all = (await call(db, "/v1/docs/read", MEMBER, { after: [{ col: "t/chat", seq: 0 }], heads: [{ col: "t/sessions", seq: 0 }] })).json;
    expect(all.heads).toEqual([
      { col: "t/sessions", id: "p1__d1", seq: 1, at: T0.toISOString(), t: "aa11" },
      { col: "t/sessions", id: "p1__d2", seq: 3, at: T0.toISOString() },
    ]);
    expect([all.headSeq, all.headMore, (all.docs as Doc[]).map((d) => d.id), all.seq]).toEqual([3, false, ["m1"], 3]);
    // written again: told again, with its new tag
    const r = await write(db, [{ op: "put", col: "t/sessions", id: "p1__d1", t: "bb22", f: { z: "three" } }], MEMBER, later(1000));
    expect(r.json.at).toBe(later(1000).toISOString());
    const next = (await call(db, "/v1/docs/read", MEMBER, { heads: [{ col: "t/sessions", seq: 3 }] })).json;
    expect(next.heads).toEqual([{ col: "t/sessions", id: "p1__d1", seq: 4, at: later(1000).toISOString(), t: "bb22" }]);
    expect((await write(db, [{ op: "put", col: "t/sessions", id: "x", t: "a b", f: {} }])).status).toBe(400);
    // a rep has no sessions there to list
    expect((await call(db, "/v1/r2/docs/read", TOKEN_A, { heads: [{ col: "t/sessions", seq: 0 }] })).status).toBe(403);
  });

  it("what a phone wrote itself does not come back to it, and too many collections at once are refused", async () => {
    const db = await team();
    await write(db, [{ op: "put", col: "t/chat", id: "mine", f: { sealed: "1" } }]);
    await call(db, "/v1/docs/write", MEMBER, { by: "p2", ops: [{ op: "put", col: "t/chat", id: "theirs", f: { sealed: "2" } }, { op: "put", col: "t/sessions", id: "p2__d1", f: { z: "s" } }] });
    const ask = { after: [{ col: "t/chat", seq: 0 }], heads: [{ col: "t/sessions", seq: 0 }] };
    const p1 = (await call(db, "/v1/docs/read", MEMBER, { ...ask, not: "p1" })).json as unknown as { docs: Doc[]; heads: Doc[]; seq: number };
    expect([p1.docs.map((d) => d.id), p1.heads.map((d) => d.id), p1.seq]).toEqual([["theirs"], ["p2__d1"], 3]);
    const p2 = (await call(db, "/v1/docs/read", MEMBER, { ...ask, not: "p2" })).json as unknown as { docs: Doc[]; heads: Doc[] };
    expect([p2.docs.map((d) => d.id), p2.heads]).toEqual([["mine"], []]);
    const many = (n: number) => call(db, "/v1/docs/read", MEMBER, { after: Array.from({ length: n }, (_, i) => ({ col: `r/rep${i}/chat`, seq: 0 })) });
    expect([(await many(400)).status, (await many(401)).status]).toEqual([200, 400]);
  });

  it("a page of big pictures is cut by size and goes on from its last number", async () => {
    const db = await team();
    const photo = "p".repeat(500_000);
    for (let i = 1; i <= 5; i++) await write(db, [{ op: "put", col: "t/chat", id: `m${i}`, f: { sealed: photo } }]);
    const seen: string[] = [];
    let seq = 0;
    for (;;) {
      const r = await read(db, { after: [{ col: "t/chat", seq }] });
      seen.push(...r.docs.map((d) => d.id));
      seq = r.seq;
      if (!r.more) break;
      expect(r.docs.length).toBeLessThanOrEqual(1);
    }
    expect(seen).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  });

  it("the old ones go by date", async () => {
    const db = await team();
    await write(db, [{ op: "put", col: "t/chat", id: "old", f: { sealed: "1" } }]);
    await write(db, [{ op: "put", col: "t/chat", id: "new", f: { sealed: "2" } }], MEMBER, later(86_400_000));
    await write(db, [{ op: "prune", col: "t/chat", before: later(3_600_000).toISOString() }], MEMBER, later(86_400_000));
    expect((await read(db, { list: [{ col: "t/chat" }] })).docs.map((d) => d.id)).toEqual(["new"]);
  });

  it("refuses a bad collection, id, field or too many at once", async () => {
    const db = await team();
    const status = async (op: unknown) => (await write(db, [op])).status;
    expect(await status({ op: "put", col: "records", id: "x", f: {} })).toBe(403);
    expect(await status({ op: "put", col: "t/chat/x", id: "x", f: {} })).toBe(403);
    expect(await status({ op: "put", col: "t/chat", id: "a/b", f: {} })).toBe(400);
    expect(await status({ op: "put", col: "t/chat", id: "x", f: { n: 5 } })).toBe(400);
    expect(await status({ op: "put", col: "t/chat", id: "x", f: [] })).toBe(400);
    expect(await status({ op: "drop", col: "t/chat", id: "x", f: {} })).toBe(400);
    expect((await write(db, Array.from({ length: 61 }, (_, i) => ({ op: "del", col: "t/chat", id: `${i}` })))).status).toBe(400);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM docs").all()[0]!.n).toBe(0);
  });
});

describe("a rep's phone", () => {
  it("another token (or none any more) empties his space - and nobody else's", async () => {
    const db = await team();
    await call(db, "/v1/rep/token", OWNER, { repId: "A0", tokenHash: await sha256Hex("c".repeat(64)) });
    await write(db, [
      { op: "put", col: "r/A/chat", id: "m", f: { sealed: "a" } },
      { op: "put", col: "r/A0/chat", id: "m", f: { sealed: "a0" } },
      { op: "put", col: "r/B/flags", id: "f", f: { sealed: "b" } },
      { op: "put", col: "t/chat", id: "m", f: { sealed: "t" } },
    ]);
    const left = () => db.raw.prepare("SELECT col FROM docs ORDER BY col").all().map((r) => r.col);
    // the same token registered again keeps everything
    await call(db, "/v1/rep/token", OWNER, { repId: "A", tokenHash: await sha256Hex(TOKEN_A) });
    expect(left()).toEqual(["r/A/chat", "r/A0/chat", "r/B/flags", "t/chat"]);
    await call(db, "/v1/rep/token", OWNER, { repId: "A", tokenHash: await sha256Hex("d".repeat(64)) });
    expect(left()).toEqual(["r/A0/chat", "r/B/flags", "t/chat"]);
  });

  it("reads and writes only its own space, and only the names a rep has", async () => {
    const db = await team();
    await write(db, [
      { op: "put", col: "r/A/chat", id: "hi", f: { sealed: "for A" } },
      { op: "put", col: "r/B/chat", id: "hi", f: { sealed: "for B" } },
      { op: "put", col: "t/sessions", id: "s", f: { iv: "secret" } },
    ]);
    expect((await read(db, { list: [{ col: "r/A/chat" }] }, TOKEN_A)).docs.map((d) => d.f.sealed)).toEqual(["for A"]);
    for (const col of ["r/B/chat", "t/chat", "t/sessions", "r/A/sessions", "r/A/other"]) {
      expect([col, (await call(db, "/v1/r2/docs/read", TOKEN_A, { list: [{ col }] })).status]).toEqual([col, 403]);
      expect([col, (await write(db, [{ op: "put", col, id: "x", f: { a: "b" } }], TOKEN_A)).status]).toEqual([col, 403]);
      expect([col, (await write(db, [{ op: "del", col, id: "hi" }], TOKEN_A)).status]).toEqual([col, 403]);
    }
    expect((await write(db, [{ op: "put", col: "r/A/flags", id: "f", f: { sealed: "urgent" } }], TOKEN_A)).status).toBe(200);
  });

  it("writes in its own name only, never over what the operator wrote, and removes nothing", async () => {
    const db = await team();
    await write(db, [
      { op: "put", col: "r/A/chat", id: "m1", f: { sealed: "from the operator" } },
      { op: "put", col: "r/A/calls", id: "c1", f: { state: "ringing", offer: "O" } },
    ]);
    // `by` is what the token says, whatever the phone claims
    await write(db, [{ op: "put", col: "r/A/chat", id: "m2", f: { sealed: "from the rep" } }, { op: "put", col: "r/A/chat", id: "m1", f: { sealed: "forged" } }, { op: "set", col: "r/A/chat", id: "m1", f: { sealed: "forged" } }], TOKEN_A);
    const chat = (await read(db, { list: [{ col: "r/A/chat" }] })).docs.map((d) => [d.id, d.by, d.f.sealed]).sort();
    expect(chat).toEqual([["m1", "p1", "from the operator"], ["m2", "rep", "from the rep"]]);
    // … but he answers the call the operator started
    await write(db, [{ op: "set", col: "r/A/calls", id: "c1", f: { state: "answered", answer: "A" } }], TOKEN_A);
    expect((await read(db, { get: [{ col: "r/A/calls", id: "c1" }] })).docs[0]!.f).toEqual({ state: "answered", offer: "O", answer: "A" });
    for (const op of [{ op: "del", col: "r/A/chat", id: "m1" }, { op: "prune", col: "r/A/chat", before: later(9e9).toISOString() }]) expect((await write(db, [op], TOKEN_A)).status).toBe(403);
    expect((await read(db, { list: [{ col: "r/A/chat" }] })).docs).toHaveLength(2);
    // and no phone of the team writes as a rep
    expect((await call(db, "/v1/docs/write", MEMBER, { by: "rep", ops: [{ op: "put", col: "r/A/chat", id: "m3", f: { sealed: "x" } }] })).status).toBe(400);
  });

  it("is told of new documents only when they are his", async () => {
    const db = await team();
    const mine = async (token: string) => ((await handle(db, { method: "GET", path: "/v1/r2/pull", query: { after: "0", p: `phone-${token.slice(0, 4)}` }, bearer: token, body: null }, T0)).json as { docs: number }).docs;
    await write(db, [{ op: "put", col: "t/sessions", id: "s", f: { iv: "x" } }]);
    expect([await mine(TOKEN_A), await mine(TOKEN_B)]).toEqual([0, 0]);
    await write(db, [{ op: "put", col: "r/A/chat", id: "m", f: { sealed: "x" } }]);
    expect([await mine(TOKEN_A), await mine(TOKEN_B)]).toEqual([1, 0]);
  });

  it("has a daily limit of its own", async () => {
    const db = await team();
    db.raw.exec(`INSERT INTO rep_day VALUES ('A', '2026-12-24/d', ${DOC_REP_MAX_PER_DAY})`);
    expect((await write(db, [{ op: "put", col: "r/A/chat", id: "m", f: { sealed: "x" } }], TOKEN_A)).json.code).toBe("day_limit");
    expect((await write(db, [{ op: "put", col: "r/B/chat", id: "m", f: { sealed: "x" } }], TOKEN_B)).status).toBe(200);
  });
});
