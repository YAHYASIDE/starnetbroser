/**
 * 👁 «كلاص» on the screen (his Dec 30 2026 ask: «زر… يرى الشاشة ويأخذ الإيميل أو الكود أو الاسم ورقم الهاتف… وزر: أي إيميل ظاهر أو kit أو sn يبحث
 * عنه إن كان جهازًا مثبتًا في STAR NET ويريني معلوماته»). The button works over any app with STAR NET closed, so the phone keeps this small list of
 * his devices beside it (native DeviceIndex.java): what each one is found by, and the lines of its card. Never a password, a code or a session.
 * Pure.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { cardDueByCurrency } from "./cardDue";
import { getClient, type ClientStore } from "./clientStore";
import { formatAmount } from "./formatAmount";
import { homeSearchHref } from "./homeActions";
import type { LedgerByAccount } from "./ledgerStore";
import { hiddenRepIds, isHiddenRepDevice } from "./repSeparation";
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
}

const plain = (v: string | undefined) => (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** A KIT is found with or without the word. */
export const kitKey = (v: string | undefined) => plain(v).replace(/^KIT/, "");
const phoneKey = (v: string | undefined) => (v ?? "").replace(/\D/g, "").slice(-8);
const ltr = (v: string) => `\u2066${v}\u2069`;
const some = <T>(list: (T | "" | undefined | null | false)[]): T[] => [...new Set(list.filter((x): x is T => !!x))];

const DOTS: Record<string, string> = { active: "🟢", standby: "🟡", suspended: "🔴", canceled: "⚫" };

function isoDay(date: string | undefined): string | undefined {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(date?.trim() ?? "");
  return m ? `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}` : undefined;
}

export function buildScreenIndex(accounts: StarlinkAccountSummary[], clients: ClientStore, reps: RepresentativeStore, ledger: LedgerByAccount): IndexedDevice[] {
  const hidden = hiddenRepIds(reps);
  return accounts
    .filter((a) => !a.deletedAt)
    .map((a) => {
      // a rep's customers he chose to hide stay hidden here too
      const client = isHiddenRepDevice(a, hidden) ? undefined : getClient(clients, a.clientId);
      const rep = a.representativeId ? reps[a.representativeId] : undefined;
      const email = (a.expectedEmail || a.starlinkAccountEmail || "").trim().toLowerCase();
      const status = effectiveServiceStatus(a);
      const shown = presentServiceStatus(status);
      const plan = cleanPlanName(a.planName);
      const owed = Object.entries(cardDueByCurrency(ledger[a.id] ?? [])).filter(([, v]) => Math.abs(v ?? 0) >= 0.01) as [string, number][];
      const debts = owed.filter(([, v]) => v > 0);
      const credits = owed.filter(([, v]) => v < 0);
      const money = (list: [string, number][]) => list.map(([c, v]) => `${ltr(formatAmount(Math.abs(v)))} ${currencyLabel(c)}`).join(" + ");
      const r = isoDay(a.rechargeDate);
      return {
        id: a.id,
        n: a.name || client?.name || email || "جهاز",
        k: some([email, a.starlinkAccountEmail?.trim().toLowerCase(), ...(a.extraEmails ?? []).map((e) => e.address.trim().toLowerCase()), kitKey(a.kitNumber), plain(a.serialNumber), plain(a.accountNumber)]).filter((k) => k.length >= 6),
        p: some([phoneKey(a.phone), phoneKey(client?.phone)]).filter((p) => p.length === 8),
        l: some([
          a.archivedAt ? "🗄️ في الأرشيف" : "",
          shown ? `${DOTS[status ?? ""] ?? "⚪"} ${shown.label}${plan ? ` · ${plan}` : ""}` : plan ? `⚪ ${plan}` : "",
          a.isRestricted === true ? "⛔ مقيّد خارج منطقته" : "",
          client ? `👤 ${client.name}${client.phone ? ` · ${ltr(client.phone)}` : ""}` : "👤 الزبون غير محدد",
          rep ? `🤝 ${rep.name}` : "",
          debts.length ? `💰 عليه ${money(debts)}` : "",
          credits.length ? `💰 له ${money(credits)}` : "",
          a.balanceDue && !isBalanceDueZero(a.balanceDue) ? `🧾 مطلوب في Starlink ${ltr(a.balanceDue)}` : "",
          email ? `📧 ${ltr(email)}` : "",
          a.kitNumber ? `📡 ${ltr(a.kitNumber)}` : "",
        ]),
        ...(r ? { r } : {}),
        u: homeSearchHref(email || a.name || a.kitNumber || ""),
      };
    });
}
