/**
 * 📥 «المرحلة 2» of the reps' Cloudflare sync (his Dec 20 2026 decision, references/business.md): from the operator's phone to ONE rep's
 * phone, READ-ONLY. A sealed snapshot with ONLY his own devices and customers:
 *   - each device: its D state (عليه / ينتظر الفاتورة / سُدّد) and its customer;
 *   - each customer: name, phone, balance with the rep, last payment (amount + day), last shipment (amount + day);
 *   - the operator's exchange rates (the rep's «💱 العملات» is read-only);
 *   - the rep's own share of the profit (his Dec 20 decision: his share only, never his account with the operator);
 *   - the state of his renewal requests.
 * NEVER in it: the real Starlink cost, «🧾 الضريبة», the operator's profit, card data, another rep's device or customer, who changed a rate.
 * `leakProblems` is the check the tests run on the outgoing file.
 *
 * Renewal requests («🔁 اطلب تجديد»): a rep asks, the operator decides (✅ تم التجديد / ❌ رفض + a reason). Nothing is renewed or recorded by
 * the request itself. One open request per device.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { decryptBackup, encryptBackup, type EncryptedBackup } from "./backupCrypto";
import { currentRepOfClient } from "./repClients";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

export type DState = "owes" | "awaiting" | "settled" | "none";
export type Balances = Record<string, number>;

export interface InboxDevice {
  d: DState;
  clientId?: string;
  /** 🧾 What is still owed on this device, per currency as recorded, never converted (his Dec 22 2026 choice «الدين + عمولته»). */
  owed?: Balances;
  /** 💰 His commission from this device's latest shipment, in his currency - `expected` while its D is unpaid. */
  share?: DeviceShare;
}

export interface DeviceShare {
  amount: Balances;
  expected?: true;
}

export interface InboxCustomer {
  name: string;
  phone?: string;
  /** + = the customer owes (his book with the rep). */
  balance: Balances;
  lastPayment?: { amount: number; currency: string; date: string };
  lastShipment?: { amount: number; currency: string; date: string };
}

export interface InboxCurrency {
  code: string;
  name: string;
  symbol: string;
  rateFromUsd: number;
  updatedAt?: string;
  enabled?: boolean;
}

export type RenewState = "sent" | "done" | "rejected";

export interface InboxRenewal {
  id: string;
  state: RenewState;
  at: string;
  reason?: string;
}

export interface RepInbox {
  v: 1;
  at: string;
  repId: string;
  currencies: Record<string, InboxCurrency>;
  devices: Record<string, InboxDevice>;
  customers: Record<string, InboxCustomer>;
  /** His own share of the profit (confirmed, what is left after payouts, and the expected one of the still-D shipments). */
  share: { confirmed: Balances; left: Balances; expected: Balances; expectedCount: number };
  renewals: Record<string, InboxRenewal>;
}

// ---------------------------------------------------------------- the operator builds it

export interface LedgerLike {
  id?: string;
  kind: "debit" | "credit";
  amount: number;
  currency: string;
  date: string;
  createdAt?: string;
  adjustment?: boolean;
  travelFeeFor?: string;
  starlinkCost?: { status?: string; awaitingBill?: unknown; waived?: unknown; dropped?: unknown };
}

export interface RenewRequest {
  id: string;
  repId: string;
  deviceId: string;
  deviceName: string;
  customerName?: string;
  renewalDate?: string;
  status?: string;
  at: string;
  state: "open" | "done" | "rejected";
  reason?: string;
  decidedAt?: string;
  /** 🚫 Refused on arrival (the device is not his at the operator): only his phone sees it, as «❌ رفض» with the reason. */
  refused?: true;
}

export interface BuildInboxInput {
  repId: string;
  now: Date;
  accounts: StarlinkAccountSummary[];
  clients: Record<string, { id?: string; name: string; phone?: string; repSegments?: { repId?: string }[] }>;
  ledger: Record<string, LedgerLike[]>;
  currencies: Record<string, Rec>;
  /** From `repPosition`: his customers' books and his share. */
  position: {
    customers: { clientId: string; book: Balances }[];
    share: Balances;
    shareBalance: Balances;
    expectedShare: Balances;
    expectedCount: number;
    /** 🧾 What he owes on each of his devices (repPosition `owedByDevice`). */
    owedByDevice?: Record<string, Balances>;
    /** 💰 His commission from each device's latest shipment (`latestDeviceShares`). */
    deviceShares?: Record<string, DeviceShare>;
  };
  renewals: RenewRequest[];
}

/**
 * 💰 His commission from each device's LATEST shipment since his reset (his Dec 22 2026 report «لا يعرف الجهاز عليه كم من الدين،
 * العمولة لا تظهر عليه»): confirmed once the D is paid, else the expected one (`expected`). A latest shipment whose share can't be
 * known yet shows nothing (never an older one in its place). `rows` newest first (repStore listRepDeviceCommissions). Pure.
 */
export function latestDeviceShares(rows: { accountId: string; repShareUsd?: number; expectedRepShareUsd?: number }[], convert: (usd: number) => Balances): Record<string, DeviceShare> {
  const out: Record<string, DeviceShare> = {};
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.accountId)) continue;
    seen.add(row.accountId);
    if (row.repShareUsd !== undefined) out[row.accountId] = { amount: convert(row.repShareUsd) };
    else if (row.expectedRepShareUsd !== undefined) out[row.accountId] = { amount: convert(row.expectedRepShareUsd), expected: true };
  }
  return out;
}

/** Only the currencies with an amount (a device all paid has none). */
function nonZero(b: Balances | undefined): Balances | undefined {
  const kept = Object.entries(b ?? {}).filter(([, v]) => Number.isFinite(v) && Math.abs(v) > 0.004);
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

/** The D state of a device: «ينتظر الفاتورة» (the shipment's Starlink bill hasn't come), «عليه» (still to pay Starlink), «سُدّد», or none. */
export function dStateOf(entries: LedgerLike[]): DState {
  let settled = false;
  let owes = false;
  for (const e of entries) {
    const cost = e.starlinkCost;
    if (!cost || cost.dropped || cost.waived) continue;
    if (cost.status === "pending") {
      if (cost.awaitingBill) return "awaiting";
      owes = true;
    } else if (cost.status === "settled") settled = true;
  }
  return owes ? "owes" : settled ? "settled" : "none";
}

const newest = (a: LedgerLike, b: LedgerLike) => (a.date === b.date ? (b.createdAt ?? "").localeCompare(a.createdAt ?? "") : b.date.localeCompare(a.date));

function lastOf(entries: LedgerLike[], kind: "debit" | "credit"): { amount: number; currency: string; date: string } | undefined {
  const found = entries.filter((e) => e.kind === kind && !e.adjustment && !(kind === "debit" && e.travelFeeFor)).sort(newest)[0];
  return found ? { amount: found.amount, currency: found.currency, date: found.date } : undefined;
}

export function buildRepInbox(input: BuildInboxInput): RepInbox {
  const { repId } = input;
  const mine = input.accounts.filter((a) => a.representativeId === repId && !a.deletedAt && !a.archivedAt);
  const books = new Map(input.position.customers.map((c) => [c.clientId, c.book]));
  const devices: Record<string, InboxDevice> = {};
  const customers: Record<string, InboxCustomer> = {};
  const entriesOfClient = new Map<string, LedgerLike[]>();
  for (const a of mine) {
    const entries = input.ledger[a.id] ?? [];
    const client = a.clientId ? input.clients[a.clientId] : undefined;
    // a customer that is the operator's own or another rep's never goes into this rep's inbox
    const ownClient = client && currentRepOfClient(client as never) === repId;
    const owed = nonZero(input.position.owedByDevice?.[a.id]);
    const share = input.position.deviceShares?.[a.id];
    devices[a.id] = { d: dStateOf(entries), ...(ownClient && a.clientId ? { clientId: a.clientId } : {}), ...(owed ? { owed } : {}), ...(share ? { share } : {}) };
    if (ownClient && a.clientId) entriesOfClient.set(a.clientId, [...(entriesOfClient.get(a.clientId) ?? []), ...entries]);
  }
  for (const [clientId, entries] of entriesOfClient) {
    const c = input.clients[clientId]!;
    customers[clientId] = {
      name: c.name,
      ...(c.phone ? { phone: c.phone } : {}),
      balance: books.get(clientId) ?? {},
      ...(lastOf(entries, "credit") ? { lastPayment: lastOf(entries, "credit")! } : {}),
      ...(lastOf(entries, "debit") ? { lastShipment: lastOf(entries, "debit")! } : {}),
    };
  }
  const currencies: Record<string, InboxCurrency> = {};
  for (const [code, raw] of Object.entries(input.currencies)) {
    const rate = num(raw.rateFromUsd);
    if (!rate) continue;
    currencies[code] = { code, name: str(raw.name), symbol: str(raw.symbol), rateFromUsd: rate, ...(str(raw.updatedAt) ? { updatedAt: str(raw.updatedAt) } : {}), enabled: raw.enabled !== false };
  }
  const renewals: Record<string, InboxRenewal> = {};
  const liveIds = new Set(mine.map((a) => a.id));
  for (const r of [...input.renewals].filter((r) => r.repId === repId && (liveIds.has(r.deviceId) || r.refused)).sort((a, b) => a.at.localeCompare(b.at))) {
    renewals[r.deviceId] = { id: r.id, state: r.state === "open" ? "sent" : r.state, at: r.decidedAt ?? r.at, ...(r.reason ? { reason: r.reason } : {}) };
  }
  return {
    v: 1,
    at: input.now.toISOString(),
    repId,
    currencies,
    devices,
    customers,
    share: { confirmed: input.position.share, left: input.position.shareBalance, expected: input.position.expectedShare, expectedCount: input.position.expectedCount },
    renewals,
  };
}

/** What must never be in the outgoing file - used by the tests (and as a last check before sending). Empty = clean. */
export function leakProblems(inbox: RepInbox, forbidden: string[] = []): string[] {
  const text = JSON.stringify(inbox);
  const problems: string[] = [];
  const keys = ["starlinkCost", "representativeCommissionPercent", "representativeRates", "representativePriceUsd", "saleRate", "paymentRate", "profit", "tax", "cost", "cardNumber", "changes", "expectedEmail", "starlinkPassword", "cookie", "sessions"];
  for (const k of keys) if (text.includes(`"${k}"`)) problems.push(`key «${k}»`);
  for (const f of forbidden) if (f && text.includes(f)) problems.push(`value «${f}»`);
  return problems;
}

// ---------------------------------------------------------------- sealing (the rep's device code)

export async function sealInbox(inbox: RepInbox, code: string): Promise<string> {
  return JSON.stringify(await encryptBackup(inbox, code, { compress: true }));
}

/** Opens a snapshot; null when it is not one for this rep. Throws WrongPasswordError for a wrong code. */
export async function openInbox(text: string, code: string, repId: string): Promise<RepInbox | null> {
  let enc: EncryptedBackup;
  try {
    enc = JSON.parse(text) as EncryptedBackup;
  } catch {
    return null;
  }
  const data = await decryptBackup(enc, code);
  if (!isRec(data) || data.v !== 1 || data.repId !== repId || !isRec(data.devices) || !isRec(data.customers)) return null;
  return data as unknown as RepInbox;
}

/** Same data (ignoring the time it was made)? - the operator pushes only a changed snapshot. */
export function inboxSignature(inbox: RepInbox): string {
  const { at: _at, ...rest } = inbox;
  void _at;
  return JSON.stringify(rest);
}

// ---------------------------------------------------------------- renewal requests

/** Seconds are not shown: «منذ دقيقتين». */
export function ageWords(iso: string | undefined, now: Date = new Date()): string {
  if (!iso) return "لم يصل بعد";
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60000));
  if (minutes < 1) return "الآن";
  // «دقيقة · دقيقتين · 3 دقائق · 11 دقيقة»
  const say = (n: number, one: string, two: string, few: string, many: string) => `منذ ${n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : many}`}`;
  if (minutes < 60) return say(minutes, "دقيقة", "دقيقتين", "دقائق", "دقيقة");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return say(hours, "ساعة", "ساعتين", "ساعات", "ساعة");
  return say(Math.round(hours / 24), "يوم", "يومين", "أيام", "يومًا");
}

export type RenewIntake = { ok: true; list: RenewRequest[]; request: RenewRequest } | { ok: false; reason: string; duplicate?: boolean; toRep?: string };

/**
 * 🔁 The operator receives a rep's request: the device must be the rep's own (judged by the operator's data, never by what the message
 * says), and a device has ONE open request. The names come from the operator's own data.
 */
export function receiveRenewal(
  list: RenewRequest[],
  msg: { id: string; deviceId: string; at: string },
  repId: string,
  accounts: StarlinkAccountSummary[],
  clients: Record<string, { name: string }>,
): RenewIntake {
  if (list.some((r) => r.id === msg.id)) return { ok: false, reason: "وصل من قبل", duplicate: true };
  const device = accounts.find((a) => a.id === msg.deviceId);
  if (!device || device.deletedAt) return { ok: false, reason: "جهاز غير موجود عندك", toRep: "الجهاز لم يصل إلى المسؤول بعد - انتظر المزامنة ثم اطلب من جديد" };
  if (device.representativeId !== repId) return { ok: false, reason: "الجهاز ليس لهذا المندوب", toRep: "الجهاز غير مسجّل لك عند المسؤول" };
  if (list.some((r) => r.deviceId === msg.deviceId && r.state === "open")) return { ok: false, reason: "طلب مفتوح لهذا الجهاز", duplicate: true };
  const client = device.clientId ? clients[device.clientId] : undefined;
  const request: RenewRequest = {
    id: msg.id,
    repId,
    deviceId: device.id,
    deviceName: device.name || device.expectedEmail || "جهاز",
    ...(client?.name ? { customerName: client.name } : {}),
    ...(device.rechargeDate ? { renewalDate: device.rechargeDate } : {}),
    status: device.serviceStatus ?? undefined,
    at: msg.at,
    state: "open",
  };
  return { ok: true, list: [...list, request], request };
}

/**
 * 🚫 A request that could not be taken is kept as refused (the Dec 21 2026 audit: it was dropped silently, and his button stayed
 * «أُرسل» for ever). His phone then shows «❌ رفض» with the reason, and he can ask again. Pure.
 */
export function refuseRenewal(list: RenewRequest[], msg: { id: string; deviceId: string; at: string }, repId: string, toRep: string, now: Date): RenewRequest[] {
  if (list.some((r) => r.id === msg.id)) return list;
  return [...list, { id: msg.id, repId, deviceId: msg.deviceId, deviceName: "جهاز", at: msg.at, state: "rejected", reason: toRep, decidedAt: now.toISOString(), refused: true }];
}

export function decideRenewal(list: RenewRequest[], id: string, decision: "done" | "rejected", reason: string, now: Date): RenewRequest[] {
  return list.map((r) => (r.id === id && r.state === "open" ? { ...r, state: decision, decidedAt: now.toISOString(), ...(decision === "rejected" && reason.trim() ? { reason: reason.trim().slice(0, 200) } : {}) } : r));
}

/** The rep's phone: the state of each device's request after reading the inbox (the operator's decision replaces «sent»). */
export function mergeRenewalStates(mine: Record<string, InboxRenewal>, fromInbox: Record<string, InboxRenewal>): Record<string, InboxRenewal> {
  const out = { ...mine };
  for (const [deviceId, theirs] of Object.entries(fromInbox)) {
    const have = out[deviceId];
    if (!have || have.id === theirs.id || theirs.at >= have.at) out[deviceId] = theirs;
  }
  return out;
}

/** A device already has a request waiting for the operator (the button is off). */
export function hasOpenRenewal(states: Record<string, InboxRenewal>, deviceId: string): boolean {
  return states[deviceId]?.state === "sent";
}
