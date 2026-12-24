/**
 * ☁️ The Cloudflare Worker (deployed by .github/workflows/sync-cloud.yml). Binding: DB (D1). No secret is stored in the
 * Worker: each phone sends the team's secret as `Authorization: Bearer <secret>`; the server keeps only its SHA-256.
 * Routes: see core.ts. Answers are JSON; CORS is open because the secret, not the origin, is what is checked.
 */

import { handle, MAX_BODY_CHARS, type Db } from "./core";

interface Env {
  DB: Db;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function reply(status: number, json: Record<string, unknown>): Response {
  return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      const url = new URL(request.url);
      let body: unknown = null;
      let size = 0;
      if (request.method === "POST") {
        const text = await request.text();
        size = text.length;
        if (size > MAX_BODY_CHARS) return reply(413, { ok: false, code: "too_big", message: "the request is too big" });
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          return reply(400, { ok: false, code: "bad_request", message: "the body is not JSON" });
        }
      }
      const auth = request.headers.get("Authorization") ?? "";
      const out = await handle(
        env.DB,
        { method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), bearer: auth.startsWith("Bearer ") ? auth.slice(7).trim() : null, body, size },
        new Date(),
      );
      return reply(out.status, out.json);
    } catch (error) {
      // the database's free reads / writes of this day are used up: the phones say so, and ask rarely until they come back
      if (/\bdaily\b|free (tier|plan)/i.test(String((error as { message?: unknown } | null)?.message ?? error))) return reply(429, { ok: false, code: "limit", message: "the free daily limit is used up" });
      return reply(500, { ok: false, code: "server_error", message: "the server could not answer - try again" });
    }
  },
};
