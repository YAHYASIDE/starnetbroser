/**
 * A D1 stand-in for the tests: SQLite compiled to WebAssembly (sql.js - runs on any Node, no native build), with D1's
 * calls (prepare / bind / first / all / run, and an atomic batch). The SQL is the same one D1 runs.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import type { Db, Stmt } from "./core";

interface SqlStatement {
  bind(values: unknown[]): boolean;
  step(): boolean;
  getAsObject(): Record<string, unknown>;
  free(): void;
}
interface SqlDatabase {
  exec(sql: string): unknown;
  run(sql: string, values?: unknown[]): unknown;
  prepare(sql: string): SqlStatement;
  getRowsModified(): number;
}
type InitSqlJs = () => Promise<{ Database: new () => SqlDatabase }>;

const initSqlJs = createRequire(import.meta.url)("sql.js") as InitSqlJs;

/** What the tests look into (the rows as the database holds them). */
export interface RawDb {
  prepare(sql: string): { all(): Record<string, unknown>[] };
  exec(sql: string): void;
}

export async function testDb(): Promise<Db & { raw: RawDb }> {
  const SQL = await initSqlJs();
  const sqlite = new SQL.Database();
  sqlite.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const rows = (sql: string, values: unknown[]) => {
    const st = sqlite.prepare(sql);
    try {
      st.bind(values);
      const out: Record<string, unknown>[] = [];
      while (st.step()) out.push(st.getAsObject());
      return out;
    } finally {
      st.free();
    }
  };
  const make = (sql: string, values: unknown[] = []): Stmt => ({
    bind: (...v) => make(sql, v),
    first: async <T>() => (rows(sql, values)[0] as T | undefined) ?? null,
    all: async <T>() => ({ results: rows(sql, values) as T[] }),
    run: async () => {
      sqlite.run(sql, values);
      return { meta: { changes: sqlite.getRowsModified() } };
    },
  });
  return {
    raw: { prepare: (sql) => ({ all: () => rows(sql, []) }), exec: (sql) => void sqlite.exec(sql) },
    prepare: (sql) => make(sql),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        sqlite.exec("COMMIT");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
