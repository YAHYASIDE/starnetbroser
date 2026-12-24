/**
 * What every part of the server shares: the tiny database interface (D1 in production, SQLite in the tests), the request and
 * the answer, the checks of an id, and the day's counter.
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

export const MAX_DATA_CHARS = 1_200_000;
export const MAX_BODY_CHARS = 1_600_000;

export const isHex64 = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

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

export const res = (status: number, json: Record<string, unknown>): Res => ({ status, json });
export const err = (status: number, code: string, message: string, more: Record<string, unknown> = {}): Res => res(status, { ok: false, code, message, ...more });

export const isRepId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v);
export const isMemberId = isRepId;
/** A rep's phone (a hash of its own key, never the key). */
export const isPhone = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(v);

export const dayOf = (now: Date) => now.toISOString().slice(0, 10);

/** One request's cost in rows written, added to the day's counter (goes in the same batch as the writes). */
export function usageStmt(db: Db, now: Date, writes: number): Stmt {
  return db
    .prepare("INSERT INTO usage (day, reads, writes, requests) VALUES (?1, 0, ?2, 1) ON CONFLICT(day) DO UPDATE SET writes = writes + excluded.writes, requests = requests + 1")
    .bind(dayOf(now), writes);
}

/** The next `n` numbers of a counter that never goes back (a deleted row never frees its number). Goes FIRST in the batch; each row
 * then takes `(SELECT n FROM seqs WHERE name = …) - offset`. */
export function takeSeqs(db: Db, name: string, n: number): Stmt {
  return db.prepare("INSERT INTO seqs (name, n) VALUES (?1, ?2) ON CONFLICT(name) DO UPDATE SET n = n + excluded.n").bind(name, n);
}

export async function seqOf(db: Db, name: string): Promise<number> {
  return (await db.prepare("SELECT n FROM seqs WHERE name = ?1").bind(name).first<{ n: number }>())?.n ?? 0;
}

/** Rows cut to one answer by count and size (the first always goes), and whether more wait. */
export function pageOf<T>(rows: T[], limit: number, chars: number, sizeOf: (row: T) => number): { page: T[]; more: boolean } {
  const page: T[] = [];
  let total = 0;
  for (const row of rows.slice(0, limit)) {
    total += sizeOf(row) + 200;
    if (page.length > 0 && total > chars) return { page, more: true };
    page.push(row);
  }
  return { page, more: rows.length > page.length };
}
