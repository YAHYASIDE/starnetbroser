/**
 * 🔐 The devices' Starlink sessions shared in the link team (his Oct 31 2026 choice «نعم، مشفّرة مع الجهاز»): a device
 * one member signed into opens signed-in on the others too - like «📤 نسخ الجلسة», which keeps both signed in.
 *
 * Every 30 minutes each member reads its devices' sessions (cookies only) and sends a device's - only one signed in
 * (`isSignedInSession`, since Nov 5 2026) - when it is new, or changed and its last send is 6 hours old (cookies turn over by themselves - not a reason to send each time). Sealed
 * with the team's key and put where the team keeps them (`SessionStore`): the operator's Cloudflare since Dec 24 2026
 * (cloudSessions.ts), and Firebase before it (`firebaseSessions` below: starnet/{space}/sessions/{member}__{device} and
 * the member's index starnet/{space}/sessionIndex/{member}, device → when) - still used by a team without Cloudflare, and
 * for two weeks by a phone that was not updated. A session that came from another member goes in by itself only where this
 * phone has none for that device - a working session here is never written over; «📥 خذ جلسات الفريق» takes every newer
 * one on purpose.
 */

import type { SessionsByAccount } from "./accountBackup";
import { openText, sealText } from "./deviceSyncCrypto";
import type { LinkConfig, TeamMember } from "./deviceLink";
import { readDocument, writeDocument, type FetchFn } from "./firestoreRest";
import { timedFetch } from "./lowNet";
import { cookieNameSample, mergeSessionsStatus, SESSIONS_STATUS_KEY, type RoundNote, type RoundStage, type TakeFailure } from "./sessionsStatus";

export const SESSION_ROUND_MS = 30 * 60_000;
const RESEND_MS = 6 * 60 * 60_000;

/** What I sent: device → its fingerprint, when, and its sign-in ticket's fingerprint (`t`, since Nov 8 2026). */
export type SentSessions = Record<string, { h: string; at: number; t?: string }>;
/** What I took from the team: device → the sent time I took. */
export type TakenSessions = Record<string, number>;

/** A short fingerprint of a device's cookies (FNV-1a) - only to tell a change, never sent. */
export function sessionFingerprint(cookies: Record<string, string>): string {
  const text = JSON.stringify(Object.keys(cookies).sort().map((k) => [k, cookies[k]]));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

/** Starlink's sign-in ticket: the ASP.NET cookies `Starlink.Com.Access.V1` (or its chunks `…V1C1`, `…V1C2`) and
 * `Starlink.Com.Sso`. A ticket under another name still shows by its size: no visit leaves a 1,000-character cookie. */
import { SIGN_IN_COOKIE, TICKET_CHARS, isSignedInSession } from "./sessionTicket";

/**
 * Whether these cookies carry a Starlink sign-in - not just what any visit leaves (his Nov 5 2026 report: on «المسؤول 2»
 * every device opened signed out). A device opened once while signed out has a few cookies too; counting those as «a
 * session» kept the team's real one from ever coming in, and sent the empty one out as the newest.
 * `cookies`: address → its cookie line («a=1; b=2») - or cookie name → value.
 */
/** 🔑 A fingerprint of the sign-in ticket alone (the other cookies change at every visit): a new one = a new sign-in. */
export function ticketFingerprint(cookies: Record<string, string> | undefined): string {
  if (!cookies) return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(cookies)) {
    if (!value || !value.trim()) continue;
    if (SIGN_IN_COOKIE.test(key.trim())) parts.push(`${key}=${value}`);
    for (const part of value.split(";")) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      const name = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      if (v && (SIGN_IN_COOKIE.test(name) || v.length >= TICKET_CHARS)) parts.push(`${name}=${v}`);
    }
  }
  // the same cookie seen at several addresses (or restored in another shape) is ONE: only the set of name=value counts
  const unique = [...new Set(parts)].sort();
  return unique.length ? sessionFingerprint(Object.fromEntries(unique.map((p, i) => [String(i), p]))) : "";
}

export { isSignedInSession } from "./sessionTicket";

/** The devices whose session goes out now - only a signed-in one: a new device, a new sign-in (another ticket - his
 * Nov 8 2026 report: a device YOUBE signed into again stayed signed out on YAHYA's phone for hours), else a changed
 * session once 6 h passed (the other cookies change at every visit). */
export function sessionsToSend(local: SessionsByAccount, sent: SentSessions, now: number): string[] {
  return Object.keys(local).filter((id) => {
    const cookies = local[id];
    if (!isSignedInSession(cookies)) return false;
    const before = sent[id];
    if (!before) return true;
    if (before.t && before.t !== ticketFingerprint(cookies)) return true;
    return before.h !== sessionFingerprint(cookies!) && now - before.at >= RESEND_MS;
  });
}

/** Every member's offer of each device, newest first - so a newest one that can't be read falls back to the next phone's. */
export function sessionCandidates(indexes: { member: string; index: Record<string, number> }[]): Record<string, SessionOffer[]> {
  const out: Record<string, SessionOffer[]> = {};
  for (const { member, index } of indexes) {
    for (const [id, at] of Object.entries(index)) {
      if (!out[id]) out[id] = [];
      out[id]!.push({ member, at });
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => b.at - a.at);
  return out;
}

/**
 * The offers to try for each device, newest first: the ones newer than what I took and (signed in here) than what I sent.
 * «📥 خذ جلسات الفريق» (force) on a device signed out here tries EVERY offer of the team - a dead copy on one phone never
 * hides a working one on another (his Nov 2026 «ابحث في كل الهواتف»). A device signed in here is kept unless an offer is newer.
 */
export function candidatesToTake(
  candidates: Record<string, { member: string; at: number }[]>,
  taken: TakenSessions,
  local: SessionsByAccount,
  sent: SentSessions,
  force: boolean,
): Record<string, { member: string; at: number }[]> {
  const out: Record<string, { member: string; at: number }[]> = {};
  for (const [id, list] of Object.entries(candidates)) {
    const signedIn = isSignedInSession(local[id]);
    const kept = list.filter((c) => {
      if (!signedIn && force) return true;
      if (!signedIn) return c.at > (taken[id] ?? 0);
      return c.at > (taken[id] ?? 0) && c.at > (sent[id]?.at ?? 0);
    });
    if (kept.length > 0) out[id] = kept;
  }
  return out;
}

/**
 * What to take: the newest of each device - newer than what I took and than what I sent. Since his Nov 9 2026 report
 * («يخرجه مرات ويخرجني مرات», on any device) a phone that still holds a session takes a newer one too: when one phone
 * renews a device's sign-in, Starlink may end the copy the other phone holds - which still LOOKS signed in here (the
 * cookie is there), so it never took the new one and stayed on the sign-in page. The newest sign-in now follows to
 * every phone. A device signed out here takes the team's whatever this phone sent before (an older build sent empty
 * sessions as its own). `force` («📥 خذ جلسات الفريق») is the same rule, asked now.
 */
export function sessionsToTake(
  newest: Record<string, { member: string; at: number }>,
  taken: TakenSessions,
  local: SessionsByAccount,
  sent: SentSessions,
  _force: boolean,
): { id: string; member: string; at: number }[] {
  return Object.entries(newest)
    .filter(([id, n]) => {
      if (!isSignedInSession(local[id])) return n.at > (taken[id] ?? 0);
      return n.at > (taken[id] ?? 0) && n.at > (sent[id]?.at ?? 0);
    })
    .map(([id, n]) => ({ id, ...n }));
}

/** My sent list without the devices not signed in here (an older build sent their empty sessions) - so my index
 * never offers them to the team. */
export function cleanSent(sent: SentSessions, local: SessionsByAccount): { sent: SentSessions; dropped: number } {
  const out: SentSessions = {};
  let dropped = 0;
  for (const [id, s] of Object.entries(sent)) {
    if (isSignedInSession(local[id])) out[id] = s;
    else dropped += 1;
  }
  return { sent: out, dropped };
}

const safeId = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_");
const sessionPath = (c: LinkConfig, member: string, id: string) => `starnet/${c.spaceId}/sessions/${member}__${safeId(id)}`;
const indexPath = (c: LinkConfig, member: string) => `starnet/${c.spaceId}/sessionIndex/${member}`;

/** 🔥 The older place: the team's Firebase. `team`: whose offers to look at. */
export function firebaseSessions(config: LinkConfig, team: TeamMember[], fetchFn: FetchFn = timedFetch): SessionStore {
  const open = async (doc: { iv?: string; data?: string }) => JSON.parse(await openText({ iv: doc.iv ?? "", data: doc.data ?? "" }, config.key)) as unknown;
  return {
    notes: { sent: SENT, taken: TAKEN },
    async offers(pacer) {
      const indexes: { member: string; index: Record<string, number> }[] = [];
      const problems: string[] = [];
      for (const m of team) {
        if (m.id === config.memberId) continue;
        await pacer.now();
        const doc = await readDocument(config, indexPath(config, m.id), fetchFn);
        if (!doc.ok) problems.push(`تعذّرت قراءة فهرس ${m.name}: ${doc.message}`);
        else if (!doc.value?.iv) problems.push(`${m.name} لم يعرض أي جلسة على الخادم`);
        else {
          try {
            indexes.push({ member: m.id, index: (await open(doc.value)) as Record<string, number> });
          } catch {
            // a member's index sealed with an older key - skipped
            problems.push(`فهرس ${m.name} لا يُفك بمفتاح هذا الهاتف`);
          }
        }
      }
      return { by: sessionCandidates(indexes), problems };
    },
    // a few at a time - a full team's sessions come in a minute, not ten
    async read(list, pacer, told) {
      const got: Record<string, Record<string, string>> = {};
      for (let i = 0; i < list.length; i += 6) {
        await pacer.tick();
        await Promise.all(
          list.slice(i, i + 6).map(async ({ id, offer }) => {
            try {
              const doc = await readDocument(config, sessionPath(config, offer.member, id), fetchFn);
              if (doc.ok && doc.value?.iv) got[id] = (await open(doc.value)) as Record<string, string>;
            } catch {
              // unreadable from this phone
            } finally {
              told();
            }
          }),
        );
      }
      return got;
    },
    async write({ out, local, sent, now }, pacer) {
      for (const id of out) {
        await pacer.tick();
        const w = await writeDocument(config, sessionPath(config, config.memberId, id), { ...(await sealText(JSON.stringify(local[id]), config.key)) }, fetchFn);
        if (!w.ok) return { wrote: [], problem: w.message };
      }
      // the index of all I offer: the others learn from it alone (without it nothing written above counts)
      const index = Object.fromEntries([...Object.entries(sent).map(([id, s]) => [id, s.at]), ...out.map((id) => [id, now])]) as Record<string, number>;
      const w = await writeDocument(config, indexPath(config, config.memberId), { ...(await sealText(JSON.stringify(index), config.key)) }, fetchFn);
      return w.ok ? { wrote: out } : { wrote: [], problem: w.message };
    },
  };
}

/** What a phone of the team offers of a device: who, since when, and a mark of its sign-in ticket when the store tells it. */
export interface SessionOffer {
  member: string;
  at: number;
  t?: string;
}

/** Where the team keeps its sessions. */
export interface SessionStore {
  /** This phone's notes about it: what it sent there, what it took. */
  notes: { sent: string; taken: string };
  /** The others' offers by device, newest first - and what could not be read, in words. */
  offers(pacer: Pacer): Promise<{ by: Record<string, SessionOffer[]>; problems: string[] }>;
  /** The cookies behind these offers, by device (absent = could not be read). `told` = one more was looked at. */
  read(list: { id: string; offer: SessionOffer }[], pacer: Pacer, told: () => void): Promise<Record<string, Record<string, string>>>;
  /** Mine out (`sent` = what is there already), and what I do not hold any more away. `wrote`: the ones the others can take now. */
  write(mine: { out: string[]; gone: string[]; local: SessionsByAccount; sent: SentSessions; now: number }, pacer: Pacer): Promise<{ wrote: string[]; problem?: string }>;
  /** The mark of a ticket (an offer with the mark of my own is what I hold already). */
  mark?(ticket: string): Promise<string>;
}

export interface SessionDeps {
  store: SessionStore;
  /** The devices to look at (not deleted). */
  accountIds: string[];
  /** `onError`: told once per export chunk the phone's native side refused (its devices come back empty). */
  exportSessions(ids: string[], onError?: (message: string) => void): Promise<SessionsByAccount>;
  importSessions(sessions: SessionsByAccount): Promise<{ ok: boolean; importedCount: number }>;
  /** 🔎 Whether a device's browser here is REALLY signed in to Starlink (the hidden page the card's «فحص الجلسة» opens). Absent = never asked. */
  checkSession?(id: string): Promise<"loggedIn" | "loginRequired" | "none" | "unknown">;
  /** A session never sent from here goes out only for a device known fresh: opened here lately or read by the sync lately (an old
   * restored session still carries a ticket by name - his Dec 15 2026). Absent = every signed-in-looking session may go. */
  isFresh?(id: string): boolean;
  getSetting(key: string): string | null;
  setSetting(key: string, value: string | null): void;
  now?: number;
  /** 📊 «نقل الجلسات 45%» - sessions fetched of those to take. */
  onProgress?: (done: number, total: number) => void;
  /** ⚡ A short round about a few devices only (`accountIds` = those): nothing of the others' is dropped, the totals are not
   * the phone's (his Nov 27 2026 «الجلسات تأتي بعد وقت طويل»). */
  partial?: boolean;
  /** 🎞️ His Dec 13 2026 «جلسات الفريق (سريعة) 1790ms»: the round works in slices - after ~12 ms of work it lets the screen
   * breathe (`pause` = a macro-task, `clock` = ms). Absent = no pauses (tests, the desktop). */
  pace?: { pause(): Promise<void>; clock(): number };
}

/** The pause points of one round: `tick()` pauses only when the slice's time is used up. */
export const SESSION_SLICE_MS = 12;
export interface Pacer {
  tick(): Promise<void>;
  /** Between two phases: always lets the screen draw. */
  now(): Promise<void>;
}
export function sessionPacer(d: Pick<SessionDeps, "pace">): Pacer {
  const pace = d.pace;
  let from = pace ? pace.clock() : 0;
  return {
    async tick() {
      if (!pace) return;
      if (pace.clock() - from < SESSION_SLICE_MS) return;
      await pace.pause();
      from = pace.clock();
    },
    async now() {
      if (!pace) return;
      await pace.pause();
      from = pace.clock();
    },
  };
}

/** Why a device is still signed out here after a round (his Nov 6 2026 ask: the names, and why). */
export type MissingReason = "none" | "empty" | "stale" | "failed";

export const MISSING_REASON_TEXT: Record<MissingReason, string> = {
  none: "غير مسجّل في الهاتف الآخر أيضًا - سجّل الدخول فيه هناك أو هنا",
  empty: "وصلت جلسته فارغة",
  stale: "أُخذت جلسته ولم تعمل - سجّل الدخول فيه من جديد في أحد الهاتفين ثم «📥»",
  failed: "تعذّر جلب جلسته - أعد «📥»",
};

const SENT = "starnet.teamSessionsSent";
const TAKEN = "starnet.teamSessionsTaken";

/** What this phone sent over Firebase before the move (cloudSessions.ts: a sign-in it offered already is known, and keeps its age). */
export const sentOverFirebase = (getSetting: (key: string) => string | null): SentSessions => parse<SentSessions>(getSetting(SENT), {});

function parse<T>(text: string | null, fallback: T): T {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
}

export interface SessionRoundResult {
  ok: boolean;
  sent: number;
  taken: number;
  message: string;
  /** What this phone has: devices signed in / opened but not signed in. */
  here?: { signedIn: number; signedOut: number };
  /** Devices the other members offer a session for, and those that came empty (not put in). */
  offered?: number;
  empty?: number;
  /** Devices still signed out here, and why. */
  missing?: { id: string; reason: MissingReason }[];
  /** Devices whose own browser was not asked yet (MAX_SESSION_CHECKS a round): another short round goes on with them. */
  waiting?: number;
}

/** The line under «📥 خذ جلسات الفريق» - enough to tell where a session stops. */
export function sessionsNoteText(r: SessionRoundResult): string {
  if (!r.ok) return `⚠️ الجلسات: ${r.message}`;
  const parts = [`🔐 هنا: ${r.here?.signedIn ?? 0} مسجّلة · ${r.here?.signedOut ?? 0} بلا دخول`, `من الفريق: ${r.offered ?? 0} متاحة · أُخذت ${r.taken}`, `أُرسلت ${r.sent}`];
  if (r.empty) parts.push(`${r.empty} فارغة لم تُؤخذ`);
  return parts.join(" | ");
}

/** Devices asked about per round with the check (each opens a hidden page) - the rest fall back to the older rule. */
export const MAX_SESSION_CHECKS = 5;
/** A check's answer is reused this long. */
const CHECK_KEEP_MS = 15 * 60_000;
const PROBES = "starnet.teamSessionsProbe";

/**
 * What to do with the offers of the other members (his Dec 15 2026: «الجلسة تصل ولا تُثبَّت»):
 * - a device with no sign-in ticket here takes the newest offer (every offer with `force`);
 * - a device that LOOKS signed in here (a ticket by name - but a restored ticket lives a year in the phone, Starlink may have ended it)
 *   and has an offer newer than what I took goes to `ask`: the round checks the device's own browser, then installs over a dead
 *   session and never over a live one.
 */
export function planTakes(
  candidates: Record<string, SessionOffer[]>,
  taken: TakenSessions,
  local: SessionsByAccount,
  force: boolean,
): { take: Record<string, SessionOffer[]>; ask: Record<string, SessionOffer[]> } {
  const take: Record<string, SessionOffer[]> = {};
  const ask: Record<string, SessionOffer[]> = {};
  for (const [id, list] of Object.entries(candidates)) {
    const newer = list.filter((c) => c.at > (taken[id] ?? 0));
    if (!isSignedInSession(local[id])) {
      const kept = force ? list : newer;
      if (kept.length > 0) take[id] = kept;
    } else if (newer.length > 0) ask[id] = newer;
  }
  return { take, ask };
}

/** One sessions round. `force` = «📥 خذ جلسات الفريق». Never throws. */
export async function runSessionRound(d: SessionDeps, force = false): Promise<SessionRoundResult> {
  const now = d.now ?? Date.now();
  const { store } = d;
  const pacer = sessionPacer(d);
  // 🔐 where this round got to (lib/sessionsStatus.ts: shown under «👥 جلسات ودردشة الفريق»)
  const started = Date.now();
  let stage: RoundStage = "export";
  const stats = { asked: d.accountIds.length, withCookies: 0, withTicket: 0, noTicket: 0, chunksFailed: 0, noTicketSample: undefined as string | undefined };
  const note = (at: RoundStage, message: string) =>
    writeStatus(d, {
      round: { at: Date.now(), kind: d.partial ? "fast" : "full", stage: at, message, ...stats, ms: Date.now() - started } satisfies RoundNote,
    });
  try {
    const local = await d.exportSessions(d.accountIds, () => {
      stats.chunksFailed += 1;
    });
    for (const cookies of Object.values(local)) {
      if (!cookies || Object.keys(cookies).length === 0) continue;
      stats.withCookies += 1;
      if (isSignedInSession(cookies)) stats.withTicket += 1;
      else {
        stats.noTicket += 1;
        stats.noTicketSample ??= cookieNameSample(cookies) || undefined;
      }
    }
    await pacer.now();
    const before = parse<SentSessions>(d.getSetting(store.notes.sent), {});
    // a partial round sees a few devices only, and a chunk the phone could not read comes back empty: nothing is dropped for those
    const sent = d.partial || stats.chunksFailed > 0 ? before : cleanSent(before, local).sent;
    const gone = Object.keys(before).filter((id) => !sent[id]);
    const taken = parse<TakenSessions>(d.getSetting(store.notes.taken), {});

    // 1. Theirs: what the other members offer (read first - what I take is decided BEFORE what I send)
    stage = "read";
    const { by: candidates, problems: readProblems } = await store.offers(pacer);
    await pacer.now();
    const wanted = new Set(d.accountIds);
    // offers for devices this phone does not have under that id (told on the card: a device with another id never gets its session)
    const foreign = d.partial ? 0 : Object.keys(candidates).filter((id) => !wanted.has(id)).length;
    await pacer.tick();
    const mine = Object.fromEntries(Object.entries(candidates).filter(([id]) => wanted.has(id)));
    const plan = planTakes(mine, taken, local, force);
    const failures: TakeFailure[] = [];
    let waiting = 0;
    const take: { id: string; list: SessionOffer[] }[] = Object.entries(plan.take).map(([id, list]) => ({ id, list }));

    // 2. A device that looks signed in here and is offered a newer session: ask its own browser (never write over a live one)
    stage = "take";
    if (Object.keys(plan.ask).length > 0) {
      const probes = parse<Record<string, { at: number; status: string }>>(d.getSetting(PROBES), {});
      let budget = MAX_SESSION_CHECKS;
      let declined = false;
      for (const [id, list] of Object.entries(plan.ask)) {
        const newest = Math.max(...list.map((c) => c.at));
        // the newest sign-in offered is the one this phone holds: nothing to ask, nothing to take
        if (store.mark && list[0]!.t && list[0]!.t === (await store.mark(ticketFingerprint(local[id])))) {
          taken[id] = newest;
          declined = true;
          continue;
        }
        let status = probes[id] && now - probes[id]!.at < CHECK_KEEP_MS ? probes[id]!.status : "";
        if (!status && d.checkSession && budget > 0) {
          budget -= 1;
          await pacer.now();
          try {
            status = await d.checkSession(id);
          } catch {
            status = "unknown";
          }
          probes[id] = { at: now, status };
        }
        if (status === "loggedIn") {
          failures.push({ id, reason: "keptSignedIn" });
          // declined: not asked again until a NEWER offer comes
          taken[id] = newest;
          declined = true;
        } else if (status === "loginRequired") {
          take.push({ id, list });
        } else {
          if (!status && d.checkSession) waiting += 1;
          // not asked (the round's few checks are used) or no answer: my copy stays, as it did before this check existed - it is
          // asked in a later round (an answer is kept 15 minutes, «no answer» never is)
          failures.push({ id, reason: "unverified" });
          delete probes[id];
        }
      }
      if (declined) d.setSetting(store.notes.taken, JSON.stringify(taken));
      try {
        d.setSetting(PROBES, JSON.stringify(Object.fromEntries(Object.entries(probes).filter(([, v]) => now - v.at < 24 * 60 * 60_000))));
      } catch {
        // only a cache
      }
    }
    const taking = new Set(take.map((t) => t.id));

    // 3. Mine out - never a device I am about to take, and a session never sent from here only when the device is known fresh
    stage = "send";
    const out = sessionsToSend(local, sent, now).filter((id) => !taking.has(id) && (sent[id] !== undefined || !d.isFresh || d.isFresh(id)));
    await pacer.tick();
    if (out.length > 0 || gone.length > 0) {
      const w = await store.write({ out, gone, local, sent, now }, pacer);
      for (const id of w.wrote) sent[id] = { h: sessionFingerprint(local[id]!), at: now, t: ticketFingerprint(local[id]) };
      if (!w.problem || w.wrote.length > 0) d.setSetting(store.notes.sent, JSON.stringify(sent));
      if (w.wrote.length > 0) writeStatus(d, { send: { at: Date.now(), count: w.wrote.length } });
      if (w.problem) {
        note("send", `رفض الخادم كتابة الجلسات: ${w.problem}`);
        return { ok: false, sent: w.wrote.length, taken: 0, message: w.problem };
      }
    }

    // 4. Theirs in: the newest offer of each device first; one that is unreadable or empty falls back to the next phone's
    stage = "take";
    const incoming: SessionsByAccount = {};
    const why: Record<string, MissingReason> = {};
    let done = 0;
    d.onProgress?.(0, take.length);
    for (let nth = 0, left = take; left.length > 0; nth++) {
      const ask = left.filter((t) => t.list[nth]).map((t) => ({ id: t.id, offer: t.list[nth]! }));
      const got = ask.length > 0 ? await store.read(ask, pacer, () => nth === 0 && d.onProgress?.(++done, take.length)) : {};
      for (const { id, offer } of ask) {
        const cookies = got[id];
        // an empty session another phone sent (an older build) is never put in - it would sign this one out
        if (cookies && isSignedInSession(cookies)) {
          incoming[id] = cookies;
          taken[id] = offer.at;
          delete why[id];
        } else why[id] = cookies || why[id] === "empty" ? "empty" : "failed";
      }
      left = left.filter((t) => !incoming[t.id] && t.list.length > nth + 1);
    }
    for (const [id, reason] of Object.entries(why)) failures.push({ id, reason: reason === "empty" ? "empty" : "failed" });
    let imported = 0;
    stage = "import";
    await pacer.now();
    const incomingCount = Object.keys(incoming).length;
    if (incomingCount > 0) {
      // the same restore «📋 لصق جلسة» uses - over what the device holds here (a dead copy included)
      const r = await d.importSessions(incoming);
      await pacer.now();
      imported = r.importedCount;
      if (!r.ok) for (const id of Object.keys(incoming)) failures.push({ id, reason: "notImported" });
      if (r.ok) {
        d.setSetting(store.notes.taken, JSON.stringify(taken));
        // what came in is not sent back as mine: remembered as the phone will report it from now on (its own shape after the
        // restore), so the next round finds nothing "changed" (his Dec 15 2026: 1,226 writes from one phone in a day)
        let after: SessionsByAccount = {};
        try {
          after = await d.exportSessions(Object.keys(incoming));
        } catch {
          after = {};
        }
        for (const [id, cookies] of Object.entries(incoming)) {
          const seen = after[id] && Object.keys(after[id]!).length > 0 ? after[id]! : cookies;
          sent[id] = { h: sessionFingerprint(seen), at: taken[id]!, t: ticketFingerprint(isSignedInSession(seen) ? seen : cookies) };
        }
        d.setSetting(store.notes.sent, JSON.stringify(sent));
      }
    }
    // what this phone has now - the ones just put in count as signed in
    if (take.length > 0 || failures.length > 0) {
      writeStatus(d, {
        take: { at: Date.now(), offered: Object.keys(plan.take).length + Object.keys(plan.ask).length, fetched: incomingCount, imported, notKept: Math.max(0, incomingCount - imported), foreign, failures },
      });
    }
    const now_ = { ...local, ...(imported > 0 ? incoming : {}) };
    const signedIn = d.accountIds.filter((id) => isSignedInSession(now_[id])).length;
    const missing = d.accountIds
      .filter((id) => !isSignedInSession(now_[id]))
      .map((id) => ({ id, reason: why[id] ?? (candidates[id] ? "stale" : "none") }) as { id: string; reason: MissingReason });
    stage = "done";
    note(
      "done",
      [
        `أُرسل ${out.length}`,
        `أُخذ ${imported}`,
        ...(readProblems.length > 0 ? [readProblems.slice(0, 2).join("؛ ")] : []),
        ...(stats.noTicket > 0 && out.length === 0 ? [`${stats.noTicket} جهاز فيه كوكيز لكن لم تُعرف تذكرة دخوله فلم يُرسل`] : []),
      ].join(" · "),
    );
    return {
      ok: true,
      sent: out.length,
      taken: imported,
      message: "✓",
      here: { signedIn, signedOut: d.accountIds.length - signedIn },
      offered: Object.keys(candidates).filter((id) => wanted.has(id)).length,
      empty: Object.values(why).filter((reason) => reason === "empty").length,
      missing,
      ...(waiting > 0 ? { waiting } : {}),
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "تعذّر نقل الجلسات";
    note(stage === "done" ? "error" : stage, `خطأ: ${message}`);
    return { ok: false, sent: 0, taken: 0, message };
  }
}

/** Keeps a part of the last rounds' status on this phone (never throws; never a cookie value). */
function writeStatus(d: Pick<SessionDeps, "getSetting" | "setSetting">, part: Parameters<typeof mergeSessionsStatus>[1]): void {
  try {
    d.setSetting(SESSIONS_STATUS_KEY, mergeSessionsStatus(d.getSetting(SESSIONS_STATUS_KEY), part));
  } catch {
    // the status is only a note
  }
}

/** A round that did not run, and why (a skipped periodic round used to leave no trace at all). */
export function noteSessionsSkipped(d: Pick<SessionDeps, "getSetting" | "setSetting">, kind: "full" | "fast", message: string, now: number = Date.now()): void {
  writeStatus(d, { round: { at: now, kind, stage: "skipped", message, asked: 0, withCookies: 0, withTicket: 0, noTicket: 0, chunksFailed: 0, ms: 0 } });
}

/** How long a device he opened stays «recent» for the fast send. */
export const FAST_RECENT_MS = 30 * 60_000;

/**
 * ⚡ His Nov 27 2026 «الأجهزة بيني وبين المشرفين لا تأتيهم الجلسات إلا بعد وقت طويل - لا فائدة من جهاز بلا جلسته»: the full round reads
 * EVERY device's cookies (943 of them) and runs every 30 minutes, so a session waited for the sender's round, then for the
 * receiver's. This round looks at a few devices only: `touched` (the ones he just opened - a new sign-in goes out at once) and
 * the ones the other members offer newer than what this phone took (cheap: only their index documents are read first). Nothing
 * to do = no work at all.
 */
export async function runFastSessionRound(d: SessionDeps, touched: string[]): Promise<SessionRoundResult> {
  const pacer = sessionPacer(d);
  try {
    const wanted = new Set(d.accountIds);
    const ids = new Set(touched.filter((id) => wanted.has(id)));
    const taken = parse<TakenSessions>(d.getSetting(d.store.notes.taken), {});
    await pacer.now();
    const { by, problems } = await d.store.offers(pacer);
    // a look that could not read the team's offers is worth a line (a quiet look leaves none)
    if (problems.length > 0) noteSessionsSkipped(d, "fast", problems.slice(0, 2).join("؛ "));
    await pacer.now();
    for (const [id, list] of Object.entries(by)) if (wanted.has(id) && list[0]!.at > (taken[id] ?? 0)) ids.add(id);
    await pacer.tick();
    if (ids.size === 0) return { ok: true, sent: 0, taken: 0, message: "✓" };
    return await runSessionRound({ ...d, accountIds: [...ids], partial: true }, false);
  } catch (e) {
    return { ok: false, sent: 0, taken: 0, message: e instanceof Error ? e.message : "تعذّر نقل الجلسات" };
  }
}

/** What the devices hold is read once for all the places: only what a round put in is read again. */
function readOnce(d: Pick<SessionDeps, "exportSessions" | "importSessions">): Pick<SessionDeps, "exportSessions" | "importSessions"> {
  const have: SessionsByAccount = {};
  const read = new Set<string>();
  const refused: string[] = [];
  return {
    async exportSessions(ids, onError) {
      const need = ids.filter((id) => !read.has(id));
      if (need.length > 0) {
        Object.assign(have, await d.exportSessions(need, (m) => refused.push(m)));
        for (const id of need) read.add(id);
      }
      for (const m of refused) onError?.(m);
      return Object.fromEntries(ids.flatMap((id) => (have[id] ? [[id, have[id]]] : [])));
    },
    async importSessions(sessions) {
      const r = await d.importSessions(sessions);
      for (const id of Object.keys(sessions)) {
        read.delete(id);
        delete have[id];
      }
      return r;
    },
  };
}

/** The round in every place the team's phones look at: the operator's Cloudflare and, while a phone was not updated, the older Firebase before
 * it (the one that is shown is the last). `touched` = the fast one. */
export async function runSessionPlaces(d: Omit<SessionDeps, "store">, places: SessionStore[], how: { force?: boolean; touched?: string[] } = {}): Promise<SessionRoundResult> {
  const deps = places.length > 1 ? { ...d, ...readOnce(d) } : d;
  const done: SessionRoundResult[] = [];
  for (const store of places) done.push(how.touched ? await runFastSessionRound({ ...deps, store }, how.touched) : await runSessionRound({ ...deps, store }, how.force));
  const last = done[done.length - 1] ?? { ok: false, sent: 0, taken: 0, message: "لا مكان للجلسات" };
  return { ...last, taken: done.reduce((n, r) => n + r.taken, 0) };
}

/**
 * 🔍 «افحص الجلسات» (his Nov 29 2026 «ما زالت الجلسات لا تأتي منهم وإليهم وصراعات كثيرة»): what each member has offered on the
 * server (how many devices' sessions, the newest send) and what this phone sent / took - so we see where a session stops
 * instead of guessing. Counts and times only; never a cookie. Never throws.
 */
export async function diagnoseSessions(
  config: LinkConfig,
  team: TeamMember[],
  getSetting: (key: string) => string | null,
  fetchFn: FetchFn = timedFetch,
  now = Date.now(),
  stopAfterMs = Number.POSITIVE_INFINITY,
): Promise<string[]> {
  const lines: string[] = [];
  const started = Date.now();
  const ago = (at: number) => {
    const min = Math.max(0, Math.round((now - at) / 60_000));
    return min < 60 ? `منذ ${min} د` : min < 1440 ? `منذ ${Math.round(min / 60)} س` : `منذ ${Math.round(min / 1440)} يوم`;
  };
  const sent = parse<SentSessions>(getSetting(SENT), {});
  const taken = parse<TakenSessions>(getSetting(TAKEN), {});
  lines.push(`هذا الهاتف: أرسل ${Object.keys(sent).length} جلسة · أخذ ${Object.keys(taken).length}`);
  const newestSent = Math.max(0, ...Object.values(sent).map((x) => x.at));
  if (newestSent) lines.push(`آخر ما أرسله هذا الهاتف: ${ago(newestSent)}`);
  for (const m of team) {
    if (m.id === config.memberId) continue;
    if (Date.now() - started >= stopAfterMs) {
      lines.push("توقف الفحص: الوقت المحدد انتهى (أعد الفحص لاحقًا)");
      break;
    }
    let doc: Awaited<ReturnType<typeof readDocument>>;
    try {
      doc = await readDocument(config, indexPath(config, m.id), fetchFn);
    } catch {
      lines.push(`${m.name}: لا اتصال بالخادم الآن`);
      continue;
    }
    if (!doc.ok) {
      lines.push(`${m.name}: ${doc.message}`);
      continue;
    }
    if (!doc.value?.iv) {
      lines.push(`${m.name}: لم يعرض أي جلسة على الخادم بعد`);
      continue;
    }
    try {
      const index = JSON.parse(await openText({ iv: doc.value.iv, data: doc.value.data ?? "" }, config.key)) as Record<string, number>;
      const ats = Object.values(index);
      const newer = Object.entries(index).filter(([id, at]) => at > (taken[id] ?? 0) && at > (sent[id]?.at ?? 0)).length;
      lines.push(`${m.name}: يعرض ${ats.length} جلسة · آخر إرسال ${ats.length ? ago(Math.max(...ats)) : "-"} · أحدث مما عندي: ${newer}`);
    } catch {
      lines.push(`${m.name}: تعذّر فك فهرسه (مفتاح مختلف؟)`);
    }
  }
  if (team.filter((m) => m.id !== config.memberId).length === 0) lines.push("لا يرى هذا الهاتف عضواً آخر في الفريق");
  return lines;
}

