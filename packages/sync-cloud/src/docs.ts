/**
 * 🗂️ The small documents that used to live on Firebase (his Dec 24 2026 decision «نعم، الكل على Cloudflare»): the team's Starlink
 * sessions and their index, the chat, the ✓✓ marks, the calls, the reps' warnings and the team's alerts.
 *
 * A document = a collection, an id, and a few text fields (sealed on the phones - the server reads none of them). Collections:
 *   `t/<name>`          the team's own;
 *   `r/<repId>/<name>`  between the team and one rep.
 * The team's secret opens every collection; a rep's token opens only `r/<his id>/…` and only the names in REP_DOCS. Every document says who
 * wrote it (`by`): a member's id, or REP_BY - set here from the token, so a rep's phone can never write in the operator's name, nor over
 * what the operator wrote.
 *
 * Phones do not keep a line open: every write takes the next number of one counter, and a phone asks «what came after N» for the
 * collections it follows (`after`: with their contents · `heads`: only what is there) - it learns that something came from the request it
 * makes anyway (`x.d` on /v1/pull, `docs` on /v1/r2/pull).
 */

import { dayOf, err, isRepId, MAX_BODY_CHARS, MAX_DATA_CHARS, pageOf, res, seqOf, takeSeqs, usageStmt, type Db, type Req, type Res, type Stmt } from "./base";

export const DOC_MAX_OPS = 60;
export const DOC_PAGE = 200;
/** The first document always goes, whatever its size. */
export const DOC_PAGE_CHARS = 700_000;
/** The heads (what is there, without its contents) told in one answer. */
export const DOC_HEADS = 2_000;
/** Collections one request may follow (four per rep, and the team's). */
export const DOC_FOLLOW = 400;
/** A rep's phone writes at most this many documents a day. */
export const DOC_REP_MAX_PER_DAY = 3_000;
/** Who wrote a document that came with a rep's token. */
export const REP_BY = "rep";
/** What a rep's token may touch in his own space. `own`: the copy of what lives only on his phone (his notes, promises, customers) - a new
 * phone of his reads it back. */
export const REP_DOCS = ["chat", "chatRead", "calls", "flags", "who", "own"] as const;

const COL = /^(?:t|r\/([A-Za-z0-9_-]{1,40}))\/([A-Za-z]{1,20})$/;
const isDocId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_.-]{1,200}$/.test(v);
const isTag = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(v);
const numberOf = (v: unknown) => Math.max(0, Math.floor(Number(v ?? 0)) || 0);

export type DocWho = "team" | { repId: string };

/** The rep whose space this collection is in ("" = the team's own), or null when `who` may not touch it. */
function spaceOf(col: unknown, who: DocWho): string | null {
  const m = typeof col === "string" ? COL.exec(col) : null;
  if (!m) return null;
  const repId = m[1] ?? "";
  if (who === "team") return repId;
  return repId === who.repId && (REP_DOCS as readonly string[]).includes(m[2]!) ? repId : null;
}

/** The fields as text (every value a string - like the documents they replace), or null. */
function fieldsText(f: unknown): string | null {
  if (!f || typeof f !== "object" || Array.isArray(f)) return null;
  for (const [k, v] of Object.entries(f)) if (!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(k) || typeof v !== "string") return null;
  const text = JSON.stringify(f);
  return text.length <= MAX_DATA_CHARS ? text : null;
}

interface DocRow {
  col: string;
  id: string;
  seq: number;
  created: string;
  at: string;
  by: string;
  f: string;
}

/** `f` goes as it is kept (JSON text): opening a page of photos only to write it again would use up the Worker's few milliseconds. */
const out = (r: DocRow) => ({ col: r.col, id: r.id, seq: r.seq, created: r.created, at: r.at, by: r.by, f: r.f });

/** The contents of the documents chosen by their keys and sizes (a page of photos never fills the Worker's memory). */
async function fetchDocs(db: Db, keys: { col: string; id: string }[]): Promise<DocRow[]> {
  if (keys.length === 0) return [];
  return (
    await db
      .prepare("SELECT d.col, d.id, d.seq, d.created, d.at, d.by, d.f FROM json_each(?1) j JOIN docs d ON d.col = json_extract(j.value, '$.col') AND d.id = json_extract(j.value, '$.id')")
      .bind(JSON.stringify(keys.map((k) => ({ col: k.col, id: k.id }))))
      .all<DocRow>()
  ).results;
}

export async function docRoutes(db: Db, path: string, req: Req, now: Date, who: DocWho): Promise<Res> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const at = now.toISOString();

  if (path === "/docs/read" && req.method === "POST") {
    const gets = Array.isArray(body.get) ? (body.get as { col?: unknown; id?: unknown }[]).slice(0, DOC_PAGE) : [];
    const lists = Array.isArray(body.list) ? (body.list as { col?: unknown }[]).slice(0, 40) : [];
    const after = Array.isArray(body.after) ? (body.after as { col?: unknown; seq?: unknown }[]) : [];
    const heads = Array.isArray(body.heads) ? (body.heads as { col?: unknown; seq?: unknown }[]) : [];
    if (after.length + heads.length > DOC_FOLLOW) return err(400, "bad_request", "too many collections in one request");
    // `not`: what this phone wrote itself never comes back to it
    const not = isRepId(body.not) ? body.not : "";
    for (const x of [...gets, ...lists, ...after, ...heads]) if (spaceOf(x?.col, who) === null) return err(403, "forbidden", "this collection is not open to you");
    if (gets.some((g) => !isDocId(g.id))) return err(400, "bad_request", "a document id is not valid");
    // «what came after N» goes alone: its answer's number is the caller's next N
    if (after.length > 0 && gets.length + lists.length > 0) return err(400, "bad_request", "after goes in a request of its own");
    // the number everything up to now is below - read FIRST, so nothing written meanwhile is ever skipped
    const seq = await seqOf(db, "docs");
    const wanted: { col: string; id: string; n: number; seq: number }[] = [];
    if (gets.length > 0) {
      wanted.push(
        ...(
          await db
            .prepare("SELECT d.col, d.id, d.seq, length(d.f) AS n FROM json_each(?1) j JOIN docs d ON d.col = json_extract(j.value, '$.col') AND d.id = json_extract(j.value, '$.id')")
            .bind(JSON.stringify(gets.map((g) => ({ col: g.col, id: g.id }))))
            .all<{ col: string; id: string; n: number; seq: number }>()
        ).results,
      );
    }
    for (const [asked, sql] of [
      [lists, "SELECT d.col, d.id, d.seq, length(d.f) AS n FROM json_each(?1) j JOIN docs d ON d.col = json_extract(j.value, '$.col') WHERE d.by <> ?3 ORDER BY d.seq DESC LIMIT ?2"],
      [after.map((a) => ({ col: a.col, seq: numberOf(a.seq) })), "SELECT d.col, d.id, d.seq, length(d.f) AS n FROM json_each(?1) j JOIN docs d ON d.col = json_extract(j.value, '$.col') AND d.seq > json_extract(j.value, '$.seq') WHERE d.by <> ?3 ORDER BY d.seq LIMIT ?2"],
    ] as const) {
      if (asked.length === 0) continue;
      wanted.push(...(await db.prepare(sql).bind(JSON.stringify(asked), DOC_PAGE + 1, not).all<{ col: string; id: string; n: number; seq: number }>()).results);
    }
    const { page, more } = pageOf(wanted, DOC_PAGE, DOC_PAGE_CHARS, (r) => r.n);
    const docs = await fetchDocs(db, page);
    docs.sort((a, b) => a.seq - b.seq);
    const answer = { ok: true, docs: docs.map(out), seq: more && page.length ? page[page.length - 1]!.seq : seq, more };
    if (heads.length === 0) return res(200, answer);
    // «what is there after N», without the contents: the asker takes only the ones it lacks (with a number of its own: `headSeq`)
    const found = (
      await db
        .prepare("SELECT d.col, d.id, d.seq, d.at, d.t FROM json_each(?1) j JOIN docs d ON d.col = json_extract(j.value, '$.col') AND d.seq > json_extract(j.value, '$.seq') WHERE d.by <> ?3 ORDER BY d.seq LIMIT ?2")
        .bind(JSON.stringify(heads.map((h) => ({ col: h.col, seq: numberOf(h.seq) }))), DOC_HEADS + 1, not)
        .all<{ col: string; id: string; seq: number; at: string; t: string | null }>()
    ).results;
    const headMore = found.length > DOC_HEADS;
    const told = found.slice(0, DOC_HEADS);
    return res(200, { ...answer, heads: told.map((h) => ({ col: h.col, id: h.id, seq: h.seq, at: h.at, ...(h.t ? { t: h.t } : {}) })), headSeq: headMore ? told[told.length - 1]!.seq : seq, headMore });
  }

  if (path === "/docs/write" && req.method === "POST") {
    if ((req.size ?? 0) > MAX_BODY_CHARS) return err(413, "too_big", "the request is too big");
    const team = who === "team";
    const by = !team ? REP_BY : isRepId(body.by) && body.by !== REP_BY ? body.by : "";
    const ops = Array.isArray(body.ops) ? (body.ops as Record<string, unknown>[]) : [];
    if (!by || ops.length === 0 || ops.length > DOC_MAX_OPS) return err(400, "bad_request", "by or ops is not valid");
    // only the team removes documents
    if (!team && ops.some((o) => o?.op !== "put" && o?.op !== "set")) return err(403, "forbidden", "a rep's phone removes nothing");
    const spaces = new Set<string>();
    const writes: Stmt[] = [];
    const total = ops.filter((o) => o?.op === "put" || o?.op === "set").length;
    let i = 0;
    for (const o of ops) {
      const space = spaceOf(o?.col, who);
      if (space === null) return err(403, "forbidden", "this collection is not open to you");
      if (o.op === "prune") {
        if (typeof o.before !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(o.before)) return err(400, "bad_request", "before is not an ISO time");
        writes.push(db.prepare("DELETE FROM docs WHERE col = ?1 AND at < ?2").bind(o.col, o.before));
        continue;
      }
      if (!isDocId(o.id)) return err(400, "bad_request", "a document id is not valid");
      if (o.op === "del") {
        writes.push(db.prepare("DELETE FROM docs WHERE col = ?1 AND id = ?2").bind(o.col, o.id));
        continue;
      }
      const f = o.op === "put" || o.op === "set" ? fieldsText(o.f) : null;
      if (f === null) return err(400, "bad_request", "the fields are not valid or too big");
      if (o.t !== undefined && !isTag(o.t)) return err(400, "bad_request", "the tag is not valid");
      if (space) spaces.add(space);
      const offset = total - 1 - i++;
      // both sides write a call's document; everything else of the operator's stays as he wrote it
      const own = team || String(o.col).endsWith("/calls") ? "" : ` WHERE docs.by = '${REP_BY}'`;
      // «put» writes the document anew; «set» changes only the fields it names (a call's answer never erases its offer)
      writes.push(
        db
          .prepare(
            `INSERT INTO docs (col, id, seq, created, at, by, t, f) VALUES (?1, ?2, (SELECT n FROM seqs WHERE name = 'docs') - ?3, ?4, ?4, ?5, ?6, ?7)
             ON CONFLICT(col, id) DO UPDATE SET seq = excluded.seq, at = excluded.at, by = excluded.by, ${o.op === "set" ? "t = COALESCE(excluded.t, docs.t), f = json_patch(docs.f, excluded.f)" : "t = excluded.t, f = excluded.f"}${own}`,
          )
          .bind(o.col, o.id, offset, at, by, o.t ?? null, f),
      );
    }
    const statements: Stmt[] = [];
    if (who !== "team") {
      const day = `${dayOf(now)}/d`;
      const today = (await db.prepare("SELECT n FROM rep_day WHERE rep_id = ?1 AND day = ?2").bind(who.repId, day).first<{ n: number }>())?.n ?? 0;
      if (today + ops.length > DOC_REP_MAX_PER_DAY) return err(429, "day_limit", "too many documents today from this phone");
      statements.push(db.prepare("INSERT INTO rep_day (rep_id, day, n) VALUES (?1, ?2, ?3) ON CONFLICT(rep_id, day) DO UPDATE SET n = n + excluded.n").bind(who.repId, day, ops.length));
    }
    // one counter for all (the team follows it), and one per rep's space (his phone looks only when something of HIS came)
    if (total > 0) await db.batch([takeSeqs(db, "docs", total), ...[...spaces].map((s) => takeSeqs(db, `docs:${s}`, 1)), ...writes, ...statements, usageStmt(db, now, total * 2 + spaces.size + 3)]);
    else await db.batch([...writes, ...statements, usageStmt(db, now, writes.length + 2)]);
    return res(200, { ok: true, at });
  }

  return err(404, "not_found", "unknown path");
}
