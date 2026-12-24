import { describe, expect, it } from "vitest";
import { handle, sha256Hex, type Db } from "./core";
import { LINK_MAX_PER_DAY, LINK_MAX_RECS, LINK_PAGE_CHARS, UP_KINDS } from "./repLink";
import { testDb } from "./testDb";

const OWNER = "o".repeat(40);
const MEMBER = "m".repeat(40);
const TOKEN_A = "a".repeat(64);
const TOKEN_B = "b".repeat(64);
const T0 = new Date("2026-12-24T10:00:00.000Z");
const later = (ms: number) => new Date(T0.getTime() + ms);

/** A rep's request names his phone (`p`) - as his app does. */
const PHONE: Record<string, string> = { [TOKEN_A]: "phone-000A", [TOKEN_B]: "phone-000B" };
const call = (db: Db, method: string, path: string, bearer: string | null, body: unknown = null, query: Record<string, string> = {}, now: Date = T0) =>
  handle(db, { method, path, query: bearer && PHONE[bearer] ? { p: PHONE[bearer]!, ...query } : query, bearer, body, size: JSON.stringify(body ?? "").length }, now);

const key = (n: number | string) => String(n).padStart(32, "0");
const rec = (k: number | string, over: Partial<{ kind: string; h: string; d: boolean; data: string }> = {}) => ({ k: key(k), kind: "dev", h: key(1), d: false, data: `sealed-${k}`, ...over });

async function team() {
  const db = await testDb();
  await call(db, "POST", "/v1/space", null, { ownerHash: await sha256Hex(OWNER), memberHash: await sha256Hex(MEMBER) });
  await call(db, "POST", "/v1/seal", OWNER, { count: 0 });
  await call(db, "POST", "/v1/rep/token", OWNER, { repId: "A", tokenHash: await sha256Hex(TOKEN_A) });
  await call(db, "POST", "/v1/rep/token", OWNER, { repId: "B", tokenHash: await sha256Hex(TOKEN_B) });
  return db;
}
const lease = (db: Db, by = "p1", now = T0) => call(db, "POST", "/v1/r2/lease", MEMBER, { by, ms: 300_000 }, {}, now);
type Rows = { repId?: string; k: string; kind: string; seq: number; h: string; d: boolean; done?: boolean; data: string }[];

describe("the rep's records to the team", () => {
  it("a record is ONE row: sent again unchanged it does not move, changed it takes a new number", async () => {
    const db = await team();
    const first = await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2), rec(3, { kind: "ses" })] });
    expect(first.json).toMatchObject({ ok: true, changed: 3 });
    const up = (await call(db, "GET", "/v1/r2/up", MEMBER, null, { after: "0" })).json as unknown as { rows: Rows; seq: number };
    expect(up.rows.map((r) => [r.repId, r.k, r.kind, r.seq])).toEqual([["A", key(1), "dev", 1], ["A", key(2), "dev", 2], ["A", key(3), "ses", 3]]);
    expect(up.seq).toBe(3);
    // the same content again: nothing moves, a phone that already read it reads nothing
    expect((await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2)] })).json).toMatchObject({ changed: 0 });
    expect(((await call(db, "GET", "/v1/r2/up", MEMBER, null, { after: "3" })).json as { rows: Rows }).rows).toEqual([]);
    // one changed: only it comes
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2, { h: key(9), data: "newer" })] });
    const next = (await call(db, "GET", "/v1/r2/up", MEMBER, null, { after: "3" })).json as unknown as { rows: Rows };
    expect(next.rows.map((r) => [r.k, r.data])).toEqual([[key(2), "newer"]]);
  });

  it("money has no kind: anything but his four kinds is refused, and nothing of that request is kept", async () => {
    const db = await team();
    for (const kind of ["pay", "money", "deliver", "ledger", "inb", "set", "idx", ""]) {
      const r = await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2, { kind })] });
      expect([kind, r.status, r.json.code]).toEqual([kind, 400, "bad_kind"]);
    }
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM rep_up").all()[0]!.n).toBe(0);
    expect([...UP_KINDS]).toEqual(["dev", "ses", "lst", "ren"]);
  });

  it("refuses bad shapes, too many at once, a repeated key and too many in a day", async () => {
    const db = await team();
    const bad = async (recs: unknown) => (await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs })).status;
    expect(await bad([])).toBe(400);
    expect(await bad("x")).toBe(400);
    expect(await bad([rec("z".repeat(32))])).toBe(400);
    expect(await bad([rec(1), rec(1)])).toBe(400);
    expect(await bad([rec(1, { data: "" })])).toBe(400);
    expect(await bad(Array.from({ length: LINK_MAX_RECS + 1 }, (_, i) => rec(i)))).toBe(400);
    db.raw.exec(`INSERT INTO rep_day VALUES ('A', '2026-12-24/2', ${LINK_MAX_PER_DAY})`);
    expect((await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1)] })).json.code).toBe("day_limit");
    // the first version's own daily limit is another counter
    expect((await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [{ id: "msg-00000001", kind: "devices", at: T0.toISOString(), iv: "i", data: "d" }] })).status).toBe(200);
  });

  it("the team says «handled» per version: the rep sees the receipt, no phone gets it again, a newer version waits again", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2, { kind: "ren" }), rec(3, { kind: "ses" })] });
    const waiting = async () => ((await call(db, "GET", "/v1/r2/waiting", MEMBER, null, { by: "p1" })).json as { rows: Rows }).rows.map((r) => r.k);
    // sessions are never «waiting»: every phone takes them by itself
    expect(await waiting()).toEqual([key(1), key(2)]);
    const done = await call(db, "POST", "/v1/r2/done", MEMBER, { by: "p1", items: [{ repId: "A", k: key(1), h: key(1), note: "sealed-answer" }] });
    expect(done.json).toMatchObject({ ok: true, done: 1 });
    expect(await waiting()).toEqual([key(2)]);
    // the handled one goes to the other phones without its content
    const up = (await call(db, "GET", "/v1/r2/up", OWNER, null, { after: "0" })).json as { rows: Rows };
    expect(up.rows.map((r) => [r.k, r.done, r.data])).toEqual([[key(1), true, ""], [key(2), false, "sealed-2"], [key(3), false, "sealed-3"]]);
    const mine = (await call(db, "GET", "/v1/r2/mine", TOKEN_A)).json as { up: { k: string; done: boolean; note?: string }[] };
    expect(mine.up.find((r) => r.k === key(1))).toMatchObject({ done: true, note: "sealed-answer" });
    expect(mine.up.find((r) => r.k === key(2))).toMatchObject({ done: false });
    // a newer version while the old one was being handled: the answer to the old one does not cover it
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1, { h: key(7), data: "v7" })] });
    expect((await call(db, "POST", "/v1/r2/done", MEMBER, { by: "p1", items: [{ repId: "A", k: key(1), h: key(1) }] })).json).toMatchObject({ done: 0 });
    expect(await waiting()).toEqual([key(2), key(1)]);
    expect(((await call(db, "GET", "/v1/r2/mine", TOKEN_A)).json as { up: { k: string; done: boolean; note?: string }[] }).up.find((r) => r.k === key(1))).toEqual({ k: key(1), kind: "dev", h: key(7), d: false, done: false });
  });

  it("a phone asks for the reps it knows: what waits for another phone never fills its page", async () => {
    const db = await team();
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2)] });
    await call(db, "POST", "/v1/r2/put", TOKEN_B, { recs: [rec(3)] });
    const of = async (reps?: string) => ((await call(db, "GET", "/v1/r2/waiting", MEMBER, null, { by: "p1", ...(reps === undefined ? {} : { reps }) })).json as { rows: Rows }).rows.map((r) => r.k);
    expect(await of("B")).toEqual([key(3)]);
    expect(await of("A,B")).toEqual([key(1), key(2), key(3)]);
    expect(await of("X")).toEqual([]);
    expect(await of()).toEqual([key(1), key(2), key(3)]);
  });

  it("a record he removed asks nothing of the team: no phone has to handle it", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2)] });
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1, { d: true, h: key(9), data: "" })] });
    expect(((await call(db, "GET", "/v1/r2/waiting", MEMBER, null, { by: "p1" })).json as { rows: Rows }).rows.map((r) => r.k)).toEqual([key(2)]);
    // sent again later: it waits again
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1, { h: key(3) })] });
    expect(((await call(db, "GET", "/v1/r2/waiting", MEMBER, null, { by: "p1" })).json as { rows: Rows }).rows.map((r) => r.k)).toEqual([key(2), key(1)]);
  });

  it("the background page leaves the sessions to the app, and the app asks for them alone", async () => {
    const db = await team();
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1), rec(2, { kind: "ses" }), rec(3), rec(4, { kind: "lst" })] });
    const ask = async (q: Record<string, string>) => {
      const r = (await call(db, "GET", "/v1/r2/up", MEMBER, null, q)).json as { rows: Rows; seq: number };
      return [r.rows.map((x) => x.k), r.seq];
    };
    expect(await ask({ after: "0", skip: "ses" })).toEqual([[key(1), key(3), key(4)], 4]);
    expect(await ask({ after: "0", only: "ses" })).toEqual([[key(2)], 4]);
    expect(await ask({ after: "0", only: "lst" })).toEqual([[key(4)], 4]);
  });

  it("a long list comes in pages by size, and the number to go on from is the last one read", async () => {
    const db = await team();
    const big = "x".repeat(60_000);
    for (let i = 1; i <= 5; i++) await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(i, { data: i === 5 ? "x".repeat(400_000) : big })] });
    const seen: string[] = [];
    let after = 0;
    let rounds = 0;
    for (;;) {
      const r = (await call(db, "GET", "/v1/r2/up", MEMBER, null, { after: String(after) })).json as unknown as { rows: Rows; seq: number; more: boolean };
      seen.push(...r.rows.map((x) => x.k));
      after = r.seq;
      rounds += 1;
      if (!r.more) break;
    }
    expect(seen).toEqual([1, 2, 3, 4, 5].map(key));
    // two and two, and the one that is bigger than a page alone
    expect(rounds).toBe(3);
  });

  it("a weak line: no answer is bigger than what 60 seconds bring at 2.5 KB a second (a single record excepted)", async () => {
    expect(LINK_PAGE_CHARS).toBeLessThanOrEqual(150_000);
  });

  it("one rep's records alone: his link reached this phone after the others were read", async () => {
    const db = await team();
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1, { kind: "ses" }), rec(2)] });
    await call(db, "POST", "/v1/r2/put", TOKEN_B, { recs: [rec(3, { kind: "ses" })] });
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(4, { kind: "ses" })] });
    const ask = async (q: Record<string, string>) => {
      const r = (await call(db, "GET", "/v1/r2/up", MEMBER, null, q)).json as { rows: (Rows[number] & { repId: string })[]; seq: number };
      return [r.rows.map((x) => [x.repId, x.k]), r.seq];
    };
    expect(await ask({ after: "0", only: "ses", repId: "A" })).toEqual([[["A", key(1)], ["A", key(4)]], 4]);
    expect(await ask({ after: "1", only: "ses", repId: "A" })).toEqual([[["A", key(4)]], 4]);
    expect(await ask({ after: "0", only: "ses", repId: "B" })).toEqual([[["B", key(3)]], 4]);
    // something that is not a rep's id is not a filter (and never reaches the SQL)
    expect((await ask({ after: "0", only: "ses", repId: "A' OR 1=1 --" }))[0]).toHaveLength(3);
  });
});

describe("what the operator gives a rep", () => {
  it("only the phone holding the lease writes; the rep reads only his own, and only what moved", async () => {
    const db = await team();
    const put = (by: string, repId: string, recs: unknown[], now = T0, more: Record<string, unknown> = {}) => call(db, "POST", "/v1/r2/down", MEMBER, { by, repId, recs, ...more }, {}, now);
    expect((await put("p1", "A", [rec(1)])).json.code).toBe("no_lease");
    expect((await lease(db, "p1")).json).toMatchObject({ mine: true });
    expect((await lease(db, "p2")).json).toMatchObject({ mine: false, holder: "p1" });
    expect((await put("p2", "A", [rec(1)])).json.code).toBe("no_lease");
    expect((await put("p1", "A", [rec(1), rec(2, { kind: "set" })])).json).toMatchObject({ ok: true, changed: 2 });
    await put("p1", "B", [rec(8)]);
    const mine = (await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "0" })).json as unknown as { rows: Rows; seq: number };
    expect(mine.rows.map((r) => r.k)).toEqual([key(1), key(2)]);
    // another rep's records do not make him look again: his number is past them
    expect(mine.seq).toBe(3);
    expect(((await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "3" })).json as { rows: Rows }).rows).toEqual([]);
    // one goes away: he is told (the row stays, empty)
    await put("p1", "A", [rec(1, { d: true, h: key(5), data: "" })]);
    expect(((await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "3" })).json as { rows: Rows }).rows).toMatchObject([{ k: key(1), d: true, data: "" }]);
    // the lease ends by itself (the phone holding it was switched off): the other one takes it
    expect((await lease(db, "p2", later(300_001))).json).toMatchObject({ mine: true });
    expect((await put("p1", "A", [rec(1)], later(300_001))).json.code).toBe("no_lease");
    expect((await put("p2", "A", [rec(1)], later(300_001))).status).toBe(200);
  });

  it("the sessions come after everything else: his phone is told there are some, without being sent them", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1), rec(2, { kind: "ses" }), rec(3, { kind: "set" }), rec(4, { kind: "ses", data: "s".repeat(400_000) }), rec(5)] });
    const ask = async (q: Record<string, string>) => (await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, q)).json as unknown as { rows: Rows; seq: number; more: boolean; left?: number };
    const first = await ask({ after: "0", skip: "ses" });
    // a big session holds back nothing: it is not even read
    expect([first.rows.map((r) => r.k), first.seq, first.more, first.left]).toEqual([[key(1), key(3), key(5)], 5, false, 4]);
    expect(await ask({ after: "4", skip: "ses" })).toMatchObject({ rows: [{ k: key(5) }], seq: 5 });
    expect(await ask({ after: "4", skip: "ses" })).not.toHaveProperty("left");
    expect((await ask({ after: "0", only: "ses" })).rows.map((r) => r.k)).toEqual([key(2)]);
    expect((await ask({ after: "2", only: "ses" })).rows.map((r) => r.k)).toEqual([key(4)]);
  });

  it("a record his phone lost is given again without being written anew", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1), rec(2)] });
    const before = (await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "0" })).json as unknown as { seq: number };
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", touch: [key(2)] });
    const again = (await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: String(before.seq) })).json as { rows: Rows };
    expect(again.rows.map((r) => [r.k, r.data])).toEqual([[key(2), "sealed-2"]]);
  });

  it("a phone that knows more than the server (a new database) is told to start again", async () => {
    const db = await team();
    expect((await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "50" })).json).toMatchObject({ reset: true, seq: 0 });
    expect((await call(db, "GET", "/v1/r2/up", MEMBER, null, { after: "50" })).json).toMatchObject({ reset: true, seq: 0 });
  });

  it("the operator sees how his phone is doing: last contact, how far it applied, what waits", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1), rec(2)] });
    const of = async (now = T0) => ((await call(db, "GET", "/v1/r2/reps", MEMBER, null, {}, now)).json as { reps: Record<string, unknown>[] }).reps.find((r) => r.repId === "A")!;
    // an older app has said nothing here yet
    expect(await of()).toMatchObject({ v: 1, seen: null, got: 0, top: 2, waiting: 0, state: null });
    await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "0", got: "0" }, later(1000));
    expect(await of()).toMatchObject({ v: 2, seen: later(1000).toISOString(), got: 0, top: 2 });
    // a quiet round soon after writes nothing …
    await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "2", got: "0" }, later(20_000));
    expect((await of()).seen).toBe(later(1000).toISOString());
    // … unless it applied more meanwhile, or 3 minutes passed
    await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "2", got: "2" }, later(40_000));
    expect(await of()).toMatchObject({ seen: later(40_000).toISOString(), got: 2 });
    await call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "2", got: "2" }, later(400_000));
    expect((await of()).seen).toBe(later(400_000).toISOString());
    await call(db, "POST", "/v1/r2/state", TOKEN_A, { data: "sealed-state" }, {}, later(410_000));
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(5), rec(6, { kind: "lst" })] }, {}, later(420_000));
    expect(await of()).toMatchObject({ state: "sealed-state", phone: "phone-000A", waiting: 1, got: 2, top: 2 });
  });

  it("the comparison lists hold names and hashes only", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1), rec(2, { kind: "ses" })] });
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(5)] });
    const digest = (await call(db, "GET", "/v1/r2/digest", MEMBER, null, { repId: "A", up: "1" })).json as { down: Record<string, unknown>[]; up: Record<string, unknown>[] };
    expect(digest.down).toHaveLength(2);
    expect(digest.up).toMatchObject([{ k: key(5), done: false }]);
    expect(JSON.stringify(digest)).not.toContain("sealed-");
    const mine = (await call(db, "GET", "/v1/r2/mine", TOKEN_A)).json;
    expect(mine.down).toHaveLength(2);
    expect(JSON.stringify(mine)).not.toContain("sealed-");
    expect((await call(db, "GET", "/v1/r2/rec", MEMBER, null, { repId: "A", k: key(5) })).json).toMatchObject({ row: { data: "sealed-5", repId: "A" } });
    expect((await call(db, "GET", "/v1/r2/rec", MEMBER, null, { repId: "A", k: key(77) })).json).toMatchObject({ row: null });
  });
});

describe("who may do what", () => {
  it("a rep's token opens nothing of the team's, and the team's secret is no rep's token", async () => {
    const db = await team();
    for (const [method, path] of [
      ["GET", "/v1/pull"],
      ["GET", "/v1/info"],
      ["POST", "/v1/push"],
      ["GET", "/v1/r2/up"],
      ["GET", "/v1/r2/waiting"],
      ["POST", "/v1/r2/done"],
      ["POST", "/v1/r2/down"],
      ["GET", "/v1/r2/digest"],
      ["GET", "/v1/r2/rec"],
      ["GET", "/v1/r2/reps"],
      ["POST", "/v1/r2/pair"],
      ["POST", "/v1/r2/lease"],
      ["POST", "/v1/docs/read"],
      ["POST", "/v1/docs/write"],
      ["POST", "/v1/rep/token"],
      ["GET", "/v1/rep/list"],
    ] as const) {
      const r = await call(db, method, path, TOKEN_A, {}, { repId: "B" });
      expect([path, r.status]).toEqual([path, 401]);
    }
    for (const [method, path] of [
      ["GET", "/v1/r2/pull"],
      ["POST", "/v1/r2/put"],
      ["POST", "/v1/r2/state"],
      ["GET", "/v1/r2/mine"],
      ["POST", "/v1/r2/docs/read"],
    ] as const) {
      expect([path, (await call(db, method, path, MEMBER, {}, { p: "phone-000A" })).status]).toEqual([path, 401]);
      expect([path, (await call(db, method, path, null, {}, { p: "phone-000A" })).status]).toEqual([path, 401]);
      // … and it must say which phone it is
      expect([path, (await call(db, method, path, TOKEN_A, {}, { p: "" })).status]).toEqual([path, 400]);
    }
  });

  it("a cancelled link: the token opens nothing any more, and everything sealed for it is gone", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1)] });
    await call(db, "POST", "/v1/r2/put", TOKEN_B, { recs: [rec(1)] });
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1)] });
    await call(db, "POST", "/v1/rep/revoke", OWNER, { repId: "A" });
    expect((await call(db, "GET", "/v1/r2/pull", TOKEN_A)).json.code).toBe("revoked");
    expect((await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1)] })).json.code).toBe("revoked");
    expect((await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1)] })).json.code).toBe("no_token");
    const left = (t: string) => db.raw.prepare(`SELECT rep_id FROM ${t}`).all().map((r) => r.rep_id);
    expect([left("rep_up"), left("rep_down"), left("rep_state")]).toEqual([["B"], [], ["B"]]);
  });

  it("the same token registered again keeps everything; another one starts empty", async () => {
    const db = await team();
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1)] });
    const count = () => db.raw.prepare("SELECT COUNT(*) AS n FROM rep_up").all()[0]!.n;
    await call(db, "POST", "/v1/rep/token", OWNER, { repId: "A", tokenHash: await sha256Hex(TOKEN_A) });
    expect(count()).toBe(1);
    await call(db, "POST", "/v1/rep/token", OWNER, { repId: "A", tokenHash: await sha256Hex("c".repeat(64)) });
    expect(count()).toBe(0);
    // the phone with the old one is told so - not «unauthorized», which an older server answers to these addresses
    expect((await call(db, "GET", "/v1/r2/pull", TOKEN_A)).json.code).toBe("replaced");
    expect((await call(db, "GET", "/v1/rep/me", TOKEN_A)).json.code).toBe("unauthorized");
  });
});

describe("the one-time code", () => {
  const ID = "1".repeat(64);
  it("works once: the first phone takes it, the same phone may ask again, another one is refused", async () => {
    const db = await team();
    expect((await call(db, "POST", "/v1/r2/pair", MEMBER, { id: ID, repId: "A", data: "sealed-invite", ms: 3_600_000 })).status).toBe(200);
    const take = (phone: string, now = T0) => call(db, "POST", "/v1/pair", null, { id: ID, phone }, {}, now);
    expect((await take("phone-0001")).json).toMatchObject({ ok: true, data: "sealed-invite" });
    expect((await take("phone-0001")).status).toBe(200);
    expect((await take("phone-0002")).json.code).toBe("pair_taken");
    expect((await call(db, "GET", "/v1/r2/pair", MEMBER, null, { repId: "A" })).json).toMatchObject({ pair: { takenAt: T0.toISOString() } });
    expect((await take("phone-0001", later(3_600_001))).json.code).toBe("pair_expired");
  });
  it("the phone that opens it is his only phone from then on: the one before is told so and gets nothing", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1)] });
    const pull = (p: string) => call(db, "GET", "/v1/r2/pull", TOKEN_A, null, { after: "0", got: "1", p });
    // the first phone that speaks with his token is his
    expect((await pull("phone-000A")).status).toBe(200);
    expect((await pull("phone-0002")).json.code).toBe("other_phone");
    // the first version's routes know it too (an old app names no phone)
    expect((await call(db, "GET", "/v1/rep/me", TOKEN_A, null, { p: "" })).json.code).toBe("other_phone");
    expect((await call(db, "GET", "/v1/rep/me", TOKEN_A)).status).toBe(200);
    // his new phone opens a code: it starts from nothing, the old one stops
    await call(db, "POST", "/v1/r2/pair", MEMBER, { id: ID, repId: "A", data: "sealed-invite" });
    expect((await call(db, "POST", "/v1/pair", null, { id: ID, phone: "phone-0002" })).status).toBe(200);
    const of = async () => ((await call(db, "GET", "/v1/r2/reps", MEMBER)).json as { reps: Record<string, unknown>[] }).reps.find((r) => r.repId === "A")!;
    expect(await of()).toMatchObject({ phone: "phone-0002", got: 0, v: 2 });
    expect((await pull("phone-000A")).json.code).toBe("other_phone");
    expect((await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1)] })).json.code).toBe("other_phone");
    expect((await call(db, "POST", "/v1/r2/docs/read", TOKEN_A, { list: [{ col: "r/A/chat" }] })).json.code).toBe("other_phone");
    expect((await pull("phone-0002")).json).toMatchObject({ ok: true, rows: [{ k: key(1) }] });
  });
  it("a newer code closes the one before; an unknown one says so", async () => {
    const db = await team();
    await call(db, "POST", "/v1/r2/pair", MEMBER, { id: ID, repId: "A", data: "one" });
    await call(db, "POST", "/v1/r2/pair", MEMBER, { id: "2".repeat(64), repId: "A", data: "two" });
    expect((await call(db, "POST", "/v1/pair", null, { id: ID, phone: "phone-0001" })).json.code).toBe("no_pair");
    expect((await call(db, "POST", "/v1/pair", null, { id: "2".repeat(64), phone: "phone-0001" })).json).toMatchObject({ data: "two" });
    expect((await call(db, "POST", "/v1/pair", null, { id: "x", phone: "phone-0001" })).status).toBe(400);
    // a rep without a link can't be paired
    expect((await call(db, "POST", "/v1/r2/pair", MEMBER, { id: "3".repeat(64), repId: "Z", data: "x" })).json.code).toBe("no_token");
  });
});

describe("only a phone in step with the team works for the reps", () => {
  const push = (db: Db, by: string, id: string, at: string) => call(db, "POST", "/v1/push", MEMBER, { by, reads: 0, ops: [{ id: id.padEnd(64, "0"), at, d: false, iv: "iv", data: "sealed" }] });
  it("a change of another phone after my cursor: I am told «behind» and nothing is written; once I hold it, I write", async () => {
    const db = await team();
    await lease(db);
    const down = (team: number) => call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", team, recs: [rec(1)] });
    const waiting = (team: number) => call(db, "GET", "/v1/r2/waiting", MEMBER, null, { by: "p1", team: String(team) });
    // my own change does not make me behind: I have it
    await push(db, "p1", "a1", "2026-12-24T09:00:00.000Z");
    expect((await down(0)).json).toMatchObject({ ok: true, changed: 1 });
    // another phone writes something: whatever my clock says, I lack it
    await push(db, "p2", "b2", "2026-12-24T09:00:01.000Z");
    expect((await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", team: 1, recs: [rec(1, { h: key(7), data: "old copy" })] })).json.code).toBe("behind");
    expect((await waiting(1)).json.code).toBe("behind");
    expect(db.raw.prepare("SELECT data FROM rep_down").all()).toEqual([{ data: "sealed-1" }]);
    expect((await waiting(2)).status).toBe(200);
    expect((await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", team: 2, recs: [rec(1, { h: key(7), data: "newer" })] })).json).toMatchObject({ ok: true, changed: 1 });
    // a phone that says nothing about its place is taken as holding nothing
    expect((await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(2)] })).json.code).toBe("behind");
  });
});

describe("an older app never writes over a newer one", () => {
  const ask = async (db: Db, by: string, v: number, ms: number) => (await call(db, "POST", "/v1/r2/lease", MEMBER, { by, ms: 60_000, v }, {}, later(ms))).json;
  it("a phone not updated yet waits while an updated one was seen in the last 3 days, then takes over", async () => {
    const db = await team();
    expect(await ask(db, "p1", 3, 0)).toMatchObject({ mine: true });
    // free again (the round ended): the older app is told it is older, the same version may take it
    await call(db, "POST", "/v1/r2/lease", MEMBER, { by: "p1", free: true }, {}, later(1_000));
    expect(await ask(db, "p2", 2, 2_000)).toMatchObject({ mine: false, older: true });
    expect(await ask(db, "p3", 3, 3_000)).toMatchObject({ mine: true, holder: "p3" });
    // someone else's turn is not «older»
    const busy = await ask(db, "p1", 4, 4_000);
    expect(busy).toMatchObject({ mine: false, holder: "p3" });
    expect(busy).not.toHaveProperty("older");
    // no updated phone for more than 3 days: the older one does the work
    expect(await ask(db, "p2", 2, 3 * 86_400_000 + 10_000)).toMatchObject({ mine: true, holder: "p2" });
  });
});

describe("the hints on the team's own request", () => {
  it("a new record of a rep, a document and an old-version message each move their number", async () => {
    const db = await team();
    const x = async () => ((await call(db, "GET", "/v1/pull", MEMBER, null, { after: "0" })).json as { x: { u: number; w: number; d: number; b: number } }).x;
    expect(await x()).toEqual({ u: 0, w: 0, d: 0, b: 0 });
    await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: [rec(1)] });
    await call(db, "POST", "/v1/r2/docs/write", TOKEN_A, { by: "A", ops: [{ op: "put", col: "r/A/flags", id: "f1", f: { sealed: "s" } }] });
    await call(db, "POST", "/v1/rep/send", TOKEN_A, { msgs: [{ id: "msg-00000001", kind: "devices", at: T0.toISOString(), iv: "i", data: "d" }] });
    await lease(db);
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1), rec(2)] });
    expect(await x()).toEqual({ u: 1, w: 2, d: 1, b: 1 });
  });
  it("what every rep was given, after a number: names and hashes only, and only what moved", async () => {
    const db = await team();
    await lease(db);
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1), rec(2)] });
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "B", recs: [rec(3)] });
    const log = async (after: number) => (await call(db, "GET", "/v1/r2/digest", MEMBER, null, { after: String(after) })).json as unknown as { rows: (Rows[number] & { repId: string })[]; seq: number; more: boolean };
    const all = await log(0);
    expect([all.rows.map((r) => [r.repId, r.k]), all.seq, all.more]).toEqual([[["A", key(1)], ["A", key(2)], ["B", key(3)]], 3, false]);
    expect(JSON.stringify(all)).not.toContain("sealed-");
    await call(db, "POST", "/v1/r2/down", MEMBER, { by: "p1", repId: "A", recs: [rec(1, { d: true, h: key(9), data: "" })] });
    // with the time it was written: a phone that never looked again knows whether its own data is newer
    expect((await log(3)).rows).toEqual([{ repId: "A", k: key(1), kind: "dev", h: key(9), d: true, seq: 4, t: Math.floor(T0.getTime() / 1000) }]);
    expect((await log(4)).rows).toEqual([]);
    expect(await log(50)).toMatchObject({ reset: true, seq: 0 });
    // a cancelled rep is no one's work any more
    await call(db, "POST", "/v1/rep/revoke", OWNER, { repId: "B" });
    expect((await log(0)).rows.map((r) => r.repId)).toEqual(["A", "A"]);
  });
  it("the reads stay small: one pull of a team phone with nothing new reads a few rows, not the tables", async () => {
    const db = await team();
    for (let i = 0; i < 6; i++) await call(db, "POST", "/v1/r2/put", TOKEN_A, { recs: Array.from({ length: 50 }, (_, j) => rec(i * 50 + j)) });
    const plan = (sql: string) => db.raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => String(r.detail)).join(" | ");
    expect(plan("SELECT rep_id FROM rep_up WHERE seq > 5 ORDER BY seq LIMIT 10")).toContain("rep_up_seq");
    expect(plan("SELECT k FROM rep_down WHERE rep_id = 'A' AND seq > 5 ORDER BY seq LIMIT 10")).toContain("rep_down_seq (rep_id=? AND seq>?)");
    expect(plan("SELECT d.k FROM rep_tokens t CROSS JOIN rep_down d ON d.rep_id = t.rep_id AND d.seq > 5 WHERE t.revoked = 0 ORDER BY d.seq LIMIT 10")).toContain("rep_down_seq (rep_id=? AND seq>?)");
    expect(plan("SELECT seq FROM records WHERE seq > 5 AND by <> 'x' ORDER BY seq LIMIT 1")).toContain("seq>?");
    expect(plan("SELECT k FROM rep_up INDEXED BY rep_up_wait WHERE wait = 1 ORDER BY seq LIMIT 10")).toContain("rep_up_wait");
    expect(plan("SELECT rep_id, COUNT(*) AS n FROM rep_up INDEXED BY rep_up_wait WHERE wait = 1 GROUP BY rep_id")).toContain("rep_up_wait");
    expect(plan("SELECT t.rep_id, (SELECT MAX(seq) FROM rep_down d WHERE d.rep_id = t.rep_id) AS m FROM rep_tokens t")).toContain("rep_down_seq (rep_id=?)");
    expect(plan("SELECT d.col FROM json_each('[]') j JOIN docs d ON d.col = json_extract(j.value, '$.col') AND d.seq > json_extract(j.value, '$.seq')")).toContain("docs_col_seq (col=? AND seq>?)");
  });
});
