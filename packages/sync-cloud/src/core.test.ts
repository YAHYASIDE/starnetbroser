import { describe, expect, it } from "vitest";
import { handle, sha256Hex, WRITES_PER_RECORD, type Db, type Req } from "./core";
import { testDb } from "./testDb";

const OWNER = "o".repeat(40);
const MEMBER = "m".repeat(40);
const STRANGER = "x".repeat(40);
const NOW = new Date("2026-12-12T10:00:00Z");
const hex = (n: number) => n.toString(16).padStart(64, "0");

const call = (db: Db, method: string, path: string, bearer: string | null, body: unknown = null, query: Record<string, string> = {}, now = NOW) =>
  handle(db, { method, path, query, bearer, body } as Req, now);

async function created() {
  const db = await testDb();
  const made = await call(db, "POST", "/v1/space", null, { ownerHash: await sha256Hex(OWNER), memberHash: await sha256Hex(MEMBER) });
  expect(made.status).toBe(200);
  return db;
}

const op = (n: number, at = "2026-12-12T09:00:00.000Z", d = false) => ({ id: hex(n), at, d, iv: "iv", data: `sealed-${n}-${at}` });
const push = (db: Db, who: string, ops: unknown[], by = "yahya1") => call(db, "POST", "/v1/push", who, { ops, by });

describe("☁️ the space", () => {
  it("is created once, and says so when asked again", async () => {
    const db = await created();
    const again = await call(db, "POST", "/v1/space", null, { ownerHash: hex(1), memberHash: hex(2) });
    expect(again.status).toBe(409);
    expect((await call(db, "GET", "/", null)).json).toMatchObject({ ok: true, space: true });
  });

  it("refuses the same secret for owner and member, and malformed hashes", async () => {
    const db = await testDb();
    expect((await call(db, "POST", "/v1/space", null, { ownerHash: hex(1), memberHash: hex(1) })).status).toBe(400);
    expect((await call(db, "POST", "/v1/space", null, { ownerHash: "nope", memberHash: hex(2) })).status).toBe(400);
  });

  it("never answers a stranger, a missing secret or a short one", async () => {
    const db = await created();
    for (const who of [STRANGER, null, "short"]) expect((await call(db, "GET", "/v1/info", who)).status).toBe(401);
    expect((await call(db, "GET", "/v1/pull", STRANGER)).status).toBe(401);
    expect((await push(db, STRANGER, [op(1)])).status).toBe(401);
  });

  it("says no space before it exists", async () => {
    expect((await call(await testDb(), "GET", "/v1/info", OWNER)).status).toBe(404);
  });
});

describe("🌱 the first upload (the owner phone only)", () => {
  it("starts seeding: a member can neither send nor read", async () => {
    const db = await created();
    expect((await call(db, "GET", "/v1/info", MEMBER)).json).toMatchObject({ state: "seeding", role: "member" });
    expect((await push(db, MEMBER, [op(1)], "m1")).status).toBe(423);
    expect((await call(db, "GET", "/v1/pull", MEMBER)).status).toBe(423);
  });

  it("the owner uploads, then seals only when the server's count equals the phone's", async () => {
    const db = await created();
    const sent = await push(db, OWNER, [op(1), op(2), op(3, "2026-12-12T09:00:00.000Z", true)]);
    expect(sent.json).toMatchObject({ ok: true, applied: [true, true, true], refused: 0, maxSeq: 3 });
    // 2 live records on the server (the third is a deletion)
    const wrong = await call(db, "POST", "/v1/seal", OWNER, { count: 3 });
    expect(wrong.status).toBe(409);
    expect(wrong.json).toMatchObject({ code: "count_differs", server: 2, sent: 3 });
    expect((await call(db, "GET", "/v1/info", OWNER)).json).toMatchObject({ state: "seeding" });
    const right = await call(db, "POST", "/v1/seal", OWNER, { count: 2 });
    expect(right.json).toMatchObject({ ok: true, state: "open", count: 2 });
    expect((await call(db, "GET", "/v1/info", MEMBER)).json).toMatchObject({ state: "open", seedCount: 2 });
  });

  it("only the owner seals or resets", async () => {
    const db = await created();
    expect((await call(db, "POST", "/v1/seal", MEMBER, { count: 0 })).status).toBe(403);
    expect((await call(db, "POST", "/v1/reset", MEMBER, { confirm: "WIPE" })).status).toBe(403);
  });

  it("after sealing, a member reads the clean copy (every record, in order)", async () => {
    const db = await created();
    await push(db, OWNER, [op(1), op(2), op(3)]);
    await call(db, "POST", "/v1/seal", OWNER, { count: 3 });
    const got = await call(db, "GET", "/v1/pull", MEMBER, null, { after: "0" });
    const rows = got.json.rows as { id: string; seq: number }[];
    expect(rows.map((r) => r.id)).toEqual([hex(1), hex(2), hex(3)]);
    expect(got.json).toMatchObject({ more: false, maxSeq: 3, epoch: 1 });
  });
});

describe("🔁 the open space", () => {
  async function open() {
    const db = await created();
    await push(db, OWNER, [op(1), op(2)]);
    await call(db, "POST", "/v1/seal", OWNER, { count: 2 });
    return db;
  }

  it("a changed record moves to the end of the line (seq grows), so every phone reads it", async () => {
    const db = await open();
    const r = await push(db, MEMBER, [op(1, "2026-12-12T09:30:00.000Z")], "m1");
    expect(r.json).toMatchObject({ applied: [true], maxSeq: 3 });
    const got = await call(db, "GET", "/v1/pull", OWNER, null, { after: "2" });
    expect(got.json.rows).toMatchObject([{ id: hex(1), seq: 3, by: "m1" }]);
  });

  it("refuses a version older than the stored one - and says so", async () => {
    const db = await open();
    const r = await push(db, MEMBER, [op(1, "2026-12-12T08:00:00.000Z"), op(2, "2026-12-12T09:00:00.000Z")], "m1");
    expect(r.json).toMatchObject({ applied: [false, true], refused: 1 });
    const got = await call(db, "GET", "/v1/pull", OWNER, null, { after: "0" });
    const one = (got.json.rows as { id: string; at: string }[]).find((x) => x.id === hex(1))!;
    expect(one.at).toBe("2026-12-12T09:00:00.000Z");
  });

  it("a deletion is a record too (kept, so an old copy can't bring it back)", async () => {
    const db = await open();
    await push(db, MEMBER, [op(1, "2026-12-12T09:10:00.000Z", true)], "m1");
    const old = await push(db, OWNER, [op(1, "2026-12-12T09:05:00.000Z")]);
    expect(old.json).toMatchObject({ applied: [false] });
    const got = await call(db, "GET", "/v1/pull", MEMBER, null, { after: "0" });
    expect((got.json.rows as { id: string; d: boolean }[]).find((x) => x.id === hex(1))).toMatchObject({ d: true });
  });

  it("pages: `more` says there is another page", async () => {
    const db = await open();
    const got = await call(db, "GET", "/v1/pull", MEMBER, null, { after: "0", limit: "1" });
    expect(got.json).toMatchObject({ more: true, maxSeq: 1 });
    const next = await call(db, "GET", "/v1/pull", MEMBER, null, { after: "1", limit: "1" });
    expect(next.json).toMatchObject({ more: false, maxSeq: 2 });
  });

  it("a phone on a slow line asks for small pages (`chars`): each is cut by size, nothing is skipped; without it, as before", async () => {
    const db = await open();
    await push(db, MEMBER, [3, 4, 5, 6].map((n) => ({ ...op(n), data: "x".repeat(40_000) })), "m1");
    const read = async (query: Record<string, string>) => {
      const pages: number[][] = [];
      for (let after = 0, more = true; more; ) {
        const got = (await call(db, "GET", "/v1/pull", MEMBER, null, { after: String(after), ...query })).json as { rows: { seq: number }[]; more: boolean; maxSeq: number };
        pages.push(got.rows.map((r) => r.seq));
        after = got.maxSeq;
        more = got.more;
      }
      return pages;
    };
    expect(await read({ chars: "90000" })).toEqual([[1, 2, 3, 4], [5, 6]]);
    // less than the smallest page is the smallest page; a record bigger than it comes alone
    expect(await read({ chars: "1" })).toEqual([[1, 2, 3], [4], [5], [6]]);
    for (const chars of ["", "abc", "99999999"]) expect(await read(chars ? { chars } : {})).toEqual([[1, 2, 3, 4, 5, 6]]);
  });

  it("an empty pull reads nothing and keeps the cursor", async () => {
    const db = await open();
    const got = await call(db, "GET", "/v1/pull", MEMBER, null, { after: "2" });
    expect(got.json).toMatchObject({ rows: [], more: false, maxSeq: 2 });
  });

  it("rejects bad requests: too many changes, a wrong id, a bad time, no member id", async () => {
    const db = await open();
    expect((await push(db, MEMBER, Array.from({ length: 101 }, (_, i) => op(i + 10)), "m1")).status).toBe(400);
    expect((await push(db, MEMBER, [{ ...op(1), id: "short" }], "m1")).status).toBe(400);
    expect((await push(db, MEMBER, [{ ...op(1), at: "yesterday" }], "m1")).status).toBe(400);
    expect((await call(db, "POST", "/v1/push", MEMBER, { ops: [] })).status).toBe(400);
  });

  it("a failed batch changes nothing (all or nothing)", async () => {
    const db = await open();
    const bad = { ...op(5), iv: "x".repeat(65) };
    expect((await push(db, MEMBER, [op(4), bad], "m1")).status).toBe(400);
    const got = await call(db, "GET", "/v1/info", OWNER, null, { count: "1" });
    expect(got.json).toMatchObject({ live: 2, maxSeq: 2 });
  });
});

describe("📊 the daily counter", () => {
  it("adds the writes of each push and the reads the phone reports", async () => {
    const db = await created();
    await call(db, "POST", "/v1/push", OWNER, { ops: [op(1), op(2)], by: "yahya1", reads: 40 });
    await call(db, "POST", "/v1/push", OWNER, { ops: [op(3)], by: "yahya1", reads: 10 });
    const u = await call(db, "GET", "/v1/usage", OWNER);
    expect(u.json).toMatchObject({ day: "2026-12-12", reads: 50, writes: 3 * WRITES_PER_RECORD + 2, requests: 2, readLimit: 5_000_000, writeLimit: 100_000 });
  });

  it("starts again on the next day", async () => {
    const db = await created();
    await push(db, OWNER, [op(1)]);
    const next = await call(db, "GET", "/v1/usage", OWNER, null, {}, new Date("2026-12-13T00:00:01Z"));
    expect(next.json).toMatchObject({ day: "2026-12-13", writes: 0, reads: 0 });
  });
});

describe("♻️ reset", () => {
  it("needs the typed confirmation, then empties the space and starts a new epoch (seeding again)", async () => {
    const db = await created();
    await push(db, OWNER, [op(1)]);
    await call(db, "POST", "/v1/seal", OWNER, { count: 1 });
    expect((await call(db, "POST", "/v1/reset", OWNER, {})).status).toBe(400);
    const r = await call(db, "POST", "/v1/reset", OWNER, { confirm: "WIPE" });
    expect(r.json).toMatchObject({ state: "seeding", epoch: 2 });
    const info = await call(db, "GET", "/v1/info", OWNER, null, { count: "1" });
    expect(info.json).toMatchObject({ state: "seeding", epoch: 2, live: 0, maxSeq: 0 });
  });
});
