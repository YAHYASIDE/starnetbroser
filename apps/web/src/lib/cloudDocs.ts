"use client";

/**
 * 🗂️ The small things between the phones - the chat, the calls, the reps' warnings, the team's Starlink sessions - as documents on the
 * operator's own Cloudflare (his Dec 24 2026 «نعم، الكل على Cloudflare»; the server: packages/sync-cloud/src/docs.ts). They lived on Firebase.
 *
 * A space is «t» (the team's own) or «r/<repId>» (the team and one rep). What is private in a document is sealed on the phone with the
 * space's key: the team's, or the one that the operator's phones and the rep's derive from his code and his link (repLinkCrypto.ts).
 */

import { cfCall, cfOn, loadCfConfig, type CfResult } from "./cfSync";
import { browserLinkStorage } from "./deviceLink";
import { hashText } from "./deviceSync";
import { openText, sealText, type Sealed } from "./deviceSyncCrypto";
import type { FetchFn } from "./firestoreRest";
import { timedFetch } from "./lowNet";
import { loadRepDeviceCodes, loadRepMode } from "./repDeviceTransfer";
import { linkMark, repLinkKeys } from "./repLinkCrypto";
import { loadRepLink, phoneLink, repPhoneId } from "./repLinkState";
import { loadRepSyncTokens } from "./repSyncStore";

export const TEAM_SPACE = "t";
/** Who wrote a document that came with a rep's token (the server says so, not the phone). */
export const REP_BY = "rep";
export const repSpace = (repId: string) => `r/${repId}`;
export const repOfSpace = (space: string): string | null => (space.startsWith("r/") ? space.slice(2) : null);

export interface Doc {
  col: string;
  id: string;
  seq: number;
  created: string;
  at: string;
  by: string;
  f: Record<string, string>;
}
/** What is there, without its contents. */
export interface DocHead {
  col: string;
  id: string;
  seq: number;
  at: string;
  t?: string;
}
export interface DocsAnswer {
  docs: Doc[];
  seq: number;
  more: boolean;
  heads?: DocHead[];
  headSeq?: number;
  headMore?: boolean;
}
export type DocOp =
  | { op: "put" | "set"; col: string; id: string; f: Record<string, string>; t?: string }
  | { op: "del"; col: string; id: string }
  | { op: "prune"; col: string; before: string };
export interface DocsAsk {
  get?: { col: string; id: string }[];
  list?: { col: string }[];
  after?: { col: string; seq: number }[];
  heads?: { col: string; seq: number }[];
  /** Whose documents are left out (what this phone wrote itself). */
  not?: string;
}

/** The server takes this many changes in one request … */
export const DOC_OPS = 60;
/** … and this much text. */
export const DOC_CHARS = 1_200_000;

/** This phone's way to the documents. */
export interface DocsLink {
  kind: "team" | "rep";
  /** Who writes from here. */
  by: string;
  /** Another team, or another link of the rep's: everything remembered about the old one is void. */
  mark: string;
  /** Where it reads (the closed-app watch asks there itself - alertWatchRun.ts). */
  door: { url: string; secret: string; path: string };
  read(ask: DocsAsk): Promise<CfResult<DocsAnswer>>;
  write(ops: DocOp[]): Promise<CfResult<{ at: string }>>;
}

function linkTo(kind: DocsLink["kind"], by: string, mark: string, cfg: { url: string; secret: string }, path: string, query: Record<string, string>, fetchFn: FetchFn): DocsLink {
  const opts = (body: unknown) => ({ body, ...(Object.keys(query).length ? { query } : {}) });
  return {
    kind,
    by,
    mark,
    door: { ...cfg, path: `${path}/read${Object.keys(query).length ? `?${new URLSearchParams(query).toString()}` : ""}` },
    async read(ask) {
      const got = await cfCall<Omit<DocsAnswer, "docs"> & { docs: (Omit<Doc, "f"> & { f: string })[] }>(cfg, "POST", `${path}/read`, fetchFn, opts(ask));
      if (!got.ok) return got;
      return { ok: true, value: { ...got.value, docs: got.value.docs.map((d) => ({ ...d, f: JSON.parse(d.f) as Record<string, string> })) } };
    },
    write: (ops) => cfCall<{ at: string }>(cfg, "POST", `${path}/write`, fetchFn, opts({ by, ops })),
  };
}

/** Null = this phone has no way to them: no Cloudflare team, a rep whose link was not made yet, or was cancelled. */
export async function docsLink(fetchFn: FetchFn = timedFetch): Promise<DocsLink | null> {
  if (loadRepMode()) {
    const link = phoneLink();
    if (!link || loadRepLink().stopped) return null;
    const p = await repPhoneId();
    return p ? linkTo("rep", REP_BY, linkMark(link.token, link.code), { url: link.url, secret: link.token }, "/v1/r2/docs", { p }, fetchFn) : null;
  }
  const s = browserLinkStorage();
  const cfg = cfOn(s) ? loadCfConfig(s) : null;
  return cfg ? linkTo("team", cfg.memberId, hashText(`docs:${cfg.url}\n${cfg.memberId}\n${cfg.epoch}`), { url: cfg.url, secret: cfg.secret }, "/v1/docs", {}, fetchFn) : null;
}

/** The reps the operator's phones can speak with here: linked on Cloudflare, and his code is known. */
export function linkedReps(): string[] {
  const codes = loadRepDeviceCodes();
  return Object.entries(loadRepSyncTokens()).flatMap(([id, token]) => (token && codes[id] ? [id] : []));
}

/** A mark of a rep's link, as this phone knows it (another link = another phone, another key). */
export function spaceMark(space: string): string {
  const repId = repOfSpace(space);
  if (!repId) return "";
  const mine = loadRepMode() ? phoneLink() : null;
  const token = mine ? mine.token : loadRepSyncTokens()[repId];
  const code = mine ? mine.code : loadRepDeviceCodes()[repId];
  return token && code ? linkMark(token, code) : "";
}

/** 🔑 The key a space's documents are sealed with; null when this phone doesn't have it. */
export async function spaceKey(space: string): Promise<string | null> {
  const repId = repOfSpace(space);
  if (!repId) return loadCfConfig(browserLinkStorage())?.key ?? null;
  const mine = loadRepMode() ? phoneLink() : null;
  if (mine) return mine.repId === repId ? (await repLinkKeys(repId, mine.code, mine.token)).aes : null;
  const token = loadRepSyncTokens()[repId];
  const code = loadRepDeviceCodes()[repId];
  return token && code ? (await repLinkKeys(repId, code, token)).aes : null;
}

/** The text sealed for a document's `sealed` field (the form the closed-app watch opens too - AlertCrypto.java). */
export const sealDoc = async (text: string, key: string) => JSON.stringify(await sealText(text, key));
/** Null = not ours to open, or damaged. */
export async function openDoc(sealed: string | undefined, key: string): Promise<string | null> {
  try {
    return await openText(JSON.parse(sealed ?? "") as Sealed, key);
  } catch {
    return null;
  }
}

/** Changes cut into requests the server takes. */
export function docChunks(ops: DocOp[]): DocOp[][] {
  const out: DocOp[][] = [];
  let cur: DocOp[] = [];
  let chars = 0;
  for (const op of ops) {
    const n = JSON.stringify(op).length;
    if (cur.length > 0 && (cur.length >= DOC_OPS || chars + n > DOC_CHARS)) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(op);
    chars += n;
  }
  if (cur.length > 0) out.push(cur);
  return out;
}
