/**
 * 🔗 The reps' link, second version (his Dec 24 2026 decision: «إصلاح شامل لمزامنات المندوبين لتكون دقيقة وبدون البوت»).
 *
 * The first version was a box of MESSAGES: one failing message stopped the rest, a phone that closed midway started over, a team phone
 * that was behind could write an old snapshot over a new one, and nobody could say whether both phones held the same devices. Here
 * nothing is a message: every device (and its session, and every setting) is ONE RECORD that is simply replaced when it changes -
 *   - `rep_up`: what the rep's phone holds (his devices, their sessions, his list, his renewal requests);
 *   - `rep_down`: what the operator gives him (his devices, sessions he lacks, settings, his read-only accounts snapshot).
 * A record carries a keyed hash of its content (`h`), so either phone compares what it has with what the server has, record by record,
 * and sends exactly what is missing. The team marks a rep's record handled (`done_h`) with a sealed answer (installed / refused + why):
 * the rep's phone sees the receipt, and no other team phone applies it again.
 *
 * Rules held HERE, whatever the phones do:
 *  - a rep's token writes only his own `rep_up` and reads only his own `rep_down`; the only kinds he may send are UP_KINDS - none is money;
 *  - only the team phone that holds the lease writes `rep_down` or marks a record handled (one hand at a time);
 *  - and only while it holds every change of the other team phones: a phone that is behind is told so (`behind`) and writes nothing -
 *    an old copy never goes over a newer one;
 *  - a pairing code works once, on one phone, for a limited time - and that phone is then his only one (core.ts `repOfToken`);
 *  - a new or cancelled token empties everything that was sealed for the old one.
 * The server never holds a key: `k`, `h` are keyed hashes and `data` is sealed on the phones.
 */

import { dayOf, err, isHex64, isMemberId, isPhone, isRepId, MAX_BODY_CHARS, MAX_DATA_CHARS, pageOf, res, seqOf, takeSeqs, usageStmt, type Db, type Req, type Res, type Stmt } from "./base";

/** From a rep: his device, a Starlink session, the list of what his phone holds, a renewal request. Money has no kind here. */
export const UP_KINDS = ["dev", "ses", "lst", "ren"] as const;
/** The kinds ONE team phone handles for all (a session is taken by every phone, the list only read; a removed record asks nothing). */
export const HANDLED_KINDS = ["dev", "ren"] as const;
/** To a rep: the list of his devices, a device, a session he lacks, a settings record, his read-only accounts snapshot. */
export const DOWN_KINDS = ["idx", "dev", "ses", "set", "inb"] as const;

export const LINK_MAX_RECS = 50;
/** A rep's phone writes at most this many records a day (283 devices + their sessions, several times over). */
export const LINK_MAX_PER_DAY = 5_000;
export const LINK_PAGE = 200;
/** One answer must reach the phone within its 60 seconds on a weak line too (2.5 KB a second): many small pages, never a big one that is cut
 * every time and holds back everything behind it. */
export const LINK_PAGE_CHARS = 150_000;
/** Names and hashes only: many fit in one answer. */
export const LINK_DIGEST_PAGE = 2_000;
export const LINK_LEASE_MAX_MS = 10 * 60_000;
/** A newer app version seen this recently keeps an older one from writing for the reps. */
export const LINK_OLD_APP_MS = 3 * 86_400_000;
export const PAIR_MAX_MS = 72 * 3_600_000;
export const PAIR_MAX_DATA = 4_000;
/** «آخر اتصال» is written at most this often (a write per round would eat the free plan). */
export const SEEN_EVERY_MS = 3 * 60_000;

const isKey = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);
const num = (v: unknown) => Math.max(0, Math.floor(Number(v ?? 0)) || 0);
/** When a record was written, in seconds (a phone compares it with the time its own data changed). */
const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000) || 0;
/** `only` / `skip` of one kind («» = every kind). */
const kindIn = (v: unknown, kinds: readonly string[]) => (typeof v === "string" && kinds.includes(v) ? v : "");

interface Rec {
  k: string;
  kind: string;
  h: string;
  d: boolean;
  data: string;
}

/** The records of one request, checked. A string = why it is refused. */
function parseRecs(body: unknown, kinds: readonly string[]): Rec[] | { code: string; message: string } {
  const list = ((body ?? {}) as { recs?: unknown }).recs;
  if (!Array.isArray(list) || list.length === 0) return { code: "bad_request", message: "recs is not a list" };
  if (list.length > LINK_MAX_RECS) return { code: "bad_request", message: `more than ${LINK_MAX_RECS} records in one request` };
  const out: Rec[] = [];
  const seen = new Set<string>();
  for (const raw of list as Record<string, unknown>[]) {
    const { k, kind, h, d, data } = raw ?? {};
    if (!isKey(k) || seen.has(k)) return { code: "bad_request", message: "a record key is not valid or is repeated" };
    seen.add(k);
    if (typeof kind !== "string" || !kinds.includes(kind)) return { code: "bad_kind", message: "this kind of record is not allowed" };
    if (!isKey(h)) return { code: "bad_request", message: "a record hash is not valid" };
    const gone = d === true;
    if (typeof data !== "string" || data.length > MAX_DATA_CHARS || (!gone && data.length === 0)) return { code: "bad_request", message: "a sealed record is missing or too big" };
    out.push({ k, kind, h, d: gone, data: gone ? "" : data });
  }
  return out;
}

// ---------------------------------------------------------------- the rep's phone

/** The routes a rep's own token opens (everything else asks for the team's secret). */
export const REP_LINK_PATHS: ReadonlySet<string> = new Set(["/v1/r2/pull", "/v1/r2/put", "/v1/r2/state", "/v1/r2/mine", "/v1/r2/docs/read", "/v1/r2/docs/write"]);

/** What the rep's own token may do: send his records, read what is his, say how his phone is doing. `query.p` = his phone (checked). */
export async function repLinkRoutes(db: Db, path: string, req: Req, now: Date, repId: string): Promise<Res> {
  const at = now.toISOString();
  const phone = String(req.query.p);
  const day = `${dayOf(now)}/2`;

  if (path === "/v1/r2/pull" && req.method === "GET") {
    const after = num(req.query.after);
    const got = req.query.got === undefined ? null : num(req.query.got);
    const top = await seqOf(db, "down");
    // the server knows less than this phone remembers (the database was made anew): it starts from the first record
    if (after > top) return res(200, { ok: true, reset: true, rows: [], seq: 0, more: false });
    // `only` / `skip`: the sessions come apart, after everything else (and the background page can't reach the browsers at all)
    const only = kindIn(req.query.only, DOWN_KINDS);
    const skip = kindIn(req.query.skip, DOWN_KINDS);
    const rows = (
      await db
        .prepare("SELECT k, kind, seq, h, at, d, CASE WHEN kind = ?4 THEN '' ELSE data END AS data FROM rep_down WHERE rep_id = ?1 AND seq > ?2 AND (?3 = '' OR kind = ?3) ORDER BY seq LIMIT ?5")
        .bind(repId, after, only, skip, LINK_PAGE + 1)
        .all<{ k: string; kind: string; seq: number; h: string; at: string; d: number; data: string }>()
    ).results;
    const { page, more } = pageOf(rows, LINK_PAGE, LINK_PAGE_CHARS, (r) => r.data.length);
    // the last record left out of this answer: his phone asks for that kind only when there is one
    const left = skip === "" ? 0 : page.reduce((last, r) => (r.kind === skip ? r.seq : last), 0);
    await seen(db, repId, phone, now, got);
    return res(200, {
      ok: true,
      rows: page.filter((r) => skip === "" || r.kind !== skip).map((r) => ({ ...r, d: r.d === 1 })),
      // everything before this number was looked at - another rep's records never make him look again
      seq: more ? page[page.length - 1]!.seq : Math.max(top, after),
      more,
      ...(left > 0 ? { left } : {}),
      docs: await seqOf(db, `docs:${repId}`),
    });
  }

  if (path === "/v1/r2/put" && req.method === "POST") {
    if ((req.size ?? 0) > MAX_BODY_CHARS) return err(413, "too_big", "the request is too big");
    const recs = parseRecs(req.body, UP_KINDS);
    if (!Array.isArray(recs)) return err(400, recs.code, recs.message);
    const today = (await db.prepare("SELECT n FROM rep_day WHERE rep_id = ?1 AND day = ?2").bind(repId, day).first<{ n: number }>())?.n ?? 0;
    if (today + recs.length > LINK_MAX_PER_DAY) return err(429, "day_limit", "too many records today from this phone");
    const out = await db.batch([
      takeSeqs(db, "up", recs.length),
      ...recs.map((r, i) =>
        db
          .prepare(
            `INSERT INTO rep_up (rep_id, k, kind, seq, h, at, d, data, wait) VALUES (?1, ?2, ?3, (SELECT n FROM seqs WHERE name = 'up') - ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(rep_id, k) DO UPDATE SET kind = excluded.kind, seq = excluded.seq, h = excluded.h, at = excluded.at, d = excluded.d, data = excluded.data, wait = excluded.wait
             WHERE rep_up.h <> excluded.h OR rep_up.d <> excluded.d`,
          )
          .bind(repId, r.k, r.kind, recs.length - 1 - i, r.h, at, r.d ? 1 : 0, r.data, !r.d && (HANDLED_KINDS as readonly string[]).includes(r.kind) ? 1 : 0),
      ),
      db.prepare("INSERT INTO rep_day (rep_id, day, n) VALUES (?1, ?2, ?3) ON CONFLICT(rep_id, day) DO UPDATE SET n = n + excluded.n").bind(repId, day, recs.length),
      usageStmt(db, now, recs.length * 2 + 4),
    ]);
    await seen(db, repId, phone, now, null);
    return res(200, { ok: true, changed: recs.filter((_, i) => (out[i + 1]?.meta.changes ?? 0) > 0).length, left: LINK_MAX_PER_DAY - today - recs.length });
  }

  if (path === "/v1/r2/state" && req.method === "POST") {
    const data = ((req.body ?? {}) as { data?: unknown }).data;
    if (typeof data !== "string" || data.length === 0 || data.length > 20_000) return err(400, "bad_request", "data is not valid");
    await db.batch([
      db
        .prepare(
          `INSERT INTO rep_state (rep_id, v, phone, seen, got, data, at) VALUES (?1, 2, ?2, ?3, 0, ?4, ?3)
           ON CONFLICT(rep_id) DO UPDATE SET v = 2, phone = excluded.phone, seen = excluded.seen, data = excluded.data, at = excluded.at`,
        )
        .bind(repId, phone, at, data),
      usageStmt(db, now, 3),
    ]);
    return res(200, { ok: true });
  }

  if (path === "/v1/r2/mine" && req.method === "GET") {
    // what the server holds from him (with the team's receipts) and for him - keys and hashes only, no content
    const up = (await db.prepare("SELECT k, kind, h, d, CASE WHEN done_h = h THEN 1 ELSE 0 END AS done, CASE WHEN done_h = h THEN note END AS note FROM rep_up WHERE rep_id = ?1").bind(repId).all<{ k: string; kind: string; h: string; d: number; done: number; note: string | null }>())
      .results;
    const down = (await db.prepare("SELECT k, kind, h, d, seq FROM rep_down WHERE rep_id = ?1").bind(repId).all<{ k: string; kind: string; h: string; d: number; seq: number }>()).results;
    await seen(db, repId, phone, now, null);
    return res(200, {
      ok: true,
      up: up.map((r) => ({ k: r.k, kind: r.kind, h: r.h, d: r.d === 1, done: r.done === 1, ...(r.note ? { note: r.note } : {}) })),
      down: down.map((r) => ({ k: r.k, kind: r.kind, h: r.h, d: r.d === 1, seq: r.seq })),
    });
  }

  return err(404, "not_found", "unknown path");
}

/** «آخر اتصال من هاتفه» (at most every 3 minutes), and how far his phone applied what was given to him (when it moved). The first phone
 * that speaks here is his phone. */
async function seen(db: Db, repId: string, phone: string, now: Date, got: number | null): Promise<void> {
  const row = await db.prepare("SELECT seen, got, phone FROM rep_state WHERE rep_id = ?1").bind(repId).first<{ seen: string | null; got: number; phone: string | null }>();
  const fresh = row?.seen && now.getTime() - Date.parse(row.seen) < SEEN_EVERY_MS;
  if (row && row.phone && fresh && (got === null || got === row.got)) return;
  await db
    .prepare(
      `INSERT INTO rep_state (rep_id, v, phone, seen, got) VALUES (?1, 2, ?5, ?2, ?3)
       ON CONFLICT(rep_id) DO UPDATE SET v = 2, phone = excluded.phone, seen = excluded.seen, got = CASE WHEN ?4 = 1 THEN excluded.got ELSE rep_state.got END`,
    )
    .bind(repId, now.toISOString(), got ?? 0, got === null ? 0 : 1, phone)
    .run();
}

// ---------------------------------------------------------------- the team's phones

/** Whether this team phone holds the lease now (only it writes for the reps). */
async function holdsLease(db: Db, name: string, by: string, now: Date): Promise<boolean> {
  const row = await db.prepare("SELECT holder, until FROM lease WHERE name = ?1").bind(name).first<{ holder: string; until: string }>();
  return Boolean(row && row.holder === by && row.until > now.toISOString());
}

/**
 * 🧭 Does this phone lack a change of another team phone? `team` = the last number of the team's records it holds (its own writes
 * don't count - it has them). Judged here, by the numbers: a clock or a slow network can't make an old copy look new.
 */
async function isBehind(db: Db, by: string, team: unknown): Promise<boolean> {
  return Boolean(await db.prepare("SELECT seq FROM records WHERE seq > ?1 AND by <> ?2 ORDER BY seq LIMIT 1").bind(num(team), by).first<{ seq: number }>());
}
const BEHIND = () => err(409, "behind", "this phone lacks newer changes of the team - it reads them first");

export async function teamLinkRoutes(db: Db, path: string, req: Req, now: Date): Promise<Res> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const at = now.toISOString();

  if (path === "/v1/r2/lease" && req.method === "POST") {
    if (!isMemberId(body.by)) return err(400, "bad_request", "by (the member id) is missing");
    const ms = Math.max(30_000, Math.min(LINK_LEASE_MAX_MS, num(body.ms) || 300_000));
    if (body.free === true) {
      // the row stays (it remembers the newest app version seen) - it is only free again
      await db.prepare("UPDATE lease SET until = ?2 WHERE name = 'reps' AND holder = ?1 AND until > ?2").bind(body.by, at).run();
      return res(200, { ok: true, mine: false });
    }
    // `v`: how this app builds what a rep gets. A phone not updated yet would write its older shape over the newer one, and the updated
    // phone would write it back, for ever - so it waits, unless no newer app was seen for 3 days
    const v = num(body.v);
    const until = new Date(now.getTime() + ms).toISOString();
    const got = await db
      .prepare(
        `INSERT INTO lease (name, holder, until, v, v_at) VALUES ('reps', ?1, ?2, ?4, ?3)
         ON CONFLICT(name) DO UPDATE SET holder = excluded.holder, until = excluded.until, v = excluded.v, v_at = excluded.v_at
         WHERE (lease.holder = excluded.holder OR lease.until <= ?3) AND (excluded.v >= lease.v OR lease.v_at <= ?5)`,
      )
      .bind(body.by, until, at, v, new Date(now.getTime() - LINK_OLD_APP_MS).toISOString())
      .run();
    if ((got.meta.changes ?? 0) > 0) return res(200, { ok: true, mine: true, holder: body.by, until });
    const row = await db.prepare("SELECT holder, until, v FROM lease WHERE name = 'reps'").first<{ holder: string; until: string; v: number }>();
    return res(200, { ok: true, mine: false, holder: row?.holder ?? "", until: row?.until ?? "", ...(row && row.v > v ? { older: true } : {}) });
  }

  if (path === "/v1/r2/up" && req.method === "GET") {
    const after = num(req.query.after);
    const top = await seqOf(db, "up");
    if (after > top) return res(200, { ok: true, reset: true, rows: [], seq: 0, more: false });
    const only = kindIn(req.query.only, UP_KINDS);
    const skip = kindIn(req.query.skip, UP_KINDS);
    // `repId`: one rep's alone (his link reached this phone after the others' records were read)
    const one = isRepId(req.query.repId) ? req.query.repId : "";
    const rows = (
      await db
        // a record the team already handled goes without its content (only its mark) - except a session: every phone takes it
        .prepare(
          `SELECT rep_id, k, kind, seq, h, at, d, CASE WHEN done_h = h THEN 1 ELSE 0 END AS done, CASE WHEN done_h = h AND kind IN ('dev', 'ren') THEN '' ELSE data END AS data
           FROM rep_up WHERE ${one ? "rep_id = ?5 AND" : ""} seq > ?1 AND (?2 = '' OR kind = ?2) AND (?3 = '' OR kind <> ?3) ORDER BY seq LIMIT ?4`,
        )
        .bind(after, only, skip, LINK_PAGE + 1, ...(one ? [one] : []))
        .all<{ rep_id: string; k: string; kind: string; seq: number; h: string; at: string; d: number; done: number; data: string }>()
    ).results;
    const { page, more } = pageOf(rows, LINK_PAGE, LINK_PAGE_CHARS, (r) => r.data.length);
    return res(200, {
      ok: true,
      rows: page.map((r) => ({ repId: r.rep_id, k: r.k, kind: r.kind, seq: r.seq, h: r.h, at: r.at, d: r.d === 1, done: r.done === 1, data: r.data })),
      seq: more ? page[page.length - 1]!.seq : Math.max(top, after),
      more,
    });
  }

  if (path === "/v1/r2/waiting" && req.method === "GET") {
    // what the lease holder has to handle now, whatever its cursor is: a phone that took the lease over continues from here
    if (!isMemberId(req.query.by)) return err(400, "bad_request", "by (the member id) is missing");
    if (await isBehind(db, req.query.by, req.query.team)) return BEHIND();
    // `reps`: the ones whose link this phone holds - what waits for another phone must not fill its page
    // `after`: the pages after the first one (what this phone took and did not answer yet still waits here)
    const reps = typeof req.query.reps === "string" ? req.query.reps.split(",").filter(isRepId).join(",") : "";
    const rows = (
      await db
        .prepare("SELECT rep_id, k, kind, seq, h, at, d, data FROM rep_up INDEXED BY rep_up_wait WHERE wait = 1 AND seq > ?3 AND (?2 = '' OR instr(',' || ?2 || ',', ',' || rep_id || ',') > 0) ORDER BY seq LIMIT ?1")
        .bind(LINK_PAGE + 1, reps, num(req.query.after))
        .all<{ rep_id: string; k: string; kind: string; seq: number; h: string; at: string; d: number; data: string }>()
    ).results;
    const { page, more } = pageOf(rows, LINK_PAGE, LINK_PAGE_CHARS, (r) => r.data.length);
    return res(200, { ok: true, rows: page.map((r) => ({ repId: r.rep_id, k: r.k, kind: r.kind, seq: r.seq, h: r.h, at: r.at, d: r.d === 1, done: false, data: r.data })), more });
  }

  if (path === "/v1/r2/done" && req.method === "POST") {
    if (!isMemberId(body.by)) return err(400, "bad_request", "by (the member id) is missing");
    const items = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]).slice(0, LINK_PAGE) : [];
    const clean = items.filter((i) => isRepId(i?.repId) && isKey(i.k) && isKey(i.h) && (i.note === undefined || (typeof i.note === "string" && i.note.length <= 4_000)));
    if (clean.length === 0 || clean.length !== items.length) return err(400, "bad_request", "items are not valid");
    if (!(await holdsLease(db, "reps", body.by, now))) return err(409, "no_lease", "another phone of the team is doing this now");
    let done = 0;
    for (let i = 0; i < clean.length; i += 80) {
      const part = clean.slice(i, i + 80);
      const out = await db.batch([
        ...part.map((x) =>
          db
            // the version that was handled: a newer one that arrived meanwhile stays waiting
            .prepare("UPDATE rep_up SET done_h = ?3, done_at = ?4, done_by = ?5, note = ?6, wait = 0 WHERE rep_id = ?1 AND k = ?2 AND h = ?3")
            .bind(x.repId, x.k, x.h, at, body.by, x.note ?? null),
        ),
        usageStmt(db, now, part.length + 1),
      ]);
      done += part.filter((_, j) => (out[j]?.meta.changes ?? 0) > 0).length;
    }
    return res(200, { ok: true, done });
  }

  if (path === "/v1/r2/down" && req.method === "POST") {
    if ((req.size ?? 0) > MAX_BODY_CHARS) return err(413, "too_big", "the request is too big");
    if (!isMemberId(body.by) || !isRepId(body.repId)) return err(400, "bad_request", "by or repId is not valid");
    // `touch`: records his phone says it lacks though the server has them - given a new number, so his next round reads them again
    const touch = Array.isArray(body.touch) ? (body.touch as unknown[]).filter(isKey).slice(0, 80) : [];
    const recs = Array.isArray(body.recs) && body.recs.length === 0 ? [] : body.recs === undefined ? [] : parseRecs(body, DOWN_KINDS);
    if (!Array.isArray(recs)) return err(400, recs.code, recs.message);
    if (recs.length === 0 && touch.length === 0) return err(400, "bad_request", "nothing to write");
    if (!(await holdsLease(db, "reps", body.by, now))) return err(409, "no_lease", "another phone of the team is doing this now");
    if (await isBehind(db, body.by, body.team)) return BEHIND();
    const token = await db.prepare("SELECT revoked FROM rep_tokens WHERE rep_id = ?1").bind(body.repId).first<{ revoked: number }>();
    if (!token || token.revoked === 1) return err(404, "no_token", "this rep has no active link");
    const n = recs.length + touch.length;
    const out = await db.batch([
      takeSeqs(db, "down", n),
      ...recs.map((r, i) =>
        db
          .prepare(
            `INSERT INTO rep_down (rep_id, k, kind, seq, h, at, by, d, data) VALUES (?1, ?2, ?3, (SELECT n FROM seqs WHERE name = 'down') - ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(rep_id, k) DO UPDATE SET kind = excluded.kind, seq = excluded.seq, h = excluded.h, at = excluded.at, by = excluded.by, d = excluded.d, data = excluded.data
             WHERE rep_down.h <> excluded.h OR rep_down.d <> excluded.d`,
          )
          .bind(body.repId, r.k, r.kind, n - 1 - i, r.h, at, body.by, r.d ? 1 : 0, r.data),
      ),
      ...touch.map((k, i) =>
        db.prepare("UPDATE rep_down SET seq = (SELECT n FROM seqs WHERE name = 'down') - ?3, at = ?4 WHERE rep_id = ?1 AND k = ?2").bind(body.repId, k, touch.length - 1 - i, at),
      ),
      usageStmt(db, now, n * 2 + 3),
    ]);
    return res(200, { ok: true, changed: recs.filter((_, i) => (out[i + 1]?.meta.changes ?? 0) > 0).length, seq: await seqOf(db, "down") });
  }

  if (path === "/v1/r2/digest" && req.method === "GET" && req.query.repId === undefined) {
    // what every linked rep was given after `after`: names and hashes only (each phone keeps the list, and reads only what moved)
    const after = num(req.query.after);
    const top = await seqOf(db, "down");
    if (after > top) return res(200, { ok: true, reset: true, rows: [], seq: 0, more: false });
    const rows = (
      await db
        .prepare(
          "SELECT d.rep_id, d.k, d.kind, d.h, d.d, d.seq, d.at FROM rep_tokens t CROSS JOIN rep_down d ON d.rep_id = t.rep_id AND d.seq > ?1 WHERE t.revoked = 0 ORDER BY d.seq LIMIT ?2",
        )
        .bind(after, LINK_DIGEST_PAGE + 1)
        .all<{ rep_id: string; k: string; kind: string; h: string; d: number; seq: number; at: string }>()
    ).results;
    const more = rows.length > LINK_DIGEST_PAGE;
    const page = rows.slice(0, LINK_DIGEST_PAGE);
    return res(200, {
      ok: true,
      rows: page.map((r) => ({ repId: r.rep_id, k: r.k, kind: r.kind, h: r.h, d: r.d === 1, seq: r.seq, t: seconds(r.at) })),
      seq: more ? page[page.length - 1]!.seq : Math.max(top, after),
      more,
    });
  }

  if (path === "/v1/r2/digest" && req.method === "GET") {
    if (!isRepId(req.query.repId)) return err(400, "bad_request", "repId is not valid");
    const down = (await db.prepare("SELECT k, kind, h, d, seq, at FROM rep_down WHERE rep_id = ?1").bind(req.query.repId).all<{ k: string; kind: string; h: string; d: number; seq: number; at: string }>()).results;
    const up =
      req.query.up === "1"
        ? (
            await db
              .prepare("SELECT k, kind, h, d, seq, at, CASE WHEN done_h = h THEN 1 ELSE 0 END AS done FROM rep_up WHERE rep_id = ?1")
              .bind(req.query.repId)
              .all<{ k: string; kind: string; h: string; d: number; seq: number; at: string; done: number }>()
          ).results
        : null;
    return res(200, {
      ok: true,
      down: down.map(({ at: written, ...r }) => ({ ...r, d: r.d === 1, t: seconds(written) })),
      ...(up ? { up: up.map((r) => ({ ...r, d: r.d === 1, done: r.done === 1 })) } : {}),
    });
  }

  if (path === "/v1/r2/rec" && req.method === "GET") {
    // one record of his with its content (the list his phone holds, a device the operator lost…)
    if (!isRepId(req.query.repId) || !isKey(req.query.k)) return err(400, "bad_request", "repId or k is not valid");
    const row = await db.prepare("SELECT k, kind, seq, h, at, d, data FROM rep_up WHERE rep_id = ?1 AND k = ?2").bind(req.query.repId, req.query.k).first<{ k: string; kind: string; seq: number; h: string; at: string; d: number; data: string }>();
    return res(200, { ok: true, row: row ? { ...row, repId: req.query.repId, d: row.d === 1 } : null });
  }

  if (path === "/v1/r2/reps" && req.method === "GET") {
    const tokens = (await db.prepare("SELECT rep_id, created, revoked, last_seen FROM rep_tokens").all<{ rep_id: string; created: string; revoked: number; last_seen: string | null }>()).results;
    const states = (await db.prepare("SELECT rep_id, v, phone, seen, got, data, at FROM rep_state").all<{ rep_id: string; v: number; phone: string | null; seen: string | null; got: number; data: string | null; at: string | null }>()).results;
    const waiting = (await db.prepare("SELECT rep_id, COUNT(*) AS n FROM rep_up INDEXED BY rep_up_wait WHERE wait = 1 GROUP BY rep_id").all<{ rep_id: string; n: number }>()).results;
    // the last record given to each, and when: one look-up per rep (a GROUP BY would read every record of every rep)
    const down = (
      await db
        .prepare("SELECT t.rep_id, d.seq AS m, d.at AS m_at FROM rep_tokens t LEFT JOIN rep_down d ON d.rep_id = t.rep_id AND d.seq = (SELECT MAX(x.seq) FROM rep_down x WHERE x.rep_id = t.rep_id)")
        .all<{ rep_id: string; m: number | null; m_at: string | null }>()
    ).results;
    const lease = await db.prepare("SELECT holder, until FROM lease WHERE name = 'reps'").first<{ holder: string; until: string }>();
    return res(200, {
      ok: true,
      reps: tokens.map((t) => {
        const s = states.find((x) => x.rep_id === t.rep_id);
        const last = down.find((x) => x.rep_id === t.rep_id);
        return {
          repId: t.rep_id,
          created: t.created,
          revoked: t.revoked === 1,
          v: s ? s.v : 1,
          seen: s?.seen ?? t.last_seen,
          phone: s?.phone ?? null,
          got: s?.got ?? 0,
          top: last?.m ?? 0,
          topAt: last?.m_at ?? null,
          state: s?.data ?? null,
          stateAt: s?.at ?? null,
          waiting: waiting.find((x) => x.rep_id === t.rep_id)?.n ?? 0,
        };
      }),
      ...(lease ? { lease } : {}),
    });
  }

  if (path === "/v1/r2/pair" && req.method === "POST") {
    if (!isHex64(body.id) || !isRepId(body.repId)) return err(400, "bad_request", "id or repId is not valid");
    if (typeof body.data !== "string" || body.data.length === 0 || body.data.length > PAIR_MAX_DATA) return err(400, "bad_request", "data is empty or too big");
    const token = await db.prepare("SELECT revoked FROM rep_tokens WHERE rep_id = ?1").bind(body.repId).first<{ revoked: number }>();
    if (!token || token.revoked === 1) return err(404, "no_token", "this rep has no active link");
    const exp = new Date(now.getTime() + Math.max(60_000, Math.min(PAIR_MAX_MS, num(body.ms) || PAIR_MAX_MS))).toISOString();
    // one open code per rep: a new one closes the one before (a message sent twice never leaves two open doors)
    await db.batch([
      db.prepare("DELETE FROM rep_pair WHERE rep_id = ?1 OR exp < ?2").bind(body.repId, at),
      db.prepare("INSERT INTO rep_pair (id, rep_id, data, exp) VALUES (?1, ?2, ?3, ?4)").bind(body.id, body.repId, body.data, exp),
    ]);
    return res(200, { ok: true, exp });
  }

  if (path === "/v1/r2/pair" && req.method === "GET") {
    if (!isRepId(req.query.repId)) return err(400, "bad_request", "repId is not valid");
    const row = await db.prepare("SELECT exp, taken_at FROM rep_pair WHERE rep_id = ?1").bind(req.query.repId).first<{ exp: string; taken_at: string | null }>();
    return res(200, { ok: true, pair: row ? { exp: row.exp, takenAt: row.taken_at } : null });
  }

  return err(404, "not_found", "unknown path");
}

/**
 * 🔗 The rep's phone opens his one-time code (no token yet - the code IS the secret; its hash names the row). The first phone takes it;
 * the same phone may read it again (its answer got lost on the way), any other phone is refused.
 */
export async function takePair(db: Db, req: Req, now: Date): Promise<Res> {
  const b = (req.body ?? {}) as { id?: unknown; phone?: unknown };
  if (!isHex64(b.id) || !isPhone(b.phone)) return err(400, "bad_request", "id or phone is not valid");
  const at = now.toISOString();
  const row = await db.prepare("SELECT rep_id, data, exp, phone FROM rep_pair WHERE id = ?1").bind(b.id).first<{ rep_id: string; data: string; exp: string; phone: string | null }>();
  if (!row) return err(404, "no_pair", "this code does not exist or was replaced by a newer one");
  if (row.exp < at) return err(410, "pair_expired", "this code is too old");
  const took = await db.prepare("UPDATE rep_pair SET phone = ?2, taken_at = COALESCE(taken_at, ?3) WHERE id = ?1 AND (phone IS NULL OR phone = ?2)").bind(b.id, b.phone, at).run();
  if ((took.meta.changes ?? 0) === 0) return err(410, "pair_taken", "this code was already used on another phone");
  // from here this is his phone: the one before (lost, sold, changed) is told so and gets nothing more
  await db
    .prepare(
      `INSERT INTO rep_state (rep_id, v, phone, seen, got) VALUES (?1, 2, ?2, ?3, 0)
       ON CONFLICT(rep_id) DO UPDATE SET v = 2, seen = excluded.seen, got = CASE WHEN rep_state.phone = excluded.phone THEN rep_state.got ELSE 0 END,
         data = CASE WHEN rep_state.phone = excluded.phone THEN rep_state.data END, phone = excluded.phone`,
    )
    .bind(row.rep_id, b.phone, at)
    .run();
  return res(200, { ok: true, data: row.data });
}

/** Another token (or none any more): everything sealed for the old one goes - nothing of it could be opened. `keepHash`: the token being
 * registered - the same one again keeps everything. */
export function forgetRep(db: Db, repId: string, keepHash?: string): Stmt[] {
  const other = "NOT EXISTS (SELECT 1 FROM rep_tokens WHERE rep_id = ?1 AND token_hash = ?2 AND revoked = 0)";
  return [
    ...["rep_up", "rep_down", "rep_state", "rep_pair"].map((table) => db.prepare(`DELETE FROM ${table} WHERE rep_id = ?1 AND ${other}`).bind(repId, keepHash ?? "")),
    // … and the documents between them (chat, calls, warnings): each phone keeps what it read
    db.prepare(`DELETE FROM docs WHERE col >= 'r/' || ?1 || '/' AND col < 'r/' || ?1 || '0' AND ${other}`).bind(repId, keepHash ?? ""),
  ];
}
