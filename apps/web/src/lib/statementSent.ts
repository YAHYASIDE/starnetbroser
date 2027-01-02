/**
 * 📄 «كشف غير مرسلة» (his Dec 9 2026 ask, answered «نعم»): the devices that got an operation after their customer's last
 * statement went out. Which statement went out, and when, is kept as `starnet_statement_sent_v1` - one time per device,
 * so the team link merges it per device and every phone shows the same box. Pure, plus a tiny storage wrapper.
 */
import type { LedgerByAccount } from "./ledgerStore";

export const STATEMENT_SENT_KEY = "starnet_statement_sent_v1";
/** Fired after a statement was marked sent here (the home view reads the marks again). */
export const STATEMENT_SENT_EVENT = "starnet:statement-sent";

/** device account id → when its statement was last sent (ISO time). */
export type StatementSentMarks = Record<string, string>;

export function parseStatementSent(raw: string | null): StatementSentMarks {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: StatementSentMarks = {};
    for (const [id, at] of Object.entries(parsed)) {
      if (typeof at === "string" && Number.isFinite(Date.parse(at))) out[id] = at;
    }
    return out;
  } catch {
    return {};
  }
}

/** The devices with at least one operation recorded after their last statement (a device never sent counts too). Pure. */
export function unsentAccountIds(ledger: LedgerByAccount, marks: StatementSentMarks, accountIds: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const id of accountIds) {
    const entries = ledger[id] ?? [];
    if (entries.length === 0) continue;
    const sent = marks[id];
    if (!sent) {
      out.add(id);
      continue;
    }
    const sentAt = Date.parse(sent);
    if (entries.some((e) => Date.parse(e.createdAt) > sentAt)) out.add(id);
  }
  return out;
}

/** The first time the box is used on a phone: every device that has operations today counts as sent now, so the box starts
 * empty instead of listing the whole history. Pure. */
export function seedStatementSent(ledger: LedgerByAccount, marks: StatementSentMarks, now: string): StatementSentMarks {
  const next = { ...marks };
  for (const id of Object.keys(ledger)) {
    if (!next[id] && (ledger[id]?.length ?? 0) > 0) next[id] = now;
  }
  return next;
}

function read(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(STATEMENT_SENT_KEY);
  } catch {
    return null;
  }
}

export function loadStatementSent(): StatementSentMarks {
  return parseStatementSent(read());
}

/** Seeds the marks once (when the key does not exist yet), then returns them. */
export function ensureStatementSent(ledger: LedgerByAccount | (() => LedgerByAccount), now: string): StatementSentMarks {
  const raw = read();
  if (raw === null) {
    // a function: the (big) ledger is read only when there is something to seed
    const seeded = seedStatementSent(typeof ledger === "function" ? ledger() : ledger, {}, now);
    save(seeded);
    return seeded;
  }
  return parseStatementSent(raw);
}

function save(marks: StatementSentMarks): void {
  try {
    window.localStorage.setItem(STATEMENT_SENT_KEY, JSON.stringify(marks));
  } catch {
    // storage full or unavailable - the mark is missed, the next statement sends it again
  }
}

/** 📤 To whom the last statement of a device went out (his Dec 19 2026 ask): a rep's customer's statement is sent to the rep OR to the
 * customer himself, by his choice each time. Kept beside the time (`starnet_statement_sent_v1` stays as it was). */
export const STATEMENT_SENT_TO_KEY = "starnet_statement_sent_to_v1";
export type StatementRecipient = "rep" | "customer";
export type StatementSentTo = Record<string, StatementRecipient>;

export function parseStatementSentTo(raw: string | null): StatementSentTo {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: StatementSentTo = {};
    for (const [id, to] of Object.entries(parsed)) if (to === "rep" || to === "customer") out[id] = to;
    return out;
  } catch {
    return {};
  }
}

export function loadStatementSentTo(): StatementSentTo {
  try {
    return typeof window === "undefined" ? {} : parseStatementSentTo(window.localStorage.getItem(STATEMENT_SENT_TO_KEY));
  } catch {
    return {};
  }
}

/** «· أُرسل للمندوب / للزبون» - the words beside the last-sent time (empty when it was never recorded). */
export function sentToLabel(to: StatementRecipient | undefined): string {
  return to === "rep" ? "أُرسل للمندوب" : to === "customer" ? "أُرسل للزبون" : "";
}

/** A statement of this device went out now (WhatsApp or image), to `to` (omit it for a customer with no rep: nothing recorded). */
export function markStatementSent(accountId: string, to?: StatementRecipient, at: string = new Date().toISOString()): void {
  try {
    save({ ...loadStatementSent(), [accountId]: at });
    if (to) window.localStorage.setItem(STATEMENT_SENT_TO_KEY, JSON.stringify({ ...loadStatementSentTo(), [accountId]: to }));
    else {
      const next = loadStatementSentTo();
      if (accountId in next) {
        delete next[accountId];
        window.localStorage.setItem(STATEMENT_SENT_TO_KEY, JSON.stringify(next));
      }
    }
    window.dispatchEvent(new Event(STATEMENT_SENT_EVENT));
  } catch {
    // no window (tests) - nothing to mark
  }
}

/** The operations of a device after its last sent statement (all of them when it was never sent). Pure. */
export function operationsSinceSent(entries: { createdAt: string }[], sentAt: string | undefined): number {
  if (!sentAt) return entries.length;
  const sent = Date.parse(sentAt);
  return entries.filter((e) => Date.parse(e.createdAt) > sent).length;
}
