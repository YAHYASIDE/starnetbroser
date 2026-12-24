/**
 * ☁️ The team sync's server logic (his Dec 12 2026 choice: move the team's sync from Firebase to Cloudflare Workers + D1).
 * Pure over a tiny database interface (D1 in production, node:sqlite in the tests), so every rule is tested.
 *
 * What the server holds: one space (the team), and its records, each SEALED by the phones - an opaque id (a keyed hash),
 * the time of the change, which member sent it, a deleted flag, and the ciphertext. The encryption key never reaches
 * the server (his rule: it stays on the team's phones only).
 *
 * The rules of the move (his Dec 12 2026 decision):
 *  - the space starts in «seeding»: only the OWNER (YAHYA 1's secret) may write or read; the first upload comes from
 *    that phone only;
 *  - the owner «seals» the upload by sending how many live records it sent; the server counts its own - equal → the
 *    space is «open», different → it stays seeding and says both numbers;
 *  - only when open may the members (every other phone) read - each takes a clean copy;
 *  - a write older than the stored version of that record is refused (the sender is told, and reads the newer one);
 *  - `reset` (owner only, typed confirmation) empties the space and starts a new epoch - phones notice and rejoin.
 */

import { dayOf, err, isHex64, isPhone, isRepId, MAX_BODY_CHARS, MAX_DATA_CHARS, res, sameText, sha256Hex, type Db, type Req, type Res, type Stmt } from "./base";
import { docRoutes } from "./docs";
import { forgetRep, REP_LINK_PATHS, repLinkRoutes, takePair, teamLinkRoutes } from "./repLink";

export { MAX_BODY_CHARS, MAX_DATA_CHARS, sameText, sha256Hex, type Db, type Req, type Res, type Stmt } from "./base";

/** D1's free plan (his Nov 2026 check, verified Dec 12 2026): per day, rows read / rows written (enforced since Sep 1 2026). */
export const FREE_READS_PER_DAY = 5_000_000;
export const FREE_WRITES_PER_DAY = 100_000;
/** What one record write costs in rows written: the table row + the `seq` index (+ the usage row once per request). */
export const WRITES_PER_RECORD = 3;

export const MAX_OPS_PER_PUSH = 100;
export const PULL_PAGE = 500;
/** One page of `/v1/pull` when the phone does not say how much it wants (older apps) - and the most it may ask for. A phone asks for less
 * (`chars`): a page this big never gets through a slow line within a request's 60 seconds, and the phone stayed behind for good. */
export const PULL_CHARS = 1_500_000;
export const PULL_CHARS_MIN = 50_000;

/** 🤝 The reps' boxes (his Dec 20 2026 decision) - limits that keep one rep's phone from filling the free plan. */
export const REP_MAX_MSGS_PER_SEND = 20;
export const REP_MAX_PENDING = 300;
export const REP_MAX_PER_DAY = 600;
export const REP_CLAIM_MS = 10 * 60_000;
export const REP_KEEP_DAYS = 14;
/** «sessions» (Dec 21 2026): a device's Starlink session travels apart from its record - the operator's background page
 * (no access to the browsers) takes everything else and leaves these for the app (`/v1/rep/box?skip=sessions`). */
export const REP_UP_KINDS = ["devices", "gone", "renew", "sessions"] as const;
/** 🔑 «sessions» go to EVERY team phone (his Dec 22 2026 «كل هواتف الفريق»): a session lives in one phone's browser, so the first
 * phone that took it must not take it from the others. A phone's ack notes it in `rep_taken` (it never gets it again); the row goes
 * REP_SHARED_KEEP_MS after it was sent once some phone took it, and it no longer counts as waiting. */
export const REP_SHARED_KEEP_MS = 2 * 86_400_000;
export const REP_BOX_PAGE = 20;
export const REP_BOX_CHARS = 1_400_000;

export type SpaceState = "seeding" | "open";
export type Role = "owner" | "member";

interface SpaceRow {
  owner_hash: string;
  member_hash: string;
  state: SpaceState;
  epoch: number;
  created: string;
  opened_at: string | null;
  seed_count: number | null;
}

async function spaceRow(db: Db): Promise<SpaceRow | null> {
  return db.prepare("SELECT owner_hash, member_hash, state, epoch, created, opened_at, seed_count FROM space WHERE one = 1").first<SpaceRow>();
}

async function roleOf(space: SpaceRow, bearer: string | null): Promise<Role | null> {
  if (!bearer || bearer.length < 32 || bearer.length > 256) return null;
  const h = await sha256Hex(bearer);
  if (sameText(h, space.owner_hash)) return "owner";
  if (sameText(h, space.member_hash)) return "member";
  return null;
}

async function usageOf(db: Db, now: Date) {
  const row = await db.prepare("SELECT reads, writes, requests FROM usage WHERE day = ?1").bind(dayOf(now)).first<{ reads: number; writes: number; requests: number }>();
  return { day: dayOf(now), reads: row?.reads ?? 0, writes: row?.writes ?? 0, requests: row?.requests ?? 0, readLimit: FREE_READS_PER_DAY, writeLimit: FREE_WRITES_PER_DAY };
}

const countLive = async (db: Db) => (await db.prepare("SELECT COUNT(*) AS n FROM records WHERE d = 0").first<{ n: number }>())?.n ?? 0;
const maxSeq = async (db: Db) => (await db.prepare("SELECT COALESCE(MAX(seq), 0) AS m FROM records").first<{ m: number }>())?.m ?? 0;

/** 🔔 What else is new, told on the request every team phone makes anyway (every few seconds): the last number of the reps' records (`u`),
 * of what the team gives them (`w`), of the documents - chat, sessions, warnings (`d`) - and of the first version's boxes (`b`). A phone
 * asks for them only when they moved. */
async function hints(db: Db): Promise<{ u: number; w: number; d: number; b: number }> {
  const rows = (await db.prepare("SELECT name, n FROM seqs WHERE name IN ('up', 'down', 'docs') UNION ALL SELECT 'box', COALESCE(MAX(seq), 0) FROM rep_box").all<{ name: string; n: number }>()).results;
  const of = (name: string) => rows.find((r) => r.name === name)?.n ?? 0;
  return { u: of("up"), w: of("down"), d: of("docs"), b: of("box") };
}

interface PushOp {
  id: string;
  at: string;
  d: boolean;
  iv: string;
  data: string;
}

function parseOps(body: unknown): { ops: PushOp[]; by: string; reads: number } | string {
  const b = (body ?? {}) as { ops?: unknown; by?: unknown; reads?: unknown };
  if (!Array.isArray(b.ops)) return "ops is not a list";
  if (b.ops.length > MAX_OPS_PER_PUSH) return `more than ${MAX_OPS_PER_PUSH} changes in one request`;
  const by = typeof b.by === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.by) ? b.by : "";
  if (!by) return "by (the member id) is missing";
  const ops: PushOp[] = [];
  for (const raw of b.ops as Record<string, unknown>[]) {
    const { id, at, d, iv, data } = raw ?? {};
    if (!isHex64(id)) return "a record id is not 64 hex characters";
    if (typeof at !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(at)) return "a change time is not an ISO time";
    if (typeof iv !== "string" || iv.length > 64 || typeof data !== "string" || data.length > MAX_DATA_CHARS) return "a sealed record is missing or too big";
    ops.push({ id, at, d: d === true, iv, data });
  }
  const reads = typeof b.reads === "number" && Number.isFinite(b.reads) ? Math.max(0, Math.min(10_000_000, Math.floor(b.reads))) : 0;
  return { ops, by, reads };
}

/** Everything the app can ask. Never throws for a bad request - the answer says why. */
export async function handle(db: Db, req: Req, now: Date = new Date()): Promise<Res> {
  const path = req.path.replace(/\/+$/, "") || "/";
  if (path === "/" && req.method === "GET") {
    const space = await spaceRow(db);
    return res(200, { ok: true, app: "starnet-sync", v: 1, space: !!space });
  }

  // 🆕 the space is created once, by the first caller (the owner's phone, right after the deploy)
  if (path === "/v1/space" && req.method === "POST") {
    const b = (req.body ?? {}) as { ownerHash?: unknown; memberHash?: unknown };
    if (!isHex64(b.ownerHash) || !isHex64(b.memberHash)) return err(400, "bad_request", "ownerHash and memberHash must be 64 hex characters");
    if (b.ownerHash === b.memberHash) return err(400, "bad_request", "the owner and member secrets must differ");
    if (await spaceRow(db)) return err(409, "exists", "the team's space already exists");
    await db
      .prepare("INSERT INTO space (one, owner_hash, member_hash, state, epoch, created) VALUES (1, ?1, ?2, 'seeding', 1, ?3)")
      .bind(b.ownerHash, b.memberHash, now.toISOString())
      .run();
    return res(200, { ok: true, state: "seeding", epoch: 1 });
  }

  if (!path.startsWith("/v1/")) return err(404, "not_found", "unknown path");
  const space = await spaceRow(db);
  if (!space) return err(404, "no_space", "the team's space is not created yet");

  // 🤝 A rep's own token: only these two routes, only his own box - he reads nothing of the team's
  if (path === "/v1/rep/send" || path === "/v1/rep/me" || (path === "/v1/rep/inbox" && req.method === "GET")) {
    const who = await repOfToken(db, path, req);
    return "status" in who ? who : repRoutes(db, path, req, now, who.repId);
  }

  // 🔗 his one-time code (no token yet), and the second version of his link (repLink.ts): his own records only
  if (path === "/v1/pair" && req.method === "POST") return takePair(db, req, now);
  if (REP_LINK_PATHS.has(path)) {
    if (!isPhone(req.query.p)) return err(400, "bad_request", "p (this phone) is missing");
    const who = await repOfToken(db, path, req);
    if ("status" in who) return who;
    return path.startsWith("/v1/r2/docs/") ? docRoutes(db, path.slice("/v1/r2".length), req, now, { repId: who.repId }) : repLinkRoutes(db, path, req, now, who.repId);
  }

  const role = await roleOf(space, req.bearer);
  if (!role) return err(401, "unauthorized", "wrong team secret");
  if (path.startsWith("/v1/rep/")) return teamRepRoutes(db, path, req, now);
  if (path.startsWith("/v1/r2/")) return teamLinkRoutes(db, path, req, now);
  if (path.startsWith("/v1/docs/")) return docRoutes(db, path.slice("/v1".length), req, now, "team");

  if (path === "/v1/info" && req.method === "GET") {
    // the live count scans every record (the check after the upload) - asked for only with ?count=1
    const wantCount = req.query.count === "1";
    return res(200, {
      ok: true,
      role,
      state: space.state,
      epoch: space.epoch,
      seedCount: space.seed_count,
      openedAt: space.opened_at,
      maxSeq: await maxSeq(db),
      ...(wantCount ? { live: await countLive(db) } : {}),
    });
  }

  if (path === "/v1/usage" && req.method === "GET") return res(200, { ok: true, ...(await usageOf(db, now)) });

  if (path === "/v1/push" && req.method === "POST") {
    if (space.state === "seeding" && role !== "owner") return err(423, "not_open", "the first upload is not finished yet - only the owner phone may send");
    if ((req.size ?? 0) > MAX_BODY_CHARS) return err(413, "too_big", "the request is too big");
    const parsed = parseOps(req.body);
    if (typeof parsed === "string") return err(400, "bad_request", parsed);
    const { ops, by, reads } = parsed;
    const day = dayOf(now);
    const statements: Stmt[] = ops.map((op) =>
      db
        .prepare(
          `INSERT INTO records (id, seq, at, by, d, iv, data)
           VALUES (?1, (SELECT COALESCE(MAX(seq), 0) + 1 FROM records), ?2, ?3, ?4, ?5, ?6)
           ON CONFLICT(id) DO UPDATE SET seq = excluded.seq, at = excluded.at, by = excluded.by, d = excluded.d, iv = excluded.iv, data = excluded.data
           WHERE excluded.at >= records.at`,
        )
        .bind(op.id, op.at, by, op.d ? 1 : 0, op.iv, op.data),
    );
    statements.push(
      db
        .prepare("INSERT INTO usage (day, reads, writes, requests) VALUES (?1, ?2, ?3, 1) ON CONFLICT(day) DO UPDATE SET reads = reads + excluded.reads, writes = writes + excluded.writes, requests = requests + 1")
        .bind(day, reads, ops.length * WRITES_PER_RECORD + 1),
    );
    const out = await db.batch(statements);
    const applied = ops.map((_, i) => (out[i]?.meta.changes ?? 0) > 0);
    return res(200, { ok: true, applied, refused: applied.filter((a) => !a).length, maxSeq: await maxSeq(db), epoch: space.epoch });
  }

  if (path === "/v1/pull" && req.method === "GET") {
    if (space.state === "seeding" && role !== "owner") return err(423, "not_open", "the first upload is not finished yet - wait for the owner phone");
    const after = Math.max(0, Math.floor(Number(req.query.after ?? 0)) || 0);
    const limit = Math.max(1, Math.min(PULL_PAGE, Math.floor(Number(req.query.limit ?? PULL_PAGE)) || PULL_PAGE));
    const pageChars = Math.max(PULL_CHARS_MIN, Math.min(PULL_CHARS, Math.floor(Number(req.query.chars ?? PULL_CHARS)) || PULL_CHARS));
    const rows = (
      await db
        .prepare("SELECT id, seq, at, by, d, iv, data FROM records WHERE seq > ?1 ORDER BY seq LIMIT ?2")
        .bind(after, limit + 1)
        .all<{ id: string; seq: number; at: string; by: string; d: number; iv: string; data: string }>()
    ).results;
    let more = rows.length > limit;
    const page: typeof rows = [];
    let chars = 0;
    for (const row of rows.slice(0, limit)) {
      chars += row.data.length + 200;
      if (page.length > 0 && chars > pageChars) {
        more = true;
        break;
      }
      page.push(row);
    }
    return res(200, { ok: true, epoch: space.epoch, state: space.state, rows: page.map((r) => ({ ...r, d: r.d === 1 })), maxSeq: page.length ? page[page.length - 1]!.seq : after, more, x: await hints(db) });
  }

  if (path === "/v1/seal" && req.method === "POST") {
    if (role !== "owner") return err(403, "owner_only", "only the owner phone can seal the first upload");
    const sent = Number(((req.body ?? {}) as { count?: unknown }).count);
    if (!Number.isInteger(sent) || sent < 0) return err(400, "bad_request", "count must be a whole number");
    const live = await countLive(db);
    if (live !== sent) return err(409, "count_differs", "the server's count differs from the phone's", { server: live, sent });
    await db.prepare("UPDATE space SET state = 'open', opened_at = ?1, seed_count = ?2 WHERE one = 1").bind(now.toISOString(), live).run();
    return res(200, { ok: true, state: "open", epoch: space.epoch, count: live });
  }

  if (path === "/v1/reset" && req.method === "POST") {
    if (role !== "owner") return err(403, "owner_only", "only the owner phone can reset the space");
    if (((req.body ?? {}) as { confirm?: unknown }).confirm !== "WIPE") return err(400, "bad_request", 'send {"confirm":"WIPE"}');
    await db.batch([db.prepare("DELETE FROM records"), db.prepare("UPDATE space SET state = 'seeding', epoch = epoch + 1, opened_at = NULL, seed_count = NULL WHERE one = 1")]);
    return res(200, { ok: true, state: "seeding", epoch: space.epoch + 1 });
  }

  return err(404, "not_found", "unknown path");
}

// ---- 🤝 the reps' boxes ----

const isMsgId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v);

/**
 * Which rep this token belongs to, or why it opens nothing: unknown, cancelled - or used from ANOTHER phone. A rep's link is one phone's:
 * the first one that speaks the second version with his token, until another opens his one-time code (repLink.ts). Two phones on one link
 * would each «repair» what the other holds.
 */
async function repOfToken(db: Db, path: string, req: Req): Promise<{ repId: string } | Res> {
  const bearer = req.bearer;
  const row =
    bearer && bearer.length >= 32 && bearer.length <= 256
      ? await db
          .prepare("SELECT t.rep_id, t.revoked, s.phone FROM rep_tokens t LEFT JOIN rep_state s ON s.rep_id = t.rep_id WHERE t.token_hash = ?1")
          .bind(await sha256Hex(bearer))
          .first<{ rep_id: string; revoked: number; phone: string | null }>()
      : null;
  // the phones of the first version know only «unauthorized»; the second one must tell a new link from an older server's answer
  if (!row) return err(401, path.startsWith("/v1/r2/") ? "replaced" : "unauthorized", "wrong rep token");
  if (row.revoked === 1) return err(401, "revoked", "this rep's link was cancelled by the operator");
  if (row.phone && row.phone !== req.query.p) return err(401, "other_phone", "this rep's link moved to another phone");
  return { repId: row.rep_id };
}

async function repRoutes(db: Db, path: string, req: Req, now: Date, repId: string): Promise<Res> {
  const who = { repId };
  const day = dayOf(now);
  // waiting = not taken yet by any phone (a session one phone took stays for the others, it is not waiting any more)
  const pending = async () =>
    (await db.prepare("SELECT COUNT(*) AS n FROM rep_box b WHERE b.rep_id = ?1 AND b.dir = 'up' AND NOT EXISTS (SELECT 1 FROM rep_taken t WHERE t.id = b.id)").bind(who.repId).first<{ n: number }>())?.n ?? 0;
  if (path === "/v1/rep/me" && req.method === "GET") {
    await db.prepare("UPDATE rep_tokens SET last_seen = ?1 WHERE rep_id = ?2").bind(now.toISOString(), who.repId).run();
    return res(200, { ok: true, repId: who.repId, pending: await pending() });
  }
  if (path === "/v1/rep/inbox" && req.method === "GET") {
    // 📥 only HIS snapshot (his token names him); `since` = the one he already holds
    const row = await db.prepare("SELECT at, data FROM rep_inbox WHERE rep_id = ?1").bind(who.repId).first<{ at: string; data: string }>();
    if (!row) return res(200, { ok: true, empty: true });
    if (req.query.since === row.at) return res(200, { ok: true, unchanged: true, at: row.at });
    return res(200, { ok: true, at: row.at, data: row.data });
  }
  if (path === "/v1/rep/send" && req.method === "POST") {
    if ((req.size ?? 0) > MAX_BODY_CHARS) return err(413, "too_big", "the request is too big");
    const msgs = ((req.body ?? {}) as { msgs?: unknown }).msgs;
    if (!Array.isArray(msgs) || msgs.length === 0) return err(400, "bad_request", "msgs is not a list");
    if (msgs.length > REP_MAX_MSGS_PER_SEND) return err(400, "bad_request", `more than ${REP_MAX_MSGS_PER_SEND} messages in one request`);
    const clean: { id: string; kind: string; at: string; iv: string; data: string }[] = [];
    for (const raw of msgs as Record<string, unknown>[]) {
      const { id, kind, at, iv, data } = raw ?? {};
      if (!isMsgId(id)) return err(400, "bad_request", "a message id is not valid");
      if (typeof kind !== "string" || !(REP_UP_KINDS as readonly string[]).includes(kind)) return err(400, "bad_kind", "this kind of message is not allowed from a rep");
      if (typeof at !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(at)) return err(400, "bad_request", "a message time is not an ISO time");
      if (typeof iv !== "string" || iv.length > 64 || typeof data !== "string" || data.length === 0 || data.length > MAX_DATA_CHARS) return err(400, "bad_request", "a sealed message is missing or too big");
      clean.push({ id, kind, at, iv, data });
    }
    const today = (await db.prepare("SELECT n FROM rep_day WHERE rep_id = ?1 AND day = ?2").bind(who.repId, day).first<{ n: number }>())?.n ?? 0;
    if (today + clean.length > REP_MAX_PER_DAY) return err(429, "day_limit", "too many messages today from this rep");
    if ((await pending()) + clean.length > REP_MAX_PENDING) return err(429, "box_full", "the operator has not taken the earlier messages yet");
    const cutoff = new Date(now.getTime() - REP_KEEP_DAYS * 86_400_000).toISOString();
    const sharedCutoff = new Date(now.getTime() - REP_SHARED_KEEP_MS).toISOString();
    const statements: Stmt[] = [
      db.prepare("DELETE FROM rep_box WHERE at < ?1").bind(cutoff),
      db.prepare("DELETE FROM rep_box WHERE kind = 'sessions' AND at < ?1 AND EXISTS (SELECT 1 FROM rep_taken t WHERE t.id = rep_box.id)").bind(sharedCutoff),
      db.prepare("DELETE FROM rep_taken WHERE NOT EXISTS (SELECT 1 FROM rep_box b WHERE b.id = rep_taken.id)"),
    ];
    const cleanups = statements.length;
    for (const m of clean) {
      statements.push(
        db
          .prepare("INSERT INTO rep_box (id, seq, rep_id, dir, kind, at, iv, data) VALUES (?1, (SELECT COALESCE(MAX(seq), 0) + 1 FROM rep_box), ?2, 'up', ?3, ?4, ?5, ?6) ON CONFLICT(id) DO NOTHING")
          .bind(m.id, who.repId, m.kind, m.at, m.iv, m.data),
      );
    }
    statements.push(db.prepare("INSERT INTO rep_day (rep_id, day, n) VALUES (?1, ?2, ?3) ON CONFLICT(rep_id, day) DO UPDATE SET n = n + excluded.n").bind(who.repId, day, clean.length));
    statements.push(db.prepare("UPDATE rep_tokens SET last_seen = ?1 WHERE rep_id = ?2").bind(now.toISOString(), who.repId));
    statements.push(
      db
        .prepare("INSERT INTO usage (day, reads, writes, requests) VALUES (?1, 0, ?2, 1) ON CONFLICT(day) DO UPDATE SET writes = writes + excluded.writes, requests = requests + 1")
        .bind(day, clean.length * WRITES_PER_RECORD + 3),
    );
    const out = await db.batch(statements);
    const accepted = clean.map((_, i) => (out[i + cleanups]?.meta.changes ?? 0) > 0);
    return res(200, { ok: true, accepted, duplicates: accepted.filter((a) => !a).length, pending: await pending() });
  }
  return err(404, "not_found", "unknown path");
}

/** What the team's phones (owner or member) do with the reps' boxes. */
async function teamRepRoutes(db: Db, path: string, req: Req, now: Date): Promise<Res> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (path === "/v1/rep/token" && req.method === "POST") {
    if (!isRepId(body.repId) || !isHex64(body.tokenHash)) return err(400, "bad_request", "repId or tokenHash is not valid");
    await db.batch([
      // 🔗 another token: what was sealed for the one before can't be opened any more (the same token again keeps it all)
      ...forgetRep(db, body.repId, body.tokenHash),
      db
        .prepare("INSERT INTO rep_tokens (rep_id, token_hash, created, revoked) VALUES (?1, ?2, ?3, 0) ON CONFLICT(rep_id) DO UPDATE SET token_hash = excluded.token_hash, created = excluded.created, revoked = 0")
        .bind(body.repId, body.tokenHash, now.toISOString()),
    ]);
    return res(200, { ok: true });
  }
  if (path === "/v1/rep/revoke" && req.method === "POST") {
    if (!isRepId(body.repId)) return err(400, "bad_request", "repId is not valid");
    await db.batch([
      db.prepare("UPDATE rep_tokens SET revoked = 1 WHERE rep_id = ?1").bind(body.repId),
      db.prepare("DELETE FROM rep_taken WHERE id IN (SELECT id FROM rep_box WHERE rep_id = ?1)").bind(body.repId),
      db.prepare("DELETE FROM rep_box WHERE rep_id = ?1 AND dir = 'up'").bind(body.repId),
      db.prepare("DELETE FROM rep_inbox WHERE rep_id = ?1").bind(body.repId),
      ...forgetRep(db, body.repId),
    ]);
    return res(200, { ok: true });
  }
  if (path === "/v1/rep/inbox" && req.method === "POST") {
    if ((req.size ?? 0) > MAX_BODY_CHARS) return err(413, "too_big", "the request is too big");
    if (!isRepId(body.repId)) return err(400, "bad_request", "repId is not valid");
    if (typeof body.at !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(body.at)) return err(400, "bad_request", "at is not an ISO time");
    if (typeof body.data !== "string" || body.data.length === 0 || body.data.length > REP_BOX_CHARS) return err(400, "bad_request", "data is empty or too big");
    const token = await db.prepare("SELECT revoked FROM rep_tokens WHERE rep_id = ?1").bind(body.repId).first<{ revoked: number }>();
    if (!token || token.revoked === 1) return err(404, "no_token", "this rep has no active link");
    await db.prepare("INSERT INTO rep_inbox (rep_id, at, data) VALUES (?1, ?2, ?3) ON CONFLICT(rep_id) DO UPDATE SET at = excluded.at, data = excluded.data").bind(body.repId, body.at, body.data).run();
    return res(200, { ok: true });
  }
  if (path === "/v1/rep/list" && req.method === "GET") {
    const reps = (await db.prepare("SELECT rep_id, created, revoked, last_seen FROM rep_tokens").all<{ rep_id: string; created: string; revoked: number; last_seen: string | null }>()).results;
    const counts = (
      await db.prepare("SELECT rep_id, COUNT(*) AS n FROM rep_box b WHERE dir = 'up' AND NOT EXISTS (SELECT 1 FROM rep_taken t WHERE t.id = b.id) GROUP BY rep_id").all<{ rep_id: string; n: number }>()
    ).results;
    return res(200, { ok: true, reps: reps.map((r) => ({ repId: r.rep_id, created: r.created, revoked: r.revoked === 1, lastSeen: r.last_seen, pending: counts.find((c) => c.rep_id === r.rep_id)?.n ?? 0 })) });
  }
  if (path === "/v1/rep/box" && req.method === "GET") {
    const me = typeof req.query.by === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(req.query.by) ? req.query.by : "";
    if (!me) return err(400, "bad_request", "by (the member id) is missing");
    const cutoff = new Date(now.getTime() - REP_CLAIM_MS).toISOString();
    // `skip`: kinds this phone can't apply now (the background page skips «sessions») - they stay for the app, and never
    // hold back the messages after them
    const skip = typeof req.query.skip === "string" ? req.query.skip.split(",").filter((k) => (REP_UP_KINDS as readonly string[]).includes(k)).join(",") : "";
    // 🔑 a «sessions» row is for every phone (a claim never hides it), until THIS phone took it; `taken` = how many phones did
    // already (the record part was applied there - lib repSyncRun.ts puts in only the session then)
    const rows = (
      await db
        .prepare(
          "SELECT b.id, b.rep_id, b.kind, b.at, b.iv, b.data, (SELECT COUNT(*) FROM rep_taken t WHERE t.id = b.id) AS taken FROM rep_box b WHERE b.dir = 'up' AND (b.kind = 'sessions' OR b.claimed_by IS NULL OR b.claimed_by = ?1 OR b.claimed_at < ?2) AND (?4 = '' OR instr(',' || ?4 || ',', ',' || b.kind || ',') = 0) AND NOT EXISTS (SELECT 1 FROM rep_taken t WHERE t.id = b.id AND t.member = ?1) ORDER BY b.seq LIMIT ?3",
        )
        .bind(me, cutoff, REP_BOX_PAGE, skip)
        .all<{ id: string; rep_id: string; kind: string; at: string; iv: string; data: string; taken: number }>()
    ).results;
    const page: typeof rows = [];
    let chars = 0;
    for (const row of rows) {
      chars += row.data.length + 200;
      if (page.length > 0 && chars > REP_BOX_CHARS) break;
      page.push(row);
    }
    return res(200, {
      ok: true,
      rows: page.map((r) => ({ id: r.id, repId: r.rep_id, kind: r.kind, at: r.at, iv: r.iv, data: r.data, ...(r.taken > 0 ? { taken: r.taken } : {}) })),
      more: rows.length > page.length,
    });
  }
  if (path === "/v1/rep/claim" && req.method === "POST") {
    const by = typeof body.by === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.by) ? body.by : "";
    const ids = Array.isArray(body.ids) ? (body.ids as unknown[]).filter(isMsgId).slice(0, REP_BOX_PAGE) : [];
    if (!by || ids.length === 0) return err(400, "bad_request", "by and ids are needed");
    const cutoff = new Date(now.getTime() - REP_CLAIM_MS).toISOString();
    // one at a time: a message is taken by the first phone that asks; the other one is told and skips it
    const claimed: string[] = [];
    for (const id of ids) {
      const done = await db
        .prepare("UPDATE rep_box SET claimed_by = ?1, claimed_at = ?2 WHERE id = ?3 AND (kind = 'sessions' OR claimed_by IS NULL OR claimed_by = ?1 OR claimed_at < ?4)")
        .bind(by, now.toISOString(), id, cutoff)
        .run();
      if ((done.meta.changes ?? 0) > 0) claimed.push(id);
    }
    return res(200, { ok: true, claimed });
  }
  if (path === "/v1/rep/ack" && req.method === "POST") {
    const ids = Array.isArray(body.ids) ? (body.ids as unknown[]).filter(isMsgId).slice(0, REP_BOX_PAGE) : [];
    if (ids.length === 0) return err(400, "bad_request", "ids are needed");
    const by = typeof body.by === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.by) ? body.by : "";
    // an older app names no phone: everything it took goes (as before)
    if (!by) {
      await db.batch(ids.map((id) => db.prepare("DELETE FROM rep_box WHERE id = ?1").bind(id)));
      return res(200, { ok: true, removed: ids.length });
    }
    // 🔑 a session is noted as taken by this phone (the others still get it); everything else goes
    const statements: Stmt[] = [];
    for (const id of ids) {
      statements.push(db.prepare("INSERT OR IGNORE INTO rep_taken (id, member, at) SELECT id, ?2, ?3 FROM rep_box WHERE id = ?1 AND kind = 'sessions'").bind(id, by, now.toISOString()));
      statements.push(db.prepare("DELETE FROM rep_box WHERE id = ?1 AND kind <> 'sessions'").bind(id));
    }
    await db.batch(statements);
    return res(200, { ok: true, removed: ids.length });
  }
  return err(404, "not_found", "unknown path");
}
