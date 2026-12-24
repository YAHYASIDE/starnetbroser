/**
 * 📥 «قارن بكشف المندوب» - settling the differences line by line (his Dec 24 2026 ask: «حلّ الفروق من نفس الشاشة،
 * سطرًا سطرًا، باختياري… ولا شيء يُطبَّق وحده أبدًا»). Pure: the choices he made on a line («✓ صحيح عندي» /
 * «تجاهل»), the live summary (start / end gap, differences left), «🟰 آخر مرة كنا متساوين», «📤 آخر كشف أرسلته له»
 * and the report he can copy (no customer names). Real changes (add / delete / edit a record) are NOT done here: they
 * go through the ordinary stores, so each is a normal reviewable, deletable record - the comparison simply runs again.
 */

import { formatAmount } from "./formatAmount";
import type { CompareLine, CompareResult } from "./repStatementCompare";

export type ChoiceKind = "ignore" | "keep";

export interface Choice {
  kind: ChoiceKind;
  /** ISO - it stays recorded that he decided it (and when). */
  at: string;
}

/** One rep's choices, by line key. */
export type ChoiceMap = Record<string, Choice>;
/** Business data (`starnet_rep_compare_choices_v1`, in the backup): per rep. */
export type ChoiceStore = Record<string, ChoiceMap>;

export const CHOICES_KEY = "starnet_rep_compare_choices_v1";
/** The statements he sent a rep (ISO times, newest last) - `starnet_rep_statement_sent_v1`, in the backup. */
export const SENT_LOG_KEY = "starnet_rep_statement_sent_v1";

const EPS = 0.5;

export function isDiff(line: CompareLine): boolean {
  return line.kind !== "same" && Math.abs(line.diff) >= EPS;
}

const cents = (v: number | undefined) => Math.round((v ?? 0) * 100);

/**
 * A line's key, stable between runs: our record's id and his amount (so a decision «مبلغي هو الصحيح» holds only
 * while his figure is what it was), or - for what only he has - date + amount + the n-th such line that day; a day of
 * payments by both amounts. A key from an older situation simply stops matching, so a changed line asks again.
 */
export function keyLines(lines: CompareLine[]): { line: CompareLine; key: string }[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    let base: string;
    if (line.kind === "pay" || line.kind === "payShift") base = `pay|${line.date}|${cents(line.oursPaid)}|${cents(line.theirsPaid)}`;
    else if (line.ours) base = `o|${line.ours.id}|${line.theirs ? cents(line.theirs.debit) : "-"}`;
    else base = `t|${line.date}|${cents(line.theirs?.debit)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { line, key: n > 1 ? `${base}#${n}` : base };
  });
}

export interface ResolveSummary {
  /** The differences (lines not «same») and how each stands. */
  total: number;
  open: number;
  ignored: number;
  kept: number;
  /** Σ of the differences he decided to leave (ours − his): what stays in the gap by his choice. */
  leftByChoice: number;
  /** The real gaps (ours − his) - they move only when a record really changes. */
  openingGap: number;
  closingGap: number;
  /** The end gap without what he left by choice: what is still unexplained. */
  unexplained: number;
  /** Everything settled: the accounts match, or nothing open is left. */
  status: "match" | "decided" | "open";
}

export function summarize(result: CompareResult, choices: ChoiceMap, keyed = keyLines(result.lines)): ResolveSummary {
  let open = 0;
  let ignored = 0;
  let kept = 0;
  let leftByChoice = 0;
  for (const { line, key } of keyed) {
    if (!isDiff(line)) continue;
    const choice = choices[key];
    if (!choice) open++;
    else {
      if (choice.kind === "ignore") ignored++;
      else kept++;
      leftByChoice += line.diff;
    }
  }
  const total = open + ignored + kept;
  const unexplained = result.closingGap - leftByChoice;
  const match = Math.abs(result.closingGap) < EPS;
  return {
    total,
    open,
    ignored,
    kept,
    leftByChoice,
    openingGap: result.openingGap,
    closingGap: result.closingGap,
    unexplained,
    status: match ? "match" : open === 0 && total > 0 && Math.abs(unexplained) < EPS ? "decided" : "open",
  };
}

export interface EqualDay {
  /** The last day (within the period) the two balances were the same; null = never. */
  date: string | null;
  /** The balance that day («عليه» positive) - the same in both. */
  balance: number;
  /** What came after it: the differing lines, and their total (ours − his). */
  after: CompareLine[];
  afterSum: number;
}

/**
 * 🟰 The last day our balance was his statement's (difference 0). The gap at the end of a day = the start gap + every
 * line's difference up to it (a line's difference is already «ours − his»). The start itself counts when the gap
 * there is 0 (the day before the period).
 */
export function lastEqualDay(result: CompareResult): EqualDay {
  const dates = [...new Set(result.lines.map((l) => l.date))].sort();
  let gap = result.openingGap;
  let date: string | null = Math.abs(gap) < EPS ? result.from : null;
  let balance = result.ours.opening;
  let ours = result.ours.opening;
  for (const d of dates) {
    const today = result.lines.filter((l) => l.date === d);
    for (const l of today) gap += l.diff;
    // ours moves by its own lines only: what we charged less what he was paid - from the pairing of each line
    for (const l of today) ours += oursMove(l);
    if (Math.abs(gap) < EPS) {
      date = d;
      balance = ours;
    }
  }
  const after = date === null ? result.lines.filter(isDiff) : result.lines.filter((l) => l.date > date! && isDiff(l));
  return { date, balance, after, afterSum: after.reduce((s, l) => s + l.diff, 0) };
}

function oursMove(line: CompareLine): number {
  if (line.kind === "pay" || line.kind === "payShift") return -(line.oursPaid ?? 0);
  return line.ours ? line.ours.debit : 0;
}

/** 📤 The last statement sent to a rep (ISO) from the log - or, failing it, when the automatic one last went. */
export function lastSentAt(log: Record<string, string[]>, repId: string, autoStatus?: { at: string; ok: boolean }): string | null {
  const times = [...(log[repId] ?? [])];
  if (autoStatus?.ok && autoStatus.at) times.push(autoStatus.at);
  return times.length ? times.sort()[times.length - 1]! : null;
}

export function noteSent(log: Record<string, string[]>, repId: string, at: string): Record<string, string[]> {
  return { ...log, [repId]: [...(log[repId] ?? []), at].sort().slice(-40) };
}

export function setChoice(map: ChoiceMap, key: string, kind: ChoiceKind | null, at = new Date().toISOString()): ChoiceMap {
  const { [key]: _was, ...rest } = map;
  return kind ? { ...rest, [key]: { kind, at } } : rest;
}

/** Choices whose line no longer exists (the record was added / deleted / edited) fall away. */
export function pruneChoices(map: ChoiceMap, keyed: { key: string }[]): ChoiceMap {
  const live = new Set(keyed.map((k) => k.key));
  return Object.fromEntries(Object.entries(map).filter(([k]) => live.has(k)));
}

const money = (v: number) => formatAmount(Math.round(Math.abs(v) * 100) / 100);
const gapText = (v: number) => (Math.abs(v) < EPS ? "متطابق" : v > 0 ? `حسابنا أعلى بـ ${money(v)}` : `حسابنا أقل بـ ${money(v)}`);

export const KIND_TEXT: Record<CompareLine["kind"], string> = {
  same: "متطابق",
  amount: "اختلف المبلغ",
  ours: "عندنا فقط",
  theirs: "عنده فقط",
  pay: "دفعات اليوم",
  payShift: "نفس الدفعة بيوم مختلف",
};

/** 📋 The comparison as text to copy - dates, amounts, kinds and what was decided; never a customer's name, email or
 * password (his file and our notes carry them). */
export function compareReportText(input: {
  repName: string;
  currencyLabel: string;
  result: CompareResult;
  choices: ChoiceMap;
  sentAt?: string | null;
  now?: Date;
}): string {
  const { result, choices } = input;
  const keyed = keyLines(result.lines);
  const sum = summarize(result, choices, keyed);
  const equal = lastEqualDay(result);
  const out: string[] = [];
  out.push(`📥 مقارنة كشف ${input.repName} - ${input.currencyLabel}`);
  out.push(`الفترة: ${result.from} → ${result.to}`);
  out.push(`البداية: حسابنا ${money(result.ours.opening)} · حسابه ${money(result.theirs.opening)} · ${gapText(result.openingGap)}`);
  out.push(`النهاية: حسابنا ${money(result.ours.closing)} · حسابه ${money(result.theirs.closing)} · ${gapText(result.closingGap)}`);
  out.push(equal.date ? `🟰 آخر مرة كنا متساوين: ${equal.date} (الرصيد ${money(equal.balance)})${equal.after.length ? ` - بعدها ${equal.after.length} فرقًا بمجموع ${equal.afterSum > 0 ? "+" : "−"}${money(equal.afterSum)}` : ""}` : "🟰 لم نتساوَ في هذه الفترة");
  if (input.sentAt) out.push(`📤 آخر كشف أُرسل له: ${input.sentAt.slice(0, 10)}`);
  out.push(sum.status === "match" ? "✅ الحسابان متطابقان" : `الفروق: ${sum.total} · مفتوح ${sum.open} · تُرك بقرار ${sum.ignored + sum.kept}`);
  const rows = keyed.filter((k) => isDiff(k.line));
  if (rows.length) out.push("");
  for (const { line, key } of rows) {
    const choice = choices[key];
    const pay = line.kind === "pay" || line.kind === "payShift";
    const what = pay
      ? `عندنا ${money(line.oursPaid ?? 0)} · عنده ${money(line.theirsPaid ?? 0)}`
      : `${line.ours ? `عندنا ${money(line.ours.debit)}` : ""}${line.ours && line.theirs ? " · " : ""}${line.theirs ? `عنده ${money(line.theirs.debit)}` : ""}`;
    const mark = choice ? (choice.kind === "ignore" ? " [تجاهلتُه]" : " [صحيح عندي]") : "";
    out.push(`• ${line.date} - ${KIND_TEXT[line.kind]}: ${what} (${line.diff > 0 ? "+" : "−"}${money(line.diff)})${mark}`);
  }
  return out.join("\n");
}

// ---- storage ----

function readJson<T>(key: string, fallback: T): T {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "null") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadChoices(repId: string): ChoiceMap {
  return readJson<ChoiceStore>(CHOICES_KEY, {})[repId] ?? {};
}

export function saveChoices(repId: string, map: ChoiceMap): void {
  try {
    const all = readJson<ChoiceStore>(CHOICES_KEY, {});
    window.localStorage.setItem(CHOICES_KEY, JSON.stringify({ ...all, [repId]: map }));
  } catch {
    // storage full - the banner says so
  }
}

export function loadSentLog(): Record<string, string[]> {
  return readJson<Record<string, string[]>>(SENT_LOG_KEY, {});
}

/** Called when a statement really went to the rep (manual button or the automatic one). */
export function recordStatementSent(repId: string, at = new Date().toISOString()): void {
  try {
    window.localStorage.setItem(SENT_LOG_KEY, JSON.stringify(noteSent(loadSentLog(), repId, at)));
  } catch {
    // a log only
  }
}
