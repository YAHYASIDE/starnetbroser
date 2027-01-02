/**
 * 🤝 The operator's «المندوبون» page, simpler (his Dec 24 2026 «عدّل كل هذه الأشياء»): one number on each rep's card, and one list over the
 * cards of what needs him. Pure - the numbers are the ones of the statement («📡 ما عليه الآن», «📈 ربحه الآن»), nothing is counted anew.
 */

const EPSILON = 0.004;
const nonZero = (values: Record<string, number>) => Object.entries(values).filter(([, v]) => Math.abs(v) > EPSILON);

export interface RepHeadline {
  /** due = he owes you (red) · credit = you owe him (green) · even. */
  tone: "due" | "credit" | "even";
  label: string;
  /** Each currency as it is, never added together. No sign: the label says the side. */
  values: Record<string, number>;
  /** The number is his profit, not his account. */
  fromProfit?: true;
  /** The other side in another currency (he owes أوقية and has سيفا): told, never set off. */
  other?: Record<string, number>;
}

/**
 * The card's one number. `debt` / `profit`: the closing balances of his two accounts (+ له, − عليه), which stay two accounts (his Nov 2026
 * decision): the debt first, and only when it is even, his profit.
 */
export function repHeadline(debt: Record<string, number>, profit: Record<string, number>): RepHeadline {
  const side = (values: Record<string, number>, sign: 1 | -1) => Object.fromEntries(nonZero(values).filter(([, v]) => v * sign > 0).map(([c, v]) => [c, Math.abs(v)]));
  const owes = side(debt, -1);
  const has = side(debt, 1);
  if (Object.keys(owes).length > 0) return { tone: "due", label: "عليه لك", values: owes, ...(Object.keys(has).length > 0 ? { other: has } : {}) };
  if (Object.keys(has).length > 0) return { tone: "credit", label: "له عندك", values: has };
  const earned = side(profit, 1);
  if (Object.keys(earned).length > 0) return { tone: "credit", label: "له عندك من ربحه", values: earned, fromProfit: true };
  const overdrawn = side(profit, -1);
  if (Object.keys(overdrawn).length > 0) return { tone: "due", label: "عليه لك من ربحه", values: overdrawn, fromProfit: true };
  return { tone: "even", label: "الحساب", values: {} };
}

// ---------------------------------------------------------------- 🔔 يحتاج انتباهك

export interface RepAttentionInput {
  repId: string;
  name: string;
  /** 🔁 «اطلب تجديد» from his app, not answered yet. */
  renewals: number;
  /** 📥 What he sent (the bot's payments / customers, a file of his records) that waits for approval. */
  requests: number;
  /** What is wrong with his phone's sync (repLinkSheet.repTrouble) - null = nothing. */
  phone: string | null;
}

export interface RepAttention {
  repId: string;
  name: string;
  text: string;
  /** Where a tap goes: the requests under the list, or his sync sheet. */
  go: "requests" | "phone";
}

const waiting = (n: number, one: string, two: string, few: string, many: string) => (n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : many}`);

/** Requests first (somebody waits for an answer), then the phones; the reps in the order of their cards. */
export function repAttention(reps: RepAttentionInput[]): RepAttention[] {
  const asks: RepAttention[] = [];
  const phones: RepAttention[] = [];
  for (const { repId, name, renewals, requests, phone } of reps) {
    if (renewals > 0) asks.push({ repId, name, go: "requests", text: waiting(renewals, "طلب تجديد ينتظر", "طلبا تجديد ينتظران", "طلبات تجديد تنتظر", "طلب تجديد ينتظر") });
    if (requests > 0) asks.push({ repId, name, go: "requests", text: waiting(requests, "تسجيل ينتظر موافقتك", "تسجيلان ينتظران موافقتك", "تسجيلات تنتظر موافقتك", "تسجيلًا ينتظر موافقتك") });
    if (phone) phones.push({ repId, name, go: "phone", text: phone });
  }
  return [...asks, ...phones];
}

// ---------------------------------------------------------------- 📄 his page

export type RepTab = "account" | "devices" | "clients" | "more";
export const REP_TABS: { id: RepTab; label: string }[] = [
  { id: "account", label: "الحساب" },
  { id: "devices", label: "الأجهزة" },
  { id: "clients", label: "الزبائن" },
  { id: "more", label: "المزيد" },
];

/** The page's address → which rep, which tab, which month («إقفال الشهر» opens one). An unknown tab is «الحساب». */
export function repPageOf(params: { get(name: string): string | null }): { repId: string; tab: RepTab; month?: string } | null {
  const repId = params.get("rep");
  if (!repId) return null;
  const tab = REP_TABS.find((t) => t.id === params.get("tab"))?.id ?? "account";
  const month = params.get("month");
  return { repId, tab, ...(month && /^\d{4}-\d{2}$/.test(month) ? { month } : {}) };
}

export const repPageHref = (repId: string, tab: RepTab = "account"): string => `?rep=${encodeURIComponent(repId)}${tab === "account" ? "" : `&tab=${tab}`}`;
