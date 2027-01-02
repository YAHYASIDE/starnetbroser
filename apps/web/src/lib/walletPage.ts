/**
 * 🧾 The pages money comes in from Bankily and Sedad, read by the shape of their figures (his Dec 31 2026 pictures: «احفظ كل إيصالات بنكيلي هذه كلها»,
 * then «هذا كله سداد»). The phone's reader gives Latin letters and digits only, so an Arabic page is figures without words: the unit may stand before the
 * amount or alone in a row, Bankily's Arabic window writes the year first («26-12-23») and its time a row lower, the bank's SMS cuts the number over two rows,
 * and «Notifications» / «Comptes» hold many operations. The same reading with the app closed: native ReceiptRead.java.
 */

import { bankilyStamp } from "./bankilyRef";
import { readMasrvi } from "./masrviPage";

export interface WalletRead {
  bank: "bankily" | "sedad" | "masrvi";
  ref?: string;
  amount?: number;
  unit?: "CFA" | "MRU";
  /** «yyyy-mm-dd», with «Thh:mm» when its time was read. */
  at?: string;
  to?: string;
  from?: string;
  /** The page's owner got it (a notification that names only the sender). */
  in?: boolean;
  /** Phone credit, no transfer. */
  credit?: boolean;
  /** A list page's operations, top first (then nothing else is set). */
  ops?: WalletRead[];
}

const DAY_MS = 86_400_000;
const NUM = "\\d{1,3}(?:[ .,\\u00a0\\u202f]\\d{3})+";
const UNIT = "(F\\s?CFA|CFA|XOF|MR[UÙÚÜO]|UM)";
const AMOUNT = new RegExp(`(?<![\\d.,])(?<!\\d[:/\\-])(${NUM}|\\d+)(?:[.,](\\d{1,2}))?\\s*${UNIT}(?![a-z])`, "gi");
const UNIT_FIRST = new RegExp(`(?<![a-z])${UNIT}\\s*:?\\s*(${NUM}|\\d+)(?:[.,](\\d{1,2}))?(?!\\d)(?![:/\\-]\\d)`, "gi");
const UNIT_ALONE = new RegExp(`(?<![a-z])${UNIT}(?![a-z])`, "i");
const FIGURE = new RegExp(`(?<![\\da-z])(?<!\\d[.,:/\\-])(${NUM}|\\d{1,7})(?:[.,](\\d{1,2}))?(?![\\da-z])(?![.:/\\-]\\d)`, "gi");
/** A phone of the country, or a bank account. */
const PARTY = /(?<!\d)(?<!\d[.,:/-])(?:\d{20,30}|(?:\+?222)?[2-4]\d{7})(?!\d)/g;
const RUN = /(?<!\d)\d{12,30}(?!\d)/g;
const TIME = /(?<![\d:])(\d{1,2}):(\d{2})(?:[:.](\d{2}))?(?![\d:])/;
const DAY = /(?<![\d:])(\d{1,2})[/.\- ](\d{1,2})[/.\- ](20\d{2}|\d{2})(?!\d)/g;
const DAY_ISO = /(?<!\d)(20\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/;
const ONLY_DIGITS = /^[\dOoIl|\s]+$/;
const TRS = /(?<![a-z0-9])(?:trs\s*[il1|]d|[il1|]d\s*(?:de\s*)?trs)(?![a-z])/i;
const RECEIVER = /(?<![a-z])(?:receveur|b[ée]n[ée]ficiaire|destinataire)/i;
const SENDER = /(?<![a-z])(?:exp[ée]diteur|[ée]metteur)/i;
const BOOKED = /(?<![a-z])bkl\s*[-–—]|(?<![a-z])[dc]r\s+\d/i;
const AMOUNT_WORD = /montant|amount|المبلغ/i;
const NOT_AMOUNT = /solde|balance|frais|taxe|الرصيد/i;
const DATE_WORD = /(?<![a-z])date(?![a-z])/i;
const SEDAD_REF = /(?<![a-z0-9])TR\s?([\dOoIl|]{9,14})(?![a-z0-9])/i;
/** 4.320,00 and 200.0: the unit's Arabic word is not read. */
const SEDAD_AMOUNT = /(?<![\d.,:/])(\d{1,3}(?:[.,]\d{3})+|\d{1,7})[.,](\d{2}|0)(?![\d.,:/])/g;

const digits = (s: string) => s.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").replace(/\D/g, "");
const partiesOf = (row: string | undefined) => (row?.match(PARTY) ?? []).map(digits);
const value = (whole: string, cents?: string) => Number(whole.replace(/\D/g, "") + (cents ? `.${cents}` : ""));
const unitOf = (u: string): "CFA" | "MRU" => (/cfa|xof/i.test(u) ? "CFA" : "MRU");
const dated = (ref: string | undefined, now: number) => {
  const stamp = bankilyStamp(ref);
  return stamp !== null && Math.abs(Date.parse(stamp) - now) < 800 * DAY_MS;
};

/** The Bankily numbers of a row: whole, in two groups, or cut at the end of the row. */
function numbersIn(rows: string[], i: number, now: number): string[] {
  const row = rows[i]!;
  const next = rows[i + 1] ?? "";
  const out: string[] = [];
  const add = (n: string) => dated(n, now) && out.push(n);
  for (const m of row.matchAll(/(?<!\d)\d{6,19}(?!\d)/g)) {
    if (m[0].length === 19) add(m[0]);
    else {
      const rest = /^((?:[ \t]\d{1,10})+)(?!\d)/.exec(row.slice(m.index + m[0].length));
      const joined = m[0] + (rest ? digits(rest[1]!) : "");
      if (joined.length === 19) add(joined);
      else if (m[0].length >= 12 && !rest && ONLY_DIGITS.test(next)) add(m[0] + digits(next));
    }
  }
  return out;
}

/** The number of the one a label names: on its row, or the row under it (a long name goes on there). */
function labelled(rows: string[], label: RegExp): string | undefined {
  for (let i = 0; i < rows.length; i++) {
    const m = label.exec(rows[i]!);
    if (!m) continue;
    for (const s of [rows[i]!.slice(m.index + m[0].length), rows[i + 1] ?? ""]) {
      const n = /\+?(\d[\d ]{6,}\d)/.exec(s);
      if (n && digits(n[1]!).length >= 8) return digits(n[1]!);
    }
  }
  return undefined;
}

/** The only figure of a row that can be an amount; two = nothing is guessed. */
function figureOf(row: string | undefined): number | undefined {
  if (!row) return undefined;
  const s = row.replace(PARTY, " | ").replace(RUN, " | ").replace(new RegExp(TIME.source, "g"), " | ").replace(DAY_ISO, " | ").replace(DAY, " | ");
  if (new RegExp(AMOUNT.source, "i").test(s)) return undefined;
  const all = [...s.matchAll(FIGURE)];
  return all.length === 1 ? value(all[0]![1]!, all[0]![2]) : undefined;
}

function readAmount(rows: string[], bank: WalletRead["bank"], to: string | undefined): Pick<WalletRead, "amount" | "unit"> {
  let best: { v: number; unit: "CFA" | "MRU"; score: number } | undefined;
  const take = (v: number | undefined, unit: string, score: number) => {
    if (v && v > 0 && (!best || score > best.score)) best = { v, unit: unitOf(unit), score };
  };
  rows.forEach((row, i) => {
    const above = rows[i - 1] ?? "";
    const near = `${row}\n${new RegExp(AMOUNT.source, "i").test(above) ? "" : above}`;
    const said = AMOUNT_WORD.test(near);
    if (!said && NOT_AMOUNT.test(near)) return;
    const beside = to !== undefined && (partiesOf(row).includes(to) || partiesOf(above).includes(to));
    const score = said ? 100 : beside ? 30 : 10;
    let rest = row;
    for (const m of row.matchAll(AMOUNT)) {
      // a phone or an account written before the unit is no amount
      if (/^\d{8,}$/.test(m[1]!)) continue;
      take(value(m[1]!, m[2]), m[3]!, score);
      rest = rest.replace(m[0], " ");
    }
    for (const m of rest.matchAll(UNIT_FIRST)) {
      if (/^\d{8,}$/.test(m[2]!)) continue;
      take(value(m[2]!, m[3]), m[1]!, score);
      rest = rest.replace(m[0], " ");
    }
    const alone = UNIT_ALONE.exec(rest);
    if (alone) take(figureOf(rest) ?? figureOf(above) ?? figureOf(rows[i + 1]), alone[1]!, score - 1);
  });
  if (!best && bank === "sedad") {
    for (const row of rows) if (!/[km]?b?\/s/i.test(row)) for (const m of row.matchAll(SEDAD_AMOUNT)) take(value(m[1]!, m[2]), "MRU", m[2]!.length === 2 ? 20 : 15);
  } else if (!best && to) {
    // the unit was not read at all: the only figure beside the receiver
    rows.forEach((row, i) => partiesOf(row).includes(to) && take(figureOf(row) ?? figureOf(rows[i + 1]), "MRU", 1));
  }
  return best ? { amount: best.v, unit: best.unit } : {};
}

function dayOf(y: number, mo: number, d: number): string | undefined {
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : undefined;
}

function dayIn(row: string, now: number, stamp: string | null): string | undefined {
  const iso = DAY_ISO.exec(row);
  if (iso) return dayOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  for (const m of row.matchAll(DAY)) {
    const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const last = dayOf(c < 100 ? 2000 + c : c, b, a);
    // the year first or last: the one the number says, else the one nearest to now
    const first = c < 100 ? dayOf(2000 + a, b, c) : undefined;
    if (!last || !first) {
      if (last ?? first) return last ?? first;
      continue;
    }
    const inside = stamp?.slice(0, 10);
    if (last === inside || first === inside) return inside;
    const far = (d: string) => Math.abs(Date.parse(d) - now);
    return far(first) < far(last) ? first : last;
  }
  return undefined;
}

function readDate(rows: string[], now: number, stamp: string | null): string | undefined {
  const at = (i: number) => {
    const row = rows[i];
    const day = row && dayIn(row, now, stamp);
    if (!day) return undefined;
    const here = TIME.exec(row);
    const under = here ? null : TIME.exec(rows[i + 1] ?? "");
    // a row lower only with its seconds: the hour of a chat has none
    const t = here ?? (under?.[3] ? under : null);
    return t && Number(t[1]) < 24 && Number(t[2]) < 60 ? `${day}T${t[1]!.padStart(2, "0")}:${t[2]}` : day;
  };
  let timed: string | undefined;
  let any: string | undefined;
  for (let i = 0; i < rows.length; i++) {
    const said = DATE_WORD.test(rows[i]!);
    const got = at(i) ?? (said ? at(i + 1) : undefined);
    if (!got) continue;
    if (said) return got;
    if (!timed && got.length > 10) timed = got;
    any ??= got;
  }
  return timed ?? any;
}

const clean = (r: WalletRead): WalletRead => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== false)) as unknown as WalletRead;

function readOperation(above: string[], ref: string, booked: boolean, now: number): WalletRead | null {
  const first = above.findLastIndex((r) => (booked ? BOOKED : AMOUNT_WORD).test(r));
  if (first < 0) return null;
  // a notification's day stands over its amount
  const rows = above.slice(booked || first === 0 ? first : first - 1);
  const who = booked ? rows.slice(1).flatMap(partiesOf) : [];
  const to = booked ? who[1] : labelled(rows, RECEIVER);
  const from = booked ? who[0] : labelled(rows, SENDER);
  return clean({ bank: "bankily", ref, to, from, in: booked ? /(?<![a-z])cr\s+\d/i.test(rows[0]!) : !to && Boolean(from), credit: booked && /recharge/i.test(rows[0]!), ...readAmount(rows, "bankily", undefined), at: readDate(rows, now, bankilyStamp(ref)) });
}

/** «Notifications» and «Comptes»: each operation ends with its number. */
function readOperations(rows: string[], now: number): WalletRead[] {
  const booked = rows.some((r) => BOOKED.test(r));
  if (!booked && (rows.some((r) => TRS.test(r)) || !rows.some((r) => RECEIVER.test(r) || SENDER.test(r)))) return [];
  const out: WalletRead[] = [];
  let from = 0;
  rows.forEach((_, i) => {
    const ref = numbersIn(rows, i, now)[0];
    if (!ref) return;
    const op = readOperation(rows.slice(from, i), ref, booked, now);
    from = i + 1;
    if (!op) return;
    const same = out.findIndex((o) => o.ref === ref);
    if (same < 0) out.push(op);
    // its fees and its taxes carry the same number: the transfer is the one with the amount
    else if (!out[same]!.amount && op.amount) out[same] = op;
  });
  return out.length === 1 && !booked && !out[0]!.amount ? [] : out;
}

/** What a page of the two says; null = it is neither. */
export function readWalletPage(rows: string[], now: number): WalletRead | null {
  const text = rows.join("\n");
  const ops = readOperations(rows, now);
  if (ops.length === 1) return ops[0]!;
  if (ops.length > 1) return { bank: "bankily", ops };
  const refs = [...new Set(rows.flatMap((_, i) => numbersIn(rows, i, now)))];
  // two windows on one page: which figures are whose is not known
  if (refs.length > 1) return { bank: "bankily", ops: refs.map((ref) => ({ bank: "bankily", ref })) };
  const tr = refs.length ? null : SEDAD_REF.exec(text);
  const bank = refs.length ? "bankily" : tr || /(?<![a-z])sedad(?![a-z])/i.test(text) ? "sedad" : null;
  if (!bank) {
    const his = readMasrvi(rows, /orange|amanty|(?<![a-z])(?:nita|wave|click)(?![a-z])|moov/i.test(text));
    if (!his) return null;
    const { top = 0, ...read } = his;
    return clean({ bank: "masrvi", ...read, unit: "MRU", at: readDate(rows.slice(top), now, null) ?? readDate(rows, now, null) });
  }
  const ref = refs[0] ?? (tr ? `TR${digits(tr[1]!)}` : undefined);
  const from = labelled(rows, SENDER);
  let to = labelled(rows, RECEIVER);
  if (!to) {
    // no word beside it: a bank account, the phone next to the amount, or the only phone on the page
    const all = rows.flatMap((r, i) => partiesOf(r).map((n) => ({ n, near: [i - 1, i, i + 1].some((k) => UNIT_ALONE.test(rows[k] ?? "")) }))).filter((x) => x.n !== ref && x.n !== from);
    to = (all.find((x) => x.n.length >= 20) ?? all.find((x) => x.near) ?? (new Set(all.map((x) => x.n)).size === 1 ? all[0] : undefined))?.n;
  }
  return clean({ bank, ref, to, from, ...readAmount(rows, bank, to), at: readDate(rows, now, bankilyStamp(ref)) });
}

/** A phone with its country code ends with his number; a bank's 23 digits hold his account number between the branch and the key. */
export function isMyNumber(to: string, mine: string[]): boolean {
  return mine.some((n) => {
    if (n.length < 8 || to.length < 8) return false;
    if (to.endsWith(n) || n.endsWith(to)) return true;
    if (to.length === 23 && n.length <= 11) return to.slice(10, 21).includes(n);
    return n.length === 23 && to.length <= 11 && n.slice(10, 21).includes(to);
  });
}

export const SEDAD_REF_SHAPE = /^TR\d{11}$/;
/** A sender in a country beside prints his own hour. */
const ZONE_MS = 190 * 60_000;

/** Sedad's numbers grow with the time (his six receipts, Dec 14-25 2026): a smaller one cannot be hours later than a bigger one. */
export function sedadOutOfOrder(a: { ref?: string; at?: string }, b: { ref?: string; at?: string }): boolean {
  if (!a.ref || !b.ref || !SEDAD_REF_SHAPE.test(a.ref) || !SEDAD_REF_SHAPE.test(b.ref) || a.ref === b.ref) return false;
  if (!a.at || !b.at || a.at.length <= 10 || b.at.length <= 10) return false;
  const apart = Date.parse(a.at) - Date.parse(b.at);
  return Math.abs(apart) > ZONE_MS && a.ref > b.ref !== apart > 0;
}
