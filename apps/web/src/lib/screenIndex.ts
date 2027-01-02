/**
 * 👁 «كلاص» on the screen (his Dec 30 2026 ask: «زر… يرى الشاشة ويأخذ الإيميل أو الكود أو الاسم ورقم الهاتف… وزر: أي إيميل ظاهر أو kit أو sn يبحث
 * عنه إن كان جهازًا مثبتًا في STAR NET ويريني معلوماته»). The button works over any app with STAR NET closed, so the phone keeps this small list of
 * his devices beside it (native DeviceIndex.java): what each one is found by, and the lines of its card. Never a password, a code or a session.
 * Pure.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { cardDueByCurrency } from "./cardDue";
import { numberedName, type ClientNumbers } from "./clientNumbers";
import { getClient, type ClientStore } from "./clientStore";
import { formatAmount } from "./formatAmount";
import { homeSearchHref } from "./homeActions";
import type { LedgerByAccount } from "./ledgerStore";
import { hiddenRepIds, isHiddenRepClient, isHiddenRepDevice } from "./repSeparation";
import type { RepresentativeStore } from "./repStore";
import { cleanPlanName, effectiveServiceStatus, isBalanceDueZero, presentServiceStatus } from "./status";
import { currencyLabel } from "./telegramMessages";

export interface IndexedDevice {
  id: string;
  /** Its name on the card. */
  n: string;
  /** Emails (lower case), KIT, serial, account number (letters and digits only) - how it is found. */
  k: string[];
  /** Phone numbers of the device and its customer: the last 8 digits. */
  p: string[];
  /** The card's lines, in order. */
  l: string[];
  /** Renewal date (yyyy-mm-dd): the days left are counted when he looks. */
  r?: string;
  /** The page of its card. */
  u: string;
  /** Its customer (the id in `IndexedClient`), so the money windows put it under them. */
  g?: string;
  /** Its last operation (ms): the newest stands first under its customer. */
  t?: number;
  /** It has له or عليه. */
  o?: 1;
}

/** A device in the trash: «كلاص» says «في سلة المحذوفات» instead of «ليس في STAR NET»; no card, no customer. */
export interface TrashedDevice {
  id: string;
  n: string;
  k: string[];
  x: 1;
}

/** 👤 Every customer, with a device or without (his Jan 1 2027 «أظهر أولًا الزبون ثم تحته أجهزته»): «دفعة زبون» and «دين على زبون» list them, their devices folded
 * under them. «كلاص» answers with devices only. */
export interface IndexedClient {
  /** `client:<id>` (clientOfPick). */
  id: string;
  n: string;
  k: string[];
  p: string[];
  l: string[];
  u: string;
  c: 1;
  /** 🔢 Their number: «SL-KIT 57» over a conversation is them (WhoIsIt.java). */
  q?: number;
}

const CLIENT_PICK = "client:";
/** The customer he picked on the screen when it was not a device. */
export const clientOfPick = (to: string | undefined): string | undefined => (to?.startsWith(CLIENT_PICK) ? to.slice(CLIENT_PICK.length) : undefined);
/** The devices of whoever he picked, or whom «كلاص» knew: the customer's, or the device alone. */
export function devicesOfPick(to: string | undefined, accounts: { id: string; clientId?: string | null; deletedAt?: string | null }[]): string[] {
  if (!to) return [];
  const client = clientOfPick(to);
  return accounts.filter((a) => !a.deletedAt && (client ? a.clientId === client : a.id === to)).map((a) => a.id);
}

const plain = (v: string | undefined) => (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** A KIT is found with or without the word. */
export const kitKey = (v: string | undefined) => plain(v).replace(/^KIT/, "");
const phoneKey = (v: string | undefined) => (v ?? "").replace(/\D/g, "").slice(-8);
const MAIL = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/g;
/** Every email inside a text: what was pasted with it (hidden direction marks, spaces, other words) is left out. */
const mails = (v: string | undefined) => (v ?? "").toLowerCase().replace(/[\u200B-\u200F\u061C\u202A-\u202E\u2060-\u2069\uFEFF]/g, "").match(MAIL) ?? [];
/** One Gmail box is the same with or without dots and «+word» (ScreenRead.key builds the same). */
export function mailKey(address: string): string {
  const [name = "", host = ""] = address.toLowerCase().split("@");
  return host === "gmail.com" || host === "googlemail.com" ? `${name.replace(/\+.*$/, "").replace(/\./g, "")}@gmail.com` : `${name}@${host}`;
}
const KIT_IN_NAME = /KIT[-\s]?(?=[A-Z0-9]*\d{3})[A-Z0-9]{6,20}/gi;
/** All a device is found by - what the home search looks in too, an email or a KIT written in its name included. */
const deviceKeys = (a: StarlinkAccountSummary): string[] =>
  some([
    ...[a.expectedEmail, a.starlinkAccountEmail, ...(a.extraEmails ?? []).map((e) => e.address), a.name].flatMap(mails).map(mailKey),
    ...[a.kitNumber, ...((a.name ?? "").match(KIT_IN_NAME) ?? [])].map(kitKey),
    ...[a.serialNumber, a.accountNumber, a.starlinkId, a.subscriptionId].map(plain),
  ]).filter((k) => k.length >= 6);
const ltr = (v: string) => `\u2066${v}\u2069`;
const some = <T>(list: (T | "" | undefined | null | false)[]): T[] => [...new Set(list.filter((x): x is T => !!x))];

const DOTS: Record<string, string> = { active: "🟢", standby: "🟡", suspended: "🔴", canceled: "⚫" };

function isoDay(date: string | undefined): string | undefined {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(date?.trim() ?? "");
  return m ? `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}` : undefined;
}

const money = (list: [string, number][]) => list.map(([c, v]) => `${ltr(formatAmount(Math.abs(v)))} ${currencyLabel(c)}`).join(" + ");
/** «💰 عليه…» and «💰 له…» */
function owedLines(byCurrency: Record<string, number | undefined>): string[] {
  const owed = Object.entries(byCurrency).filter(([, v]) => Math.abs(v ?? 0) >= 0.01) as [string, number][];
  const debts = owed.filter(([, v]) => v > 0);
  const credits = owed.filter(([, v]) => v < 0);
  return some([debts.length ? `💰 عليه ${money(debts)}` : "", credits.length ? `💰 له ${money(credits)}` : ""]);
}

const devicesWord = (n: number) => (n === 0 ? "بلا جهاز" : n === 1 ? "جهاز واحد" : n === 2 ? "جهازان" : n <= 10 ? `${n} أجهزة` : `${n} جهازًا`);

/** `owes`: what a customer owes per currency. */
export function indexClients(accounts: StarlinkAccountSummary[], clients: ClientStore, reps: RepresentativeStore, owes: (clientId: string) => Record<string, number>, numbers: ClientNumbers = {}): IndexedClient[] {
  const hidden = hiddenRepIds(reps);
  const devices = new Map<string, number>();
  for (const a of accounts) if (a.clientId && !a.deletedAt && !a.archivedAt) devices.set(a.clientId, (devices.get(a.clientId) ?? 0) + 1);
  return Object.values(clients)
    .filter((c) => !isHiddenRepClient(c, hidden))
    .map((c) => ({
      id: CLIENT_PICK + c.id,
      n: numberedName(c, numbers[c.id]?.n),
      k: [],
      p: [phoneKey(c.phone)].filter((p) => p.length === 8),
      l: [`👤 زبون · ${devicesWord(devices.get(c.id) ?? 0)}${c.phone && !c.noName ? ` · ${ltr(c.phone)}` : ""}`, ...owedLines(owes(c.id))],
      u: "/clients",
      c: 1 as const,
      ...(numbers[c.id] ? { q: numbers[c.id]!.n } : {}),
    }));
}

export function buildScreenIndex(accounts: StarlinkAccountSummary[], clients: ClientStore, reps: RepresentativeStore, ledger: LedgerByAccount, numbers: ClientNumbers = {}): (IndexedDevice | TrashedDevice)[] {
  const hidden = hiddenRepIds(reps);
  return accounts.map((a) => {
    if (a.deletedAt) return { id: a.id, n: a.name || a.expectedEmail || "جهاز", k: deviceKeys(a), x: 1 as const };
    // a rep's customers he chose to hide stay hidden here too
    const client = isHiddenRepDevice(a, hidden) ? undefined : getClient(clients, a.clientId);
    const rep = a.representativeId ? reps[a.representativeId] : undefined;
    const email = (a.expectedEmail || a.starlinkAccountEmail || "").trim().toLowerCase();
    const status = effectiveServiceStatus(a);
    const shown = presentServiceStatus(status);
    const plan = cleanPlanName(a.planName);
    const r = isoDay(a.rechargeDate);
    const entries = ledger[a.id] ?? [];
    const last = entries.reduce((n, e) => Math.max(n, Date.parse(e.createdAt) || Date.parse(e.date) || 0), 0);
    const due = owedLines(cardDueByCurrency(entries));
    return {
      id: a.id,
      n: a.name || client?.name || email || "جهاز",
      k: deviceKeys(a),
      p: some([phoneKey(a.phone), phoneKey(client?.phone)]).filter((p) => p.length === 8),
      l: some([
        a.archivedAt ? "🗄️ في الأرشيف" : "",
        shown ? `${DOTS[status ?? ""] ?? "⚪"} ${shown.label}${plan ? ` · ${plan}` : ""}` : plan ? `⚪ ${plan}` : "",
        a.isRestricted === true ? "⛔ مقيّد خارج منطقته" : "",
        client ? `👤 ${numberedName(client, numbers[client.id]?.n)}${client.phone ? ` · ${ltr(client.phone)}` : ""}` : "👤 الزبون غير محدد",
        rep ? `🤝 ${rep.name}` : "",
        ...due,
        a.balanceDue && !isBalanceDueZero(a.balanceDue) ? `🧾 مطلوب في Starlink ${ltr(a.balanceDue)}` : "",
        email ? `📧 ${ltr(email)}` : "",
        a.kitNumber ? `📡 ${ltr(a.kitNumber)}` : "",
      ]),
      ...(r ? { r } : {}),
      ...(client ? { g: CLIENT_PICK + client.id } : {}),
      ...(last ? { t: last } : {}),
      ...(due.length ? { o: 1 as const } : {}),
      u: homeSearchHref(email || a.name || a.kitNumber || ""),
    };
  });
}
