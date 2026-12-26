"use client";

/**
 * 🔐☁️ The team's Starlink sessions on the operator's Cloudflare (his Dec 24 2026 «نعم، الكل على Cloudflare»; the round itself: teamSessions.ts).
 * One document per phone and device, `t/sessions/<member>__<the device's keyed hash>`: the cookies compressed and sealed with the team's key,
 * the device's name nowhere but inside, and beside it a mark of the sign-in ticket.
 *
 * No list has to be read: what the other phones offer comes by itself, as «what is there» without its contents, with the look for the chat
 * (docsRound.ts) - seconds after they wrote it. A phone fetches a session only when it needs that one; an offer with the ticket it already
 * holds is passed over without asking the device's browser.
 *
 * The mark is `<ticket>` or `<ticket>.<time>`: a sign-in this phone had offered over Firebase before the move keeps the age it had there - an old
 * copy that is only now written here must not look newer than the sign-in another phone made yesterday.
 */

import { sha256Hex } from "./cfSync";
import { docChunks, docsLink, spaceKey, TEAM_SPACE, type DocHead, type DocOp } from "./cloudDocs";
import type { FetchFn } from "./firestoreRest";
import { timedFetch } from "./lowNet";
import { openRec, recKey, sealRec, type RepLinkKeys } from "./repLinkCrypto";
import { teamSelf } from "./teamSelf";
import { browserLinkStorage } from "./deviceLink";
import { sentOverFirebase, ticketFingerprint, type SessionOffer, type SessionStore } from "./teamSessions";

export const SESSIONS_COL = `${TEAM_SPACE}/sessions`;
/** Other phones offer something new. */
export const SESSION_OFFERS_EVENT = "starnet:session-offers";
const OFFERS = "starnet.cfSessionOffers";
const NOTES = { sent: "starnet.cfSessionsSent", taken: "starnet.cfSessionsTaken" };
/** Sessions asked for in one request. */
const ASK = 100;

/** Device → when this phone last gave its session to the team here. */
export function sentToTeam(): Record<string, { at: number } | undefined> {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(NOTES.sent) ?? "null");
    return v && typeof v === "object" ? (v as Record<string, { at: number }>) : {};
  } catch {
    return {};
  }
}

/** Member → device (its keyed hash) → when it was written, and its ticket's mark. */
export type Offers = Record<string, Record<string, [at: number, t: string]>>;

export function loadOffers(): Offers {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(OFFERS) ?? "null");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Offers) : {};
  } catch {
    return {};
  }
}

function saveOffers(offers: Offers): boolean {
  try {
    window.localStorage.setItem(OFFERS, JSON.stringify(offers));
    return true;
  } catch {
    return false;
  }
}

/**
 * What the look brought after the number `from`: 0 = all that is there (it replaces what was remembered); undefined = this place was never read
 * (another team, a new database): what this phone noted about it is void too. False = the phone had no room.
 */
export function takeSessionHeads(heads: DocHead[], from: number | undefined): boolean {
  if (heads.length === 0 && from) return true;
  const me = teamSelf()?.id;
  const offers = from ? loadOffers() : {};
  let came = 0;
  for (const h of heads) {
    const cut = h.id.indexOf("__");
    const member = h.id.slice(0, cut);
    if (cut <= 0 || member === me) continue;
    const [t = "", since] = (h.t ?? "").split(".");
    (offers[member] ??= {})[h.id.slice(cut + 2)] = [since ? Math.min(parseInt(since, 36), Date.parse(h.at)) : Date.parse(h.at), t];
    came += 1;
  }
  if (!saveOffers(offers)) return false;
  if (from === undefined) for (const key of Object.values(NOTES)) window.localStorage.removeItem(key);
  if (came > 0) window.dispatchEvent(new Event(SESSION_OFFERS_EVENT));
  return true;
}

let keysOf: { key: string; keys: RepLinkKeys } | null = null;
async function teamKeys(): Promise<RepLinkKeys | null> {
  const key = await spaceKey(TEAM_SPACE);
  if (!key) return null;
  if (keysOf?.key !== key) keysOf = { key, keys: { aes: key, mac: await sha256Hex(`starnet-sessions:${key}`) } };
  return keysOf.keys;
}

const nameOf = (id: string) => `ses:${id}`;

/** The team's place on Cloudflare; null when this phone is not in a team there. `accountIds`: every device of this phone (their hashes are known
 * from them). */
export async function cloudSessions(accountIds: string[], fetchFn: FetchFn = timedFetch): Promise<SessionStore | null> {
  const [link, keys] = [await docsLink(fetchFn), await teamKeys()];
  if (link?.kind !== "team" || !keys) return null;
  const hash = (id: string) => recKey(keys, nameOf(id));
  const mark = async (ticket: string) => (ticket ? (await recKey(keys, `ticket:${ticket}`)).slice(0, 22) : "");
  return {
    notes: NOTES,
    mark,
    async offers(pacer) {
      const offers = loadOffers();
      const by: Record<string, SessionOffer[]> = {};
      for (const id of accountIds) {
        await pacer.tick();
        const k = await hash(id);
        const list = Object.entries(offers).flatMap(([member, has]): SessionOffer[] => (has[k] ? [{ member, at: has[k][0], t: has[k][1] }] : []));
        if (list.length > 0) by[id] = list.sort((a, b) => b.at - a.at);
      }
      return { by, problems: [] };
    },
    async read(list, pacer, told) {
      const out: Record<string, Record<string, string>> = {};
      const want = new Map<string, { id: string; member: string; k: string }>();
      for (const { id, offer } of list) {
        const k = await hash(id);
        want.set(`${offer.member}__${k}`, { id, member: offer.member, k });
      }
      const gone: { member: string; k: string }[] = [];
      let left = [...want.keys()];
      while (left.length > 0) {
        const ask = left.slice(0, ASK);
        const got = await link.read({ get: ask.map((id) => ({ col: SESSIONS_COL, id })) });
        if (!got.ok) break; // no connection: they are offered still
        const came = new Set(got.value.docs.map((d) => d.id));
        for (const d of got.value.docs) {
          await pacer.tick();
          const w = want.get(d.id)!;
          try {
            out[w.id] = (await openRec<Record<string, string>>(keys, d.f.z ?? "", w.k)).value;
          } catch {
            // sealed with another key, or damaged
          }
          told();
        }
        // a long page is cut: what did not come is asked for again
        const cut = got.value.more && came.size > 0;
        if (!cut) for (const id of ask) if (!came.has(id)) gone.push(want.get(id)!);
        left = [...(cut ? ask.filter((id) => !came.has(id)) : []), ...left.slice(ASK)];
      }
      if (gone.length > 0) {
        // that phone took it back (signed out there, or the device was deleted)
        const offers = loadOffers();
        for (const { member, k } of gone) delete offers[member]?.[k];
        saveOffers(offers);
      }
      return out;
    },
    async write({ out, gone, local, sent }, pacer) {
      const ops: DocOp[] = [];
      const idAt = new Map<string, string>();
      const old = sentOverFirebase((k) => browserLinkStorage().getSetting(k));
      for (const id of out) {
        await pacer.tick();
        const doc = `${link.by}__${await hash(id)}`;
        const ticket = ticketFingerprint(local[id]);
        const since = !sent[id] && ticket && old[id]?.t === ticket ? `.${Math.max(0, Math.floor(old[id].at)).toString(36)}` : "";
        const t = `${await mark(ticket)}${since}`;
        idAt.set(doc, id);
        ops.push({ op: "put", col: SESSIONS_COL, id: doc, ...(t ? { t } : {}), f: { z: await sealRec(keys, nameOf(id), local[id]) } });
      }
      for (const id of gone) ops.push({ op: "del", col: SESSIONS_COL, id: `${link.by}__${await hash(id)}` });
      const wrote: string[] = [];
      for (const part of docChunks(ops)) {
        const r = await link.write(part);
        if (!r.ok) return { wrote, problem: r.message };
        for (const op of part) if (op.op === "put") wrote.push(idAt.get(op.id)!);
      }
      return { wrote };
    },
  };
}

/** 📋 What each phone offers there: how many devices, and the newest. */
export function offersByMember(offers: Offers = loadOffers()): Record<string, { count: number; at: number }> {
  return Object.fromEntries(
    Object.entries(offers).map(([member, has]) => {
      const ats = Object.values(has).map(([at]) => at);
      return [member, { count: ats.length, at: Math.max(0, ...ats) }];
    }),
  );
}

