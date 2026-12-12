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

export interface Stmt {
  bind(...values: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}

export interface Db {
  prepare(sql: string): Stmt;
  batch(statements: Stmt[]): Promise<{ meta: { changes?: number } }[]>;
}

export interface Req {
  method: string;
  path: string;
  query: Record<string, string>;
  bearer: string | null;
  body: unknown;
  /** Raw body length (characters) - checked before the body is parsed by the caller too. */
  size?: number;
}

export interface Res {
  status: number;
  json: Record<string, unknown>;
}

/** D1's free plan (his Nov 2026 check, verified Dec 12 2026): per day, rows read / rows written (enforced since Sep 1 2026). */
export const FREE_READS_PER_DAY = 5_000_000;
export const FREE_WRITES_PER_DAY = 100_000;
/** What one record write costs in rows written: the table row + the `seq` index (+ the usage row once per request). */
export const WRITES_PER_RECORD = 3;

export const MAX_OPS_PER_PUSH = 100;
export const MAX_DATA_CHARS = 1_200_000;
export const MAX_BODY_CHARS = 1_600_000;
export const PULL_PAGE = 500;
export const PULL_CHARS = 1_500_000;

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

const isHex64 = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Equal strings, in time that does not depend on where they differ. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const res = (status: number, json: Record<string, unknown>): Res => ({ status, json });
const err = (status: number, code: string, message: string, more: Record<string, unknown> = {}): Res => res(status, { ok: false, code, message, ...more });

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

const dayOf = (now: Date) => now.toISOString().slice(0, 10);

async function usageOf(db: Db, now: Date) {
  const row = await db.prepare("SELECT reads, writes, requests FROM usage WHERE day = ?1").bind(dayOf(now)).first<{ reads: number; writes: number; requests: number }>();
  return { day: dayOf(now), reads: row?.reads ?? 0, writes: row?.writes ?? 0, requests: row?.requests ?? 0, readLimit: FREE_READS_PER_DAY, writeLimit: FREE_WRITES_PER_DAY };
}

const countLive = async (db: Db) => (await db.prepare("SELECT COUNT(*) AS n FROM records WHERE d = 0").first<{ n: number }>())?.n ?? 0;
const maxSeq = async (db: Db) => (await db.prepare("SELECT COALESCE(MAX(seq), 0) AS m FROM records").first<{ m: number }>())?.m ?? 0;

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
  const role = await roleOf(space, req.bearer);
  if (!role) return err(401, "unauthorized", "wrong team secret");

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
      if (page.length > 0 && chars > PULL_CHARS) {
        more = true;
        break;
      }
      page.push(row);
    }
    return res(200, { ok: true, epoch: space.epoch, state: space.state, rows: page.map((r) => ({ ...r, d: r.d === 1 })), maxSeq: page.length ? page[page.length - 1]!.seq : after, more });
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
