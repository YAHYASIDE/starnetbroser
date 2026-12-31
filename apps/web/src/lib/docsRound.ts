"use client";

/**
 * 🗂️ «ماذا وصل؟» - one look at the documents on Cloudflare (cloudDocs.ts) and everything that came with it: the chat and its ✓✓, the reps'
 * warnings, which phones are on the new way, and the Starlink sessions the team's other phones offer. One request for all of them; every
 * collection has its own number («up to here is taken»), noted only after what came is on the phone's disk - a message is never lost, and
 * one that comes twice is one message (its id).
 *
 * Only the app in front looks here (DocsRunner.tsx); while it is closed the phone's own watch announces (AlertWatch.java), and the background
 * page looks at the sessions alone (lookAtSessions).
 */

import { savedToDisk } from "./bigStorage";
import { parseChatPayload, repConv, saveChatSeen, TEAM_CONV, type ChatMessage } from "./chat";
import { takeChatMessages } from "./chatIncoming";
import { docChunks, docsLink, linkedReps, openDoc, REP_BY, repOfSpace, repSpace, sealDoc, spaceKey, spaceMark, TEAM_SPACE, type Doc, type DocOp, type DocsLink } from "./cloudDocs";
import { browserLinkStorage, loadLinkConfig } from "./deviceLink";
import { DOCS_VERSION, freshSeen, loadDocsSeen, noteDocsStart, saveDocsSeen, type DocsSeen } from "./docsState";
import type { FetchFn } from "./firestoreRest";
import { takeRepFlags } from "./flagsIncoming";
import { timedFetch } from "./lowNet";
import { parseFlagPayload, type RepFlag } from "./repFlags";
import { phoneLink } from "./repLinkState";
import { SESSIONS_COL, takeSessionHeads } from "./cloudSessions";
import { teamSelf } from "./teamSelf";

const DAY = 24 * 60 * 60 * 1000;
/** How long the server keeps them (each phone keeps what it read). */
const KEEP_DAYS: Record<string, number> = { chat: 30, flags: 3, alerts: 3, calls: 1 };
/** 🔑 The managers' card codes go after 5 minutes (CardCodeCloud.java); this is for a phone that was shut before that. */
const TEAM_KEEP_DAYS: Record<string, number> = { ...KEEP_DAYS, cardCodes: 1 };
/** Pages read in one look at most (the next look goes on). */
const MAX_PAGES = 30;

export interface DocsLook {
  /** The server answered, and what came is kept. */
  ok: boolean;
  /** Documents that came. */
  came: number;
  /** The conversations this look covered. */
  convs: string[];
  error?: string;
}

const convOf = (space: string): string => {
  const repId = repOfSpace(space);
  return repId ? repConv(repId) : TEAM_CONV;
};

function spacesOf(link: DocsLink): string[] {
  if (link.kind === "team") return [TEAM_SPACE, ...linkedReps().map(repSpace)];
  const mine = phoneLink();
  return mine ? [repSpace(mine.repId)] : [];
}

/** What is followed in a space (a rep's phone does not read his own warnings back). */
const colsIn = (space: string, link: DocsLink): string[] => ["chat", "chatRead", "who", ...(space !== TEAM_SPACE && link.kind === "team" ? ["flags"] : [])].map((name) => `${space}/${name}`);

/** What one page brought is kept. False = the phone had no room: it is taken again later. */
async function take(docs: Doc[], seen: DocsSeen): Promise<boolean> {
  const keys = new Map<string, string | null>();
  const messages: ChatMessage[] = [];
  const flags: RepFlag[] = [];
  const sentAt: Record<string, number> = {};
  for (const d of docs) {
    const cut = d.col.lastIndexOf("/");
    const [space, name] = [d.col.slice(0, cut), d.col.slice(cut + 1)];
    const repId = repOfSpace(space);
    // who wrote it is what the server says, never what the document claims
    const wrote = !repId ? undefined : d.by === REP_BY ? "rep" : "owner";
    if (name === "chatRead") {
      const at = Number(d.f.at ?? 0);
      if (Number.isFinite(at) && at > 0) saveChatSeen(convOf(space), wrote ?? d.id, at);
      continue;
    }
    if (name === "who" && wrote) {
      if (d.id === (wrote === "rep" ? "phone" : "team")) (seen.who[space] ??= {})[d.id] = { at: d.at };
      continue;
    }
    if (!keys.has(space)) keys.set(space, await spaceKey(space));
    const text = await openDoc(d.f.sealed, keys.get(space) ?? "");
    if (text === null) continue;
    if (name === "chat") {
      const m = parseChatPayload(text, convOf(space), wrote);
      if (m && m.id === d.id) messages.push(m);
    } else if (name === "flags" && repId) {
      const flag = parseFlagPayload(text, repId);
      if (!flag || flag.id !== d.id) continue;
      flags.push(flag);
      sentAt[flag.id] = Date.parse(d.created) || flag.at;
    } else if (name === "who") {
      const w = JSON.parse(text) as { name?: string; fb?: string };
      (seen.who[space] ??= {})[d.id] = { ...(w.name ? { name: w.name } : {}), ...(w.fb ? { fb: w.fb } : {}), at: d.at };
    }
  }
  return takeChatMessages(messages) && takeRepFlags(flags, sentAt).kept;
}

/** 👋 «I am on the new way»: told once in each space, and again when this phone's name changed. */
async function tell(link: DocsLink, seen: DocsSeen, spaces: string[]): Promise<void> {
  const ops: { space: string; said: string; op: DocOp }[] = [];
  for (const space of spaces) {
    if (space === TEAM_SPACE) {
      const old = loadLinkConfig(browserLinkStorage());
      const text = JSON.stringify({ name: teamSelf()?.name ?? "", ...(old ? { fb: old.memberId } : {}) });
      const key = await spaceKey(space);
      if (seen.told[space] !== text && key) ops.push({ space, said: text, op: { op: "put", col: `${space}/who`, id: link.by, f: { v: DOCS_VERSION, sealed: await sealDoc(text, key) } } });
      continue;
    }
    const id = link.kind === "team" ? "team" : "phone";
    // another phone of the team may have told him already
    if (!seen.told[space] && !seen.who[space]?.[id]) ops.push({ space, said: DOCS_VERSION, op: { op: "put", col: `${space}/who`, id, f: { v: DOCS_VERSION } } });
  }
  for (const part of docChunks(ops.map((o) => o.op))) if (!(await link.write(part)).ok) return;
  for (const o of ops) seen.told[o.space] = o.said;
}

/** 🧹 Once a day a phone of the team removes what is old. */
async function prune(link: DocsLink, seen: DocsSeen, spaces: string[], now: number): Promise<void> {
  if (link.kind !== "team" || (seen.prunedAt && now - Date.parse(seen.prunedAt) < DAY)) return;
  const ops = spaces.flatMap((space) =>
    Object.entries(space === TEAM_SPACE ? TEAM_KEEP_DAYS : KEEP_DAYS)
      .filter(([name]) => name !== (space === TEAM_SPACE ? "flags" : "alerts"))
      .map(([name, days]): DocOp => ({ op: "prune", col: `${space}/${name}`, before: new Date(now - days * DAY).toISOString() })),
  );
  for (const part of docChunks(ops)) if (!(await link.write(part)).ok) return;
  seen.prunedAt = new Date(now).toISOString();
}

interface LookOptions {
  fetchFn?: FetchFn;
  now?: () => number;
  /** Every session the team offers is told again, not only the new ones («📥 خذ جلسات الفريق»). */
  allSessions?: boolean;
}

let last: Promise<unknown> = Promise.resolve();
/** One look at a time: two that note «up to here» together would undo each other's note. */
export function lookAtDocs(o: LookOptions = {}): Promise<DocsLook> {
  const mine = last.then(() => look(o));
  last = mine.catch(() => undefined);
  return mine;
}

/**
 * 🔔 The team's sessions alone, for the background page (the app closed): what is offered since the last look, one small request. The chat
 * and the rest stay for the app (AlertWatch.java announces them): their numbers are not touched here. False = nothing could be read.
 */
export function lookAtSessions(o: LookOptions = {}): Promise<boolean> {
  const mine = last.then(() => sessionsLook(o));
  last = mine.catch(() => undefined);
  return mine;
}

async function sessionsLook({ fetchFn = timedFetch }: LookOptions): Promise<boolean> {
  const link = await docsLink(fetchFn);
  if (!link || link.kind !== "team") return false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const seen = loadDocsSeen();
    const from = seen.cur[SESSIONS_COL];
    // never read by the app on this link: the app's own first look begins it
    if (seen.mark !== link.mark || from === undefined) return false;
    const got = await link.read({ heads: [{ col: SESSIONS_COL, seq: from }], ...(from > 0 ? { not: link.by } : {}) });
    if (!got.ok) return false;
    const { seq, heads: offers = [], headSeq = seq, headMore = false } = got.value;
    // the server's database is new: the app starts over with everything
    if (seq < seen.top) return false;
    if (!takeSessionHeads(offers, from) || !(await savedToDisk())) return false;
    const now = loadDocsSeen();
    // the app looked meanwhile: what it noted stays
    if (now.mark !== link.mark) return false;
    now.cur[SESSIONS_COL] = Math.max(now.cur[SESSIONS_COL] ?? 0, headSeq);
    if (!saveDocsSeen(now)) return false;
    if (!headMore) return true;
  }
  return true;
}

async function look({ fetchFn = timedFetch, now = Date.now, allSessions = false }: LookOptions): Promise<DocsLook> {
  const link = await docsLink(fetchFn);
  if (!link) return { ok: false, came: 0, convs: [] };
  const had = loadDocsSeen();
  const seen: DocsSeen = had.mark === link.mark ? (JSON.parse(JSON.stringify(had)) as DocsSeen) : freshSeen(link.mark);
  const spaces = spacesOf(link);
  for (const space of spaces) {
    const mark = spaceMark(space);
    if (seen.marks[space] === mark) continue;
    // another key (his link was made anew, or his code came late): what could not be opened before is read again
    for (const col of Object.keys(seen.cur)) if (col.startsWith(`${space}/`)) delete seen.cur[col];
    delete seen.who[space];
    delete seen.told[space];
    seen.marks[space] = mark;
  }
  if (allSessions && seen.cur[SESSIONS_COL]) seen.cur[SESSIONS_COL] = 0;
  const cols = spaces.flatMap((space) => colsIn(space, link));
  let came = 0;
  for (let page = 0, again = false; page < MAX_PAGES; page++) {
    const after = cols.map((col) => ({ col, seq: seen.cur[col] ?? 0 }));
    const heads = link.kind === "team" ? [{ col: SESSIONS_COL, seq: seen.cur[SESSIONS_COL] ?? 0 }] : [];
    // what this phone wrote is not read back - except the first time (the app was installed again: its own messages are there)
    const got = await link.read({ after, ...(heads.length ? { heads } : {}), ...([...after, ...heads].every((a) => a.seq > 0) ? { not: link.by } : {}) });
    if (!got.ok) return { ok: false, came, convs: [], error: got.message };
    const { docs, seq, more, heads: offers = [], headSeq = seq, headMore = false } = got.value;
    if (!more && !again && seq < seen.top) {
      // the server's database is new: everything is read, and told, from the start
      Object.assign(seen, { cur: {}, who: {}, told: {}, top: 0 });
      again = true;
      continue;
    }
    if (!(await take(docs, seen)) || !(heads.length === 0 || takeSessionHeads(offers, seen.cur[SESSIONS_COL])) || !(await savedToDisk())) return { ok: false, came, convs: [], error: "ذاكرة الهاتف ممتلئة" };
    came += docs.length;
    for (const col of cols) seen.cur[col] = Math.max(seen.cur[col] ?? 0, seq);
    if (heads.length) seen.cur[SESSIONS_COL] = Math.max(seen.cur[SESSIONS_COL] ?? 0, headSeq);
    seen.top = Math.max(seen.top, seq);
    if (!saveDocsSeen(seen)) return { ok: false, came, convs: [], error: "ذاكرة الهاتف ممتلئة" };
    if (!more && !headMore) break;
  }
  noteDocsStart(now());
  await tell(link, seen, spaces);
  await prune(link, seen, spaces, now());
  saveDocsSeen(seen);
  return { ok: true, came, convs: spaces.map(convOf) };
}
