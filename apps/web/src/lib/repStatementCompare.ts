/**
 * 📥 «قارن بكشف المندوب» (his Dec 9 2026 ask: «خانة يحمل فيها PDF الحساب الذي يرسله المندوب… يقارن مع حسابي من إلى
 * وتظهر لي النتيجة»). The rep keeps his own statement in another app (a «كشف حساب» PDF: date, details, عليه, له,
 * balance); it is read here and set against «ما عليه» in ours, for one currency and one period. His choices: inside
 * «📄 الكشف»; payments («له») compared as each day's total (he writes one line for what we split in several); every
 * line side by side; nothing kept (the file holds customers' passwords). Read only, pure.
 */

export interface PdfTextItem {
  page: number;
  x: number;
  y: number;
  str: string;
}

/** One line of the rep's own statement. */
export interface TheirRow {
  /** yyyy-mm-dd */
  date: string;
  details: string;
  /** «عليه» (adds to his debt) and «له» (a payment). */
  debit: number;
  credit: number;
  /** His balance after it, «عليه» positive. */
  balance: number;
  /** Its place in his file (oldest first). */
  index: number;
}

/** One of our «ما عليه» lines in the compared currency. */
export interface OurRow {
  id: string;
  date: string;
  text: string;
  email?: string;
  debit: number;
  credit: number;
}

export type CompareKind = "same" | "amount" | "ours" | "theirs" | "pay" | "payShift";

export interface CompareLine {
  kind: CompareKind;
  date: string;
  ours?: OurRow;
  theirs?: TheirRow;
  /** Payment lines: the day's totals. */
  oursPaid?: number;
  theirsPaid?: number;
  /** What this line adds to «ours − his» («عليه» positive). */
  diff: number;
}

export interface CompareResult {
  from: string;
  to: string;
  lines: CompareLine[];
  /** «عليه» positive. */
  theirs: { opening: number; closing: number; openingFromLump: boolean };
  ours: { opening: number; closing: number };
  /** ours − his at the start and at the end. */
  openingGap: number;
  closingGap: number;
}

const DATE = /^(20\d\d)-(\d\d)-(\d\d)$/;
const NUMBER = /^-?[\d,]+(\.\d+)?$/;

function num(s: string): number {
  return Number(s.replace(/,/g, ""));
}

function clean(s: string): string {
  return s.normalize("NFKC").replace(/\s+/g, " ").trim();
}

/**
 * His PDF's text (pdf.js items with their place) → its rows. A row is the line with a date; its three numbers are
 * placed under the headers «الرصيد» / «له» / «عليه» (nearest header column); the details are the other words of that
 * line and of the lines under it until the next row (a long email wraps, a note goes below).
 */
export function parseTheirStatement(items: PdfTextItem[]): TheirRow[] {
  const all = items.map((i) => ({ ...i, str: clean(i.str) })).filter((i) => i.str);
  // column centres from the header («الرصيد / له / عليه»), else the usual left-to-right order
  const head = (word: RegExp) => all.find((i) => word.test(i.str))?.x;
  const cols = { balance: head(/^الرصي?د$/), credit: head(/^له$/), debit: head(/^عليه$/) };
  const pages = [...new Set(all.map((i) => i.page))].sort((a, b) => a - b);
  const rows: TheirRow[] = [];
  for (const page of pages) {
    const onPage = all.filter((i) => i.page === page);
    const dates = onPage.filter((i) => DATE.test(i.str)).sort((a, b) => b.y - a.y);
    for (let d = 0; d < dates.length; d++) {
      const anchor = dates[d]!;
      const nextY = dates[d + 1]?.y ?? -Infinity;
      const same = onPage.filter((i) => Math.abs(i.y - anchor.y) < 2 && i !== anchor);
      const numbers = same.filter((i) => NUMBER.test(i.str)).sort((a, b) => a.x - b.x);
      if (numbers.length < 3) continue;
      let balance: number, credit: number, debit: number;
      if (cols.balance !== undefined && cols.credit !== undefined && cols.debit !== undefined) {
        const at = (x: number) => numbers.reduce((best, n) => (Math.abs(n.x - x) < Math.abs(best.x - x) ? n : best));
        balance = num(at(cols.balance).str);
        credit = num(at(cols.credit).str);
        debit = num(at(cols.debit).str);
      } else {
        [balance, credit, debit] = numbers.slice(0, 3).map((n) => num(n.str)) as [number, number, number];
      }
      const used = new Set(numbers.slice(0, 3));
      const words = [
        ...same.filter((i) => !used.has(i)),
        ...onPage.filter((i) => i.y < anchor.y - 1 && i.y > nextY + 1 && !DATE.test(i.str) && !/^\d\d-\d\d-20\d\d$/.test(i.str) && !/^\d+\/\d+$/.test(i.str)),
      ]
        .sort((a, b) => b.y - a.y || b.x - a.x)
        .map((i) => i.str);
      rows.push({ date: anchor.str, details: clean(words.join(" ")).replace(/(\S)\s+(om|com|co|m|l\.com|\.com)\b/g, "$1$2"), debit, credit, balance, index: rows.length });
    }
  }
  return rows;
}

function localPart(s: string | undefined): string | undefined {
  const m = s?.toLowerCase().match(/([a-z0-9._-]{4,})@/);
  return m?.[1];
}

function dayShift(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function near(a: string, b: string): boolean {
  return a === b || dayShift(a, 1) === b || dayShift(a, -1) === b;
}

/** The comparison: charges one by one (email, then same amount the same day, then ±1 day, then the closest amount
 * the same day), payments as each day's total. */
export function compareStatements(input: { theirs: TheirRow[]; ours: OurRow[]; from: string; to: string; oursOpening: number }): CompareResult {
  const { from, to } = input;
  const inRange = (d: string) => d >= from && d <= to;
  const before = input.theirs.filter((r) => r.date < from);
  let theirsRows = input.theirs.filter((r) => inRange(r.date));
  // his very first line carrying a whole balance at once (the debt brought in) is his opening, not an operation
  const first = input.theirs[0];
  let openingFromLump = false;
  let theirsOpening = before.length ? before[before.length - 1]!.balance : first ? first.balance - first.debit + first.credit : 0;
  if (!before.length && first && inRange(first.date) && first.credit === 0 && first.debit > 0 && Math.abs(first.debit - first.balance) < 0.5) {
    theirsOpening = first.balance;
    openingFromLump = true;
    theirsRows = theirsRows.filter((r) => r !== first);
  }
  const theirsClosing = theirsRows.length ? theirsRows[theirsRows.length - 1]!.balance : theirsOpening;
  const ours = input.ours.filter((r) => inRange(r.date));
  const oursClosing = input.oursOpening + ours.reduce((s, r) => s + r.debit - r.credit, 0);

  const tCharges = theirsRows.filter((r) => r.debit > 0 || r.credit === 0);
  const oCharges = ours.filter((r) => r.debit > 0);
  const tUsed = new Set<TheirRow>();
  const oUsed = new Set<OurRow>();
  const lines: CompareLine[] = [];
  const pair = (t: TheirRow, o: OurRow) => {
    tUsed.add(t);
    oUsed.add(o);
    const diff = o.debit - t.debit;
    lines.push({ kind: Math.abs(diff) < 0.5 ? "same" : "amount", date: o.date, ours: o, theirs: t, diff });
  };
  const pass = (match: (t: TheirRow, o: OurRow) => boolean, pick?: (t: TheirRow, cands: OurRow[]) => OurRow | undefined) => {
    for (const t of tCharges) {
      if (tUsed.has(t)) continue;
      const cands = oCharges.filter((o) => !oUsed.has(o) && match(t, o));
      const o = pick ? pick(t, cands) : cands[0];
      if (o) pair(t, o);
    }
  };
  // 1. the same email (his may be cut: «…@outlook.c»), a day apart at most
  pass((t, o) => {
    const l = localPart(t.details);
    return Boolean(l && near(t.date, o.date) && (localPart(o.email) === l || localPart(o.text) === l || o.text.toLowerCase().includes(l)));
  });
  // 2. same amount the same day, then a day apart
  pass((t, o) => t.date === o.date && Math.abs(t.debit - o.debit) < 0.5);
  pass((t, o) => near(t.date, o.date) && Math.abs(t.debit - o.debit) < 0.5);
  // 3. what is left the same day: the closest amount (said «اختلف المبلغ»)
  pass(
    (t, o) => t.date === o.date,
    (t, c) => [...c].sort((a, b) => Math.abs(a.debit - t.debit) - Math.abs(b.debit - t.debit))[0],
  );
  for (const t of tCharges) if (!tUsed.has(t)) lines.push({ kind: "theirs", date: t.date, theirs: t, diff: -t.debit });
  for (const o of oCharges) if (!oUsed.has(o)) lines.push({ kind: "ours", date: o.date, ours: o, diff: o.debit });

  // payments: each day's total
  const paid = new Map<string, { o: number; t: number }>();
  for (const r of theirsRows) if (r.credit > 0) paid.set(r.date, { o: paid.get(r.date)?.o ?? 0, t: (paid.get(r.date)?.t ?? 0) + r.credit });
  for (const r of ours) if (r.credit > 0) paid.set(r.date, { o: (paid.get(r.date)?.o ?? 0) + r.credit, t: paid.get(r.date)?.t ?? 0 });
  const days = [...paid.keys()].sort();
  const payLines: CompareLine[] = days.map((d) => {
    const p = paid.get(d)!;
    return { kind: "pay", date: d, oursPaid: p.o, theirsPaid: p.t, diff: p.t - p.o };
  });
  // the same payment written a day apart: +x one day, -x the next
  for (let i = 0; i + 1 < payLines.length; i++) {
    const a = payLines[i]!;
    const b = payLines[i + 1]!;
    if (Math.abs(a.diff) > 0.5 && Math.abs(a.diff + b.diff) < 0.5 && dayShift(a.date, 1) === b.date) {
      a.kind = "payShift";
      b.kind = "payShift";
    }
  }
  lines.push(...payLines);
  lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.kind === "pay" || a.kind === "payShift" ? 1 : 0) - (b.kind === "pay" || b.kind === "payShift" ? 1 : 0)));

  return {
    from,
    to,
    lines,
    theirs: { opening: theirsOpening, closing: theirsClosing, openingFromLump },
    ours: { opening: input.oursOpening, closing: oursClosing },
    openingGap: input.oursOpening - theirsOpening,
    closingGap: oursClosing - theirsClosing,
  };
}

/** His file's dates: the first and the last (the period offered by default). */
export function theirSpan(rows: TheirRow[]): { from: string; to: string } | null {
  if (!rows.length) return null;
  const dates = rows.map((r) => r.date).sort();
  return { from: dates[0]!, to: dates[dates.length - 1]! };
}
