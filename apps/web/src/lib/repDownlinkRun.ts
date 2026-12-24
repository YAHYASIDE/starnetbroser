"use client";

/**
 * 📥🔁 The network / storage part of phase 2 (pure rules: repDownlink.ts):
 *  - the OPERATOR's phone builds each rep's read-only snapshot and puts it in his Cloudflare inbox when it changed (`pushInboxes`),
 *    and takes the rep's renewal requests (`handleRenewRow`), decides them (`decideRenewalRequest`);
 *  - the REP's phone reads his own inbox (`pullRepInbox`), applies the rates, and asks for a renewal (`requestRenewal`).
 * Nothing here writes a payment, a shipment or a settlement on either side.
 */

import { businessSignature, refreshDue } from "./changeSignal";
import { encryptBackup, WrongPasswordError } from "./backupCrypto";
import { cfCall, type CfConfig } from "./cfSync";
import { loadClientStore } from "./clientStore";
import { getCurrency, loadCurrencyStore, saveCurrencyStore, type CurrencyStore } from "./currencyStore";
import { loadDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { announce } from "./appEvents";
import { loadInvoices } from "./invoiceStore";
import { loadLedgerStore } from "./ledgerStore";
import { timedFetch } from "./lowNet";
import { autoCurrencyOf } from "./partyCurrency";
import { loadPartyCurrencyContext } from "./partyCurrencyData";
import { makeRepConverter, splitRepRecords } from "./repAccount";
import { loadRepBook } from "./repClients";
import {
  buildRepInbox, decideRenewal, latestDeviceShares, inboxSignature, leakProblems, mergeRenewalStates, openInbox, receiveRenewal, refuseRenewal, sealInbox,
  type InboxRenewal, type RenewRequest, type RepInbox,
} from "./repDownlink";
import { repDeviceCode } from "./repDeviceTransfer";
import { REP_LINK_NOW_EVENT, repLinkOn, repPhoneId } from "./repLinkState";
import { repPosition } from "./repPosition";
import { applyRepRatePlans } from "./repRates";
import { listRepDeviceCommissions, listRepresentatives, loadRepresentativeStore, loadRepSettlements, type Representative } from "./repStore";
import { REP_TEAM_NOW_EVENT, repOnLink } from "./repSyncStore";
import { repCurrencyOf } from "./repWallets";

export const REP_DOWNLINK_EVENT = "starnet:rep-downlink";

const INBOX_KEY = "starnet.repInbox";
export const RENEW_STATES_KEY = "starnet.repRenewals";
const PUSHED_KEY = "starnet.repInboxPushed";
/** Business data (backed up, and shared by the team's phones): the renewal requests. */
export const RENEW_KEY = "starnet_rep_renew_v1";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const tell = () => window.dispatchEvent(new Event(REP_DOWNLINK_EVENT));

// ---------------------------------------------------------------- the operator's phone

export function loadRenewRequests(): RenewRequest[] {
  const parsed = readJson<{ requests?: RenewRequest[] }>(RENEW_KEY, {});
  return Array.isArray(parsed.requests) ? parsed.requests : [];
}

function saveRenewRequests(requests: RenewRequest[]): void {
  writeJson(RENEW_KEY, { requests: requests.slice(-300) });
  tell();
}

/** 🔁 One «renew» message from a rep's box: the request is added (alert at once) - it changes no device and records no money. */
export async function handleRenewRow(row: { id: string; repId: string; data: string }, now: Date): Promise<"done" | "retry"> {
  const code = repDeviceCode(row.repId);
  const rep = loadRepresentativeStore()[row.repId];
  if (!code || !rep) return "done";
  let msg: { id?: unknown; deviceId?: unknown; at?: unknown; repId?: unknown };
  try {
    const { decryptBackup } = await import("./backupCrypto");
    msg = (await decryptBackup(JSON.parse(row.data), code)) as typeof msg;
  } catch (err) {
    if (err instanceof WrongPasswordError) announce(`🚫 طلب تجديد من ${rep.name} لا يفتحه رمزه`, "/representatives", now.getTime());
    return "done";
  }
  if (msg.repId !== row.repId || typeof msg.id !== "string" || typeof msg.deviceId !== "string" || typeof msg.at !== "string") return "done";
  takeRenewal(row.repId, rep.name, { id: msg.id, deviceId: msg.deviceId, at: msg.at }, now);
  return "done";
}

/** 🔁 One request of a rep's, already opened: added (and told at once), or refused with the reason his phone shows. */
export function takeRenewal(repId: string, repName: string, msg: { id: string; deviceId: string; at: string }, now: Date): void {
  const taken = receiveRenewal(loadRenewRequests(), msg, repId, loadDemoAccounts(demoAccounts), loadClientStore());
  if (!taken.ok) {
    if (!taken.duplicate && taken.toRep) {
      saveRenewRequests(refuseRenewal(loadRenewRequests(), msg, repId, taken.toRep, now));
      announce(`⚠️ طلب تجديد من ${repName} لم يُقبل: ${taken.reason} - وصله الرفض مع السبب`, "/representatives", now.getTime());
    }
    return;
  }
  saveRenewRequests(taken.list);
  const r = taken.request;
  announce(`🔁 ${repName} يطلب تجديد جهاز «${r.deviceName}»${r.customerName ? ` (${r.customerName})` : ""}${r.renewalDate ? ` · التجديد ${r.renewalDate}` : ""}`, "/representatives", now.getTime());
}

/** ✅ تم التجديد / ❌ رفض (with a reason): the rep sees it in his next snapshot (pushed at once). */
export async function decideRenewalRequest(id: string, decision: "done" | "rejected", reason: string, cfg: Pick<CfConfig, "url" | "secret"> | null, tokens: Record<string, string>, now: Date = new Date()): Promise<void> {
  saveRenewRequests(decideRenewal(loadRenewRequests(), id, decision, reason, now));
  window.dispatchEvent(new Event(REP_TEAM_NOW_EVENT));
  if (cfg) await pushInboxes(cfg, tokens, now, true).catch(() => undefined);
}

function repConverter(rep: Representative, rates: Record<string, number | undefined>) {
  const ctx = loadPartyCurrencyContext();
  const c = repCurrencyOf(rep, autoCurrencyOf("rep", rep.id, ctx));
  return makeRepConverter([c ?? "MRU"], rates);
}

/** One rep's snapshot, from the operator's data as it is now. */
export function repInboxNow(rep: Representative, allReps: Representative[], now: Date): RepInbox {
  const currencies = loadCurrencyStore();
  const rates: Record<string, number | undefined> = {};
  for (const c of Object.values(currencies)) rates[c.code] = c.rateFromUsd;
  rates.MRU = getCurrency(currencies, "MRU")?.rateFromUsd;
  rates.SIFA = getCurrency(currencies, "SIFA")?.rateFromUsd;
  const accounts = loadDemoAccounts(demoAccounts);
  const clients = loadClientStore();
  const ledger = applyRepRatePlans(loadLedgerStore(), allReps).ledger;
  const convert = repConverter(rep, rates);
  const position = repPosition({
    rep,
    clients,
    accounts,
    ledgerStore: ledger,
    book: loadRepBook(),
    invoices: loadInvoices(),
    settlements: loadRepSettlements(),
    convert,
  });
  // 💰 his commission on each device (latest shipment since his reset) - his share only, never the cost or our profit
  const shipments = splitRepRecords(rep, { deviceRows: listRepDeviceCommissions(rep.id, ledger), invoices: [], settlements: [] }, "active").deviceRows;
  const deviceShares = latestDeviceShares(shipments, (usd) => convert(usd, "USD"));
  return buildRepInbox({
    repId: rep.id,
    now,
    accounts,
    clients,
    ledger: loadLedgerStore() as never,
    currencies: currencies as never,
    position: {
      customers: position.customers.map((r) => ({ clientId: r.clientId, book: r.book })),
      share: position.share,
      shareBalance: position.shareBalance,
      expectedShare: position.expectedShare,
      expectedCount: position.expectedCount,
      owedByDevice: Object.fromEntries(position.owedByDevice),
      deviceShares,
    },
    renewals: loadRenewRequests(),
  });
}

let lastPushRound = 0;
const PUSH_EVERY_MS = 120_000;
const REFRESH_MS = 6 * 3_600_000;
/** ⚡ The data the last full build saw (his Dec 21 2026 audit: every 2 minutes each linked rep's snapshot was rebuilt from
 * all the data in one block, even when nothing had changed). Rebuilt when a store changed, or after REBUILD_MS (the
 * snapshot also depends on the day). */
let lastBuilt: { signal: Map<string, string>; at: number } | null = null;
const REBUILD_MS = 30 * 60_000;

/** Puts each linked rep's CHANGED snapshot in his inbox (sealed with his device code). Rate-limited; `force` skips the limit,
 * `resend` sends it even unchanged (his phone takes it again). Returns the reps it went to. A rep whose phone speaks the second version of
 * the link gets his from there (repLinkTeam.ts). */
export async function pushInboxes(cfg: Pick<CfConfig, "url" | "secret">, tokens: Record<string, string>, now: Date = new Date(), force = false, resend = false): Promise<string[]> {
  if (!force && now.getTime() - lastPushRound < PUSH_EVERY_MS) return [];
  lastPushRound = now.getTime();
  const signal = businessSignature(window.localStorage, { reps: Object.keys(tokens).sort().join(","), codes: Object.keys(tokens).map((id) => (repDeviceCode(id) ? "1" : "0")).join("") });
  if (!force && !refreshDue(lastBuilt, signal, now.getTime(), REBUILD_MS)) return [];
  let clean = true;
  const store = loadRepresentativeStore();
  const reps = listRepresentatives(store);
  const pushed = readJson<Record<string, { sig: string; at: string }>>(PUSHED_KEY, {});
  const sent: string[] = [];
  for (const rep of reps) {
    if (!tokens[rep.id] || repOnLink(rep.id)) continue;
    const code = repDeviceCode(rep.id);
    if (!code) continue;
    try {
      const inbox = repInboxNow(rep, reps, now);
      // the last check before anything leaves: a leaking snapshot is never sent
      if (leakProblems(inbox).length > 0) continue;
      const sig = inboxSignature(inbox);
      const before = pushed[rep.id];
      if (!resend && before && before.sig === sig && now.getTime() - Date.parse(before.at) < REFRESH_MS) continue;
      const data = await sealInbox(inbox, code);
      const got = await cfCall(cfg, "POST", "/v1/rep/inbox", timedFetch, { body: { repId: rep.id, at: inbox.at, data } });
      if (!got.ok) {
        clean = false;
        continue;
      }
      pushed[rep.id] = { sig, at: inbox.at };
      sent.push(rep.id);
    } catch {
      // next round
      clean = false;
    }
    // the screen gets a turn between two reps
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  writeJson(PUSHED_KEY, pushed);
  // a round that could not send everything is tried again next time, changed or not
  if (clean) lastBuilt = { signal, at: now.getTime() };
  return sent;
}

// ---------------------------------------------------------------- the rep's phone

export interface StoredInbox {
  /** The server's time of the snapshot (what `since` is compared with). */
  at: string;
  /** When this phone got it. */
  gotAt: string;
  inbox: RepInbox;
}

export function loadRepInbox(): StoredInbox | null {
  const parsed = readJson<Partial<StoredInbox> | null>(INBOX_KEY, null);
  return parsed && parsed.inbox && parsed.at ? (parsed as StoredInbox) : null;
}

export function loadRenewStates(): Record<string, InboxRenewal> {
  return readJson<Record<string, InboxRenewal>>(RENEW_STATES_KEY, {});
}

/** The operator's rates, as the rep's read-only «💱 العملات» (his rule: the same rates exactly, updated by the operator). */
export function applyInboxRates(store: CurrencyStore, inbox: RepInbox): CurrencyStore {
  const next: CurrencyStore = { ...store };
  for (const c of Object.values(inbox.currencies)) {
    const have = next[c.code];
    if (have && have.rateFromUsd === c.rateFromUsd && have.name === c.name && have.symbol === c.symbol && have.enabled === (c.enabled !== false)) continue;
    next[c.code] = { ...(have ?? {}), code: c.code, name: c.name, symbol: c.symbol, rateFromUsd: c.rateFromUsd, updatedAt: c.updatedAt ?? inbox.at, enabled: c.enabled !== false } as CurrencyStore[string];
  }
  return next;
}

/** 📥 Reads his own inbox: a new snapshot is stored, the rates and the renewal states follow it. */
export async function pullRepInbox(cfg: { url: string; token: string }, code: string, repId: string): Promise<{ changed: boolean; error?: string }> {
  const have = loadRepInbox();
  const p = (await repPhoneId()) ?? "";
  const got = await cfCall<{ at?: string; data?: string; unchanged?: boolean; empty?: boolean }>({ url: cfg.url, secret: cfg.token }, "GET", "/v1/rep/inbox", timedFetch, { query: { p, ...(have ? { since: have.at } : {}) } });
  if (!got.ok) return { changed: false, error: got.message };
  if (got.value.empty || got.value.unchanged || !got.value.data || !got.value.at) return { changed: false };
  let inbox: RepInbox | null;
  try {
    inbox = await openInbox(got.value.data, code, repId);
  } catch (err) {
    return { changed: false, error: err instanceof WrongPasswordError ? "رمز نسختك لا يفتح ما أرسله المسؤول" : "ملف غير صالح" };
  }
  if (!inbox) return { changed: false, error: "ملف غير صالح" };
  if (!storeInbox(inbox, got.value.at)) return { changed: false, error: "الذاكرة ممتلئة" };
  const rates = applyInboxRates(loadCurrencyStore(), inbox);
  // 📌 mirrored: a rate pinned in the copy he got must still follow the operator's new one
  if (JSON.stringify(rates) !== JSON.stringify(loadCurrencyStore())) saveCurrencyStore(rates, { mirror: true });
  return { changed: true };
}

/** 📥 The snapshot is his «حساب» screen from now on, and the operator's decisions replace his «sent» requests. False = no room. */
export function storeInbox(inbox: RepInbox, at: string, now: Date = new Date()): boolean {
  if (!writeJson(INBOX_KEY, { at, gotAt: now.toISOString(), inbox } satisfies StoredInbox)) return false;
  writeJson(RENEW_STATES_KEY, mergeRenewalStates(loadRenewStates(), inbox.renewals));
  tell();
  return true;
}

/** 🔁 «اطلب تجديد»: one request per device; it changes nothing and records no money, it only reaches the operator. */
export async function requestRenewal(cfg: { url: string; token: string }, code: string, repId: string, deviceId: string, now: Date = new Date()): Promise<{ ok: true } | { ok: false; message: string }> {
  const states = loadRenewStates();
  if (states[deviceId]?.state === "sent") return { ok: false, message: "طلبك لهذا الجهاز عند المسؤول بالفعل" };
  // 🔗 the second version of the link: kept here and sent by the next round (now, or when the internet is back)
  const queue = repLinkOn();
  const id = `rq-${now.getTime().toString(36)}-${(typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "") : Math.random().toString(36).slice(2)).slice(0, 12)}`;
  const at = now.toISOString();
  if (!queue) {
    const data = JSON.stringify(await encryptBackup({ id, repId, deviceId, at }, code));
    const got = await cfCall({ url: cfg.url, secret: cfg.token }, "POST", "/v1/rep/send", timedFetch, { query: { p: (await repPhoneId()) ?? "" }, body: { msgs: [{ id, kind: "renew", at, iv: "-", data }] } });
    if (!got.ok) return { ok: false, message: got.message };
  }
  if (!writeJson(RENEW_STATES_KEY, { ...states, [deviceId]: { id, state: "sent", at } satisfies InboxRenewal })) return { ok: false, message: "ذاكرة الهاتف ممتلئة - لم يُحفظ الطلب" };
  tell();
  if (queue) window.dispatchEvent(new Event(REP_LINK_NOW_EVENT));
  return { ok: true };
}
