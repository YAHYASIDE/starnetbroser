/**
 * 📥 «لقطات التحويل» (his Dec 30 2026 ask: «أداة تأخذ كل لقطات إرسال الأموال التي تأتيني على الواتساب وتحللها مثل التي عند المندوبين: رقم
 * العملية، إن كان جاءنا سابقًا تنبهني، وتدريبها لاكتشاف اللقطات المزورة»). His choices: by itself only (no share button), the bank apps are on
 * the same phone, the phone checks first and Claude only what is in doubt, and it only WARNS - nothing is ever recorded.
 *
 * What proves a transfer is the bank's own notification, never the picture. So a receipt is «وصل المال» only when the bank said so; without it
 * the most this says is «لا علامات تزوير ظاهرة». A picture is called forged only on a fact: the bank gave another amount for the same
 * transaction, or he marked it himself.
 *
 * Pure: pictures' text + the bank's notices → what each one is. Business data `starnet_wa_receipts_v1` (backup + team link: a receipt sent to two
 * phones of the team is known on both). Reading: lib/waReceiptsRun.ts. A rep's phone never has this page nor this data.
 */

import { refAgainstDate, refDay } from "./bankilyRef";
import { appFromNotice, type RawBankNotice } from "./bankNotices";
import { formatAmount } from "./formatAmount";
import { checkReceiptBeneficiary, digitsOnly, parseReceipt, receiptDateLabel, receiptRows, type ReceiptRead, type ReceiptRegistry } from "./receiptCheck";
import { normalizeRef, usedRefText, type UsedRef } from "./paymentRefs";
import { isMyNumber, readWalletPage, sedadOutOfOrder } from "./walletPage";

export const WA_RECEIPTS_KEY = "starnet_wa_receipts_v1";
export const WA_RECEIPTS_EVENT = "starnet:wa-receipts";

/** What the phone's reader gives of a picture. */
export interface ShotText {
  hash: string;
  w: number;
  h: number;
  text: string;
  lines: { t: string; x: number; y: number; w: number; h: number }[];
}

/** How the receipt looks - only what is needed to compare it with the good ones (no names, no numbers). */
export interface ShotLook {
  /** The receipt words found (RECEIPT_WORDS). */
  words: string[];
  /** The amount's height next to the page's usual letters. */
  big?: number;
}

export interface WaReceipt {
  id: string;
  /** When the picture came (ISO). */
  at: string;
  /** The picture's number on the phone that has it, and which phone. */
  shot?: number;
  phone?: string;
  from?: { name?: string; phone?: string };
  hash: string;
  bank: string;
  ref?: string;
  /** The number had no readable label: it may be an account's - alone it never makes a repeat. */
  guess?: boolean;
  amount?: number;
  unit?: "CFA" | "MRU";
  /** When the transfer was made, as printed. */
  on?: string;
  to?: "ok" | "mismatch";
  look?: ShotLook;
  /** The bank's own notification of this money: by its transaction number, or by the amount and the time. */
  paid?: { by: "ref" | "amount"; notice: string; at: number; ref?: string };
  /** The bank gave this amount for the same transaction. */
  bankAmount?: number;
  /** The time passed and the bank said nothing (only when its notifications can be compared). */
  silent?: boolean;
  /** Claude looked at it. */
  ai?: { at: string; doubt: "none" | "some" | "strong"; signs: string[] };
  /** Perhaps a transfer: the phone could not read enough to say. */
  maybe?: boolean;
  /** His own word. */
  mark?: "good" | "fake";
  /** What he was told last - never told the same twice. */
  told?: ShotStatus;
  /** Read when he turned it on: known, never announced. */
  old?: boolean;
}

export type ShotStatus = "fake" | "dup" | "doubt" | "paid" | "good" | "wait" | "unsure" | "maybe";

// ---- reading ----

const BANKS: [RegExp, string][] = [
  [/bankily/i, "bankily"],
  [/masr[iv]{1,2}/i, "masrvi"],
  [/\bsedad\b/i, "sedad"],
  [/amanty/i, "amanty"],
  [/orange\s*money|\bmax\s*it\b/i, "orange"],
  [/\bnita\b|mynita/i, "nita"],
  [/\bwave\b/i, "wave"],
  [/moov\s*money/i, "moov"],
  [/\bclick\b/i, "click"],
];

export const SHOT_BANK_LABELS: Record<string, string> = {
  bankily: "بنكيلي", masrvi: "مصرفي", sedad: "سداد", amanty: "أمانتي", orange: "أورانج موني", nita: "نيتا", wave: "ويف", moov: "موف موني", click: "كليك", other: "بنك غير معروف",
};

/** The words a transfer receipt is made of (Latin: the phone's reader does not read Arabic letters). */
export const RECEIPT_WORDS = [
  "montant", "total", "frais", "transaction", "transfert", "référence", "reference", "bénéficiaire", "beneficiaire", "expéditeur", "expediteur", "date", "heure",
  "statut", "succès", "succes", "réussi", "effectué", "envoyé", "reçu", "envoi", "paiement", "compte", "numéro", "motif", "solde", "id trs", "amount", "fee", "status", "successful", "sent",
];

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** The page's rows, right as they are seen: a label and its value on one line are read by the phone as two far pieces. */
export function rowsOf(lines: ShotText["lines"]): string {
  const rows: { y: number; h: number; parts: { x: number; t: string }[] }[] = [];
  for (const l of [...lines].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
    const mid = l.y + l.h / 2;
    const row = rows.at(-1);
    if (row && Math.abs(mid - (row.y + row.h / 2)) < Math.min(row.h, l.h) * 0.6) row.parts.push({ x: l.x, t: l.t });
    else rows.push({ y: l.y, h: l.h, parts: [{ x: l.x, t: l.t }] });
  }
  return rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.t).join("  ")).join("\n");
}

export function bankOf(text: string): string {
  // «Trs ID» is Bankily's own word: its receipt does not always say its name
  return /\btrs\s*id\b|\bid\s*trs\b|(?<![a-z])bkl\s*-/i.test(text) ? "bankily" : (BANKS.find(([re]) => re.test(text))?.[1] ?? "other");
}

/** Is it a transfer receipt? "maybe" = figures of one, but no word of it (an Arabic page: its letters are not read). */
export function transferKind(text: string, read: ReceiptRead): "yes" | "maybe" | "no" {
  // his own app's papers, and Starlink's bills
  if (/star\s*net|starlink|\binvoice\b|\bfacture\b/i.test(text) && bankOf(text) === "other") return "no";
  const words = lookWords(text);
  const strong = words.filter((w) => !["date", "heure", "total", "compte", "statut", "status", "numero", "solde", "sent", "fee", "amount"].includes(plain(w))).length;
  const score = (bankOf(text) !== "other" ? 2 : 0) + (strong >= 2 ? 2 : strong) + (read.amount ? 2 : 0) + (read.ref ? 1 : 0) + (read.at ? 1 : 0);
  if (score >= 5 && (read.amount || read.ref)) return "yes";
  // a transaction number's length (10+ digits) with a date: nearly always a wallet's receipt
  if (/\d{12,}/.test(text.replace(/(\d{6,})\s+(\d{1,10})(?!\d)/g, "$1$2")) && read.at) return "maybe";
  return "no";
}

function lookWords(text: string): string[] {
  const t = plain(text);
  return [...new Set(RECEIPT_WORDS.map(plain))].filter((w) => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(t));
}

function lookOf(shot: ShotText, amount: number | undefined): ShotLook {
  const words = lookWords(shot.text);
  const heights = shot.lines.map((l) => l.h).filter((h) => h > 0).sort((a, b) => a - b);
  const usual = heights[Math.floor(heights.length / 2)];
  if (!amount || !usual) return { words };
  const line = shot.lines.find((l) => l.t.replace(/[\s.,]/g, "").includes(String(amount)));
  return line ? { words, big: Math.round((line.h / usual) * 100) / 100 } : { words };
}

/** A picture's text → the receipt (null = not a transfer). */
export function readShot(shot: ShotText, at: string, myNumbers: string[], extra: Pick<WaReceipt, "shot" | "phone" | "from" | "old"> = {}): WaReceipt | null {
  const rows = parseReceipt(rowsOf(shot.lines));
  const flat = parseReceipt(shot.text);
  const page = readWalletPage(receiptRows(rowsOf(shot.lines)), Date.parse(at));
  // a photo of the bank app's list: the one operation that came to him is the receipt; none or several = only «maybe»
  const his = page?.ops?.filter((o) => o.to && isMyNumber(o.to, myNumbers.map(digitsOnly))) ?? [];
  const { at: on, ...first }: ReceiptRead = page?.ops ? (his.length === 1 ? { ref: his[0]!.ref, amount: his[0]!.amount, unit: his[0]!.unit, at: his[0]!.at, to: his[0]!.to } : {}) : { ...flat, ...rows };
  let ref = first.ref;
  let guess = false;
  if (!ref && !page) {
    // no label was read (an Arabic page): the only long number, or the only one with the day inside it (the other is an account's)
    const mine = myNumbers.map(digitsOnly);
    const long = [...new Set(shot.text.replace(/(\d{6,})[ \t]+(\d{1,10})(?!\d)/g, "$1$2").match(/\d{12,30}/g) ?? [])].filter((n) => !mine.includes(n) && n !== digitsOnly(first.to ?? ""));
    const dated = on ? long.filter((n) => n.includes(yymmdd(on))) : [];
    ref = long.length === 1 ? long[0] : dated.length === 1 ? dated[0] : undefined;
    guess = Boolean(ref);
  }
  const read: ReceiptRead = { ...first, ...(ref ? { ref } : {}), ...(on ? { at: on } : {}) };
  const kind = page?.ops && his.length !== 1 ? "maybe" : transferKind(shot.text, read);
  if (kind === "no") return null;
  const said = checkReceiptBeneficiary(read, myNumbers);
  // a bank's long account number says nothing when his own long one is not written in «حسابي»
  const to = said === "mismatch" && digitsOnly(read.to ?? "").length > 12 && !myNumbers.some((n) => digitsOnly(n).length > 12) ? "unknown" : said;
  return {
    id: `${shot.hash.slice(0, 16)}-${Date.parse(at).toString(36)}`,
    at,
    hash: shot.hash,
    bank: page?.bank ?? bankOf(shot.text),
    ...(ref ? { ref } : {}),
    ...(guess ? { guess } : {}),
    ...(read.amount ? { amount: read.amount, ...(read.unit ? { unit: read.unit } : {}) } : {}),
    ...(on ? { on } : {}),
    ...(to !== "unknown" ? { to } : {}),
    look: lookOf(shot, read.amount),
    ...(kind === "maybe" ? { maybe: true } : {}),
    ...extra,
  };
}

// ---- the bank's word ----

export interface BankMoney {
  id: string;
  app: string;
  at: number;
  amount: number;
  unit?: "CFA" | "MRU";
  ref?: string;
}

/** The bank's notifications that say money came in, amounts as the bank printed them. */
export function moneyIn(raws: RawBankNotice[], myNumbers: string[]): BankMoney[] {
  const out = new Map<string, BankMoney>();
  for (const raw of raws) {
    const n = appFromNotice(raw, myNumbers);
    if (!n.amount || !(n.kind === "in" || n.kind === "transfer" || (n.kind === "unknown" && n.txId))) continue;
    out.set(raw.id, { id: raw.id, app: n.app, at: raw.at, amount: n.amount, ...(n.currencyCode === "MRU" ? { unit: "MRU" as const } : n.currencyCode === "SIFA" ? { unit: "CFA" as const } : {}), ...(n.txId ? { ref: n.txId } : {}) });
  }
  return [...out.values()].sort((a, b) => a.at - b.at);
}

export interface BankView {
  money: BankMoney[];
  /** The bank notifications' reader: when it last saw anything (0 = off). */
  readerAt: number;
  /** This phone, and the money its own bank notifications speak in: another phone's silence says nothing. */
  phone: string;
  here: ("CFA" | "MRU")[];
}

const HOUR = 3_600_000;
/** The bank's notification comes with the money: after this long without it, the receipt is in doubt. */
export const BANK_WAIT_MS = 15 * 60_000;
/** Older than this nothing is compared again. */
const STILL_OPEN_MS = 48 * HOUR;

const sameRef = (a: string | undefined, b: string | undefined) => {
  if (!a || !b) return false;
  const [x, y] = [normalizeRef(a), normalizeRef(b)];
  return x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)));
};

const printedAt = (r: WaReceipt) => (r.on && r.on.length > 10 ? Date.parse(r.on) : NaN);

/** Puts the bank's word on each receipt still open. One notification answers for one receipt only. `withOld`: the first reading's too (they teach). */
export function compareWithBank(list: WaReceipt[], bank: BankView, now: number, withOld = false): WaReceipt[] {
  const first = firstUses(list);
  const twins = twinIds(list);
  const taken = new Set(list.flatMap((r) => (r.paid ? [r.paid.notice] : [])));
  const next = [...list];
  const open = next.map((r, i) => ({ r, i })).filter(({ r }) => !r.paid && !r.maybe && !first.has(r.id) && !twins.has(r.id) && (r.old ? withOld : now - Date.parse(r.at) < STILL_OPEN_MS));
  const settle = (i: number, change: Partial<WaReceipt>) => {
    const { silent: _s, bankAmount: _b, ...rest } = next[i]!;
    next[i] = { ...rest, ...change };
  };
  // its own transaction number first
  for (const { r, i } of open) {
    const m = bank.money.find((x) => sameRef(x.ref, r.ref));
    if (!m) continue;
    // a unit the phone did not read can hide the old / new ouguiya: only the same unit is a fact
    const known = r.amount !== undefined && r.unit !== undefined && r.unit === m.unit;
    if (known && Math.abs(r.amount! - m.amount) >= 1) {
      if (r.bankAmount !== m.amount) settle(i, { bankAmount: m.amount });
      taken.add(m.id);
    } else if (!taken.has(m.id)) {
      settle(i, { paid: { by: "ref", notice: m.id, at: m.at } });
      taken.add(m.id);
    }
  }
  for (const { i } of open) {
    const r = next[i]!;
    if (r.paid || r.bankAmount !== undefined || r.amount === undefined) continue;
    const came = Date.parse(r.at);
    const made = printedAt(r);
    // the printed hour can be another country's
    const from = (Number.isFinite(made) ? Math.min(made, came) : came - 24 * HOUR) - 3 * HOUR;
    const m = bank.money.find((x) => !taken.has(x.id) && x.at >= from && x.at <= came + 2 * HOUR && Math.abs(x.amount - r.amount!) < 1 && (!r.unit || !x.unit || r.unit === x.unit));
    if (m) {
      settle(i, { paid: { by: "amount", notice: m.id, at: m.at, ...(m.ref ? { ref: m.ref } : {}) } });
      taken.add(m.id);
      continue;
    }
    // silence means something only when this kind of money does speak here, and the reader was awake
    const speaks = r.phone === bank.phone && (r.unit ? bank.here.includes(r.unit) : bank.here.length > 0);
    if (!r.silent && !r.old && speaks && now - came > BANK_WAIT_MS && bank.readerAt > came) settle(i, { silent: true });
  }
  return next;
}

// ---- the same one again ----

const usable = (ref: string | undefined): ref is string => Boolean(ref && normalizeRef(ref).length >= 6);

/** Its marks: the transaction number, the very picture, and (no number read) the same bank, amount and minute. */
function marksOf(r: WaReceipt): string[] {
  const out = [`img:${r.hash}`];
  if (usable(r.ref)) {
    const ref = `ref:${normalizeRef(r.ref)}`;
    // a guessed number counts only with its amount
    if (!r.guess) out.push(ref);
    if (r.amount) out.push(`${ref}|${r.amount}`);
  } else if (r.amount && r.on && r.on.length > 10) out.push(`as:${r.bank}|${r.amount}|${r.unit ?? ""}|${r.on}`);
  return out;
}

/** The later ones → the first one with the same mark. The same message on two phones of the team is one receipt, not two. */
export function firstUses(list: WaReceipt[]): Map<string, WaReceipt> {
  const seen = new Map<string, WaReceipt>();
  const out = new Map<string, WaReceipt>();
  for (const r of [...list].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))) {
    const marks = marksOf(r);
    const before = marks.map((m) => seen.get(m)).find(Boolean);
    if (before && !sameMessage(before, r)) out.set(r.id, before);
    for (const m of marks) if (!seen.has(m)) seen.set(m, r);
  }
  return out;
}

/** One WhatsApp on two phones: the same picture saved on both within minutes. */
export function sameMessage(a: WaReceipt, b: WaReceipt): boolean {
  return a.hash === b.hash && Boolean(a.phone && b.phone && a.phone !== b.phone) && Math.abs(Date.parse(a.at) - Date.parse(b.at)) < 10 * 60_000;
}

/** The copies of one message that two phones of the team wrote before they heard of each other: shown and judged once. */
export function twinIds(list: WaReceipt[]): Set<string> {
  const byHash = new Map<string, WaReceipt[]>();
  for (const r of list) byHash.set(r.hash, [...(byHash.get(r.hash) ?? []), r]);
  const out = new Set<string>();
  for (const same of byHash.values()) {
    if (same.length < 2) continue;
    const kept: WaReceipt[] = [];
    for (const r of same.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))) {
      if (kept.some((k) => sameMessage(k, r))) out.add(r.id);
      else kept.push(r);
    }
  }
  return out;
}

export interface UsedElsewhere {
  /** The reps' receipts (receiptCheck.ts) and the portal's orders (paymentRefs.ts). */
  reps: ReceiptRegistry;
  refs: UsedRef[];
  repName: (id: string) => string;
}

/** Already used outside WhatsApp: «في طلب المندوب …» / an order. */
export function usedElsewhere(r: WaReceipt, other: UsedElsewhere): string | null {
  const use = (usable(r.ref) ? other.reps[`ref:${r.ref}`] ?? other.reps[`ref:${normalizeRef(r.ref)}`] : undefined) ?? other.reps[`img:${r.hash}`];
  if (use) return `موجودة في طلب المندوب ${other.repName(use.repId)} يوم ${receiptDateLabel(use.at.slice(0, 10))}`;
  const used = usable(r.ref) ? other.refs.find((u) => normalizeRef(u.key.split("|")[1] ?? "") === normalizeRef(r.ref!)) : undefined;
  return used ? usedRefText(used) : null;
}

// ---- 🎓 what the good ones taught ----

/** How a bank's true receipts are - from those the bank confirmed and those he marked «سليمة». */
export interface BankLesson {
  good: number;
  fake: number;
  /** Every good number has this many characters. */
  refLength?: number;
  /** The day (yymmdd) is written inside the number, starting here. */
  dayAt?: number;
  /** Words on every good receipt. */
  words: string[];
  /** The amount's usual height: [least, most]. */
  big?: [number, number];
  /** The bank's notification carries the very number of the receipt. */
  sameNumber: boolean;
}

/** Fewer good ones than this teach nothing (a rule from three pictures accuses honest people). */
export const LESSON_MIN = 8;

const isGood = (r: WaReceipt) => r.mark !== "fake" && r.bankAmount === undefined && (r.mark === "good" || Boolean(r.paid));
const yymmdd = (on: string) => on.slice(2, 10).replace(/-/g, "");

export function learnBank(list: WaReceipt[], bank: string): BankLesson {
  const mine = list.filter((r) => r.bank === bank && !r.maybe);
  const good = mine.filter(isGood);
  const lesson: BankLesson = { good: good.length, fake: mine.filter((r) => r.mark === "fake").length, words: [], sameNumber: false };
  if (bank === "other") return lesson;
  const refs = good.filter((r) => usable(r.ref) && !r.guess);
  if (refs.length >= LESSON_MIN) {
    const lengths = new Set(refs.map((r) => normalizeRef(r.ref!).length));
    if (lengths.size === 1) lesson.refLength = [...lengths][0]!;
  }
  const dated = refs.filter((r) => r.on);
  if (dated.length >= LESSON_MIN) {
    const at = normalizeRef(dated[0]!.ref!).indexOf(yymmdd(dated[0]!.on!));
    if (at >= 0 && dated.every((r) => normalizeRef(r.ref!).slice(at, at + 6) === yymmdd(r.on!))) lesson.dayAt = at;
  }
  const looks = good.filter((r) => r.look);
  if (looks.length >= LESSON_MIN) {
    lesson.words = [...new Set(looks.flatMap((r) => r.look!.words))].filter((w) => looks.every((r) => r.look!.words.includes(w)));
    const big = looks.flatMap((r) => (r.look!.big ? [r.look!.big] : []));
    if (big.length >= LESSON_MIN) lesson.big = [Math.min(...big), Math.max(...big)];
  }
  const byRef = good.filter((r) => r.paid?.by === "ref").length;
  const otherRef = good.filter((r) => r.paid?.by === "amount" && r.paid.ref && r.ref).length;
  lesson.sameNumber = byRef >= LESSON_MIN && otherRef === 0;
  return lesson;
}

export function learnAll(list: WaReceipt[]): Record<string, BankLesson> {
  return Object.fromEntries([...new Set(list.map((r) => r.bank))].map((b) => [b, learnBank(list, b)]));
}

// ---- the verdict ----

export interface Verdict {
  status: ShotStatus;
  /** Why, in his words - facts first. */
  reasons: string[];
  /** The first one with the same mark. */
  first?: WaReceipt;
  /** Said instead of the status word (a fact, not an accusation). */
  label?: string;
}

const senderKey = (r: WaReceipt) => r.from?.phone || r.from?.name || "";

/** Everything the verdicts need, worked out once for the whole list. */
export interface Judge {
  first: Map<string, WaReceipt>;
  lessons: Record<string, BankLesson>;
  fakeSenders: Set<string>;
  fakeMarks: Map<string, WaReceipt>;
  other: UsedElsewhere;
  /** Sedad's, to compare their numbers with their times. */
  sedad: WaReceipt[];
}

export function makeJudge(list: WaReceipt[], other: UsedElsewhere): Judge {
  const fakes = list.filter((r) => r.mark === "fake");
  return {
    first: firstUses(list),
    lessons: learnAll(list),
    fakeSenders: new Set(fakes.map(senderKey).filter(Boolean)),
    fakeMarks: new Map(fakes.flatMap((r) => marksOf(r).map((m) => [m, r] as const))),
    other,
    sedad: list.filter((r) => r.bank === "sedad" && r.ref && !r.guess && r.mark !== "fake"),
  };
}

/** What looks wrong in the picture itself. `strong`: a fact of the receipt; else only a different look. */
export function shapeSigns(r: WaReceipt, lesson: BankLesson | undefined, other?: WaReceipt[]): { text: string; strong: boolean }[] {
  const out: { text: string; strong: boolean }[] = [];
  const came = Date.parse(r.at);
  if (r.to === "mismatch") out.push({ text: "المال أُرسل إلى رقم ليس من أرقامك", strong: true });
  if (r.on) {
    const made = Date.parse(r.on.length > 10 ? r.on : `${r.on}T12:00`);
    if (made - came > 26 * HOUR) out.push({ text: `تاريخها في المستقبل: ${receiptDateLabel(r.on)}`, strong: true });
    else if (came - made > 36 * HOUR) out.push({ text: `تاريخها قديم: ${receiptDateLabel(r.on)}`, strong: true });
  }
  // 🔢 Bankily's number carries its own day (his Dec 30 2026 find): known from the first receipt
  const inside = r.bank === "bankily" && usable(r.ref) && !r.guess ? refAgainstDate(normalizeRef(r.ref), r.on) : "unknown";
  if (inside === "day") out.push({ text: `رقم العملية يقول ${refDay(normalizeRef(r.ref!))}، واللقطة تقول ${r.on!.slice(2, 10)}`, strong: true });
  if (r.bank === "sedad" && other && r.on) {
    const than = other.find((o) => sedadOutOfOrder({ ref: normalizeRef(r.ref ?? ""), at: r.on }, { ref: normalizeRef(o.ref ?? ""), at: o.on }));
    if (than) out.push({ text: `أرقام سداد تكبر مع الوقت، ورقم هذه لا يناسب تاريخها بجانب لقطة يوم ${receiptDateLabel(than.on!)}`, strong: true });
  }
  if (!lesson) return out;
  const bank = SHOT_BANK_LABELS[r.bank] ?? "البنك";
  if (usable(r.ref) && !r.guess) {
    const ref = normalizeRef(r.ref);
    if (lesson.refLength && ref.length !== lesson.refLength) out.push({ text: `رقم العملية ${ref.length} خانة، وأرقام ${bank} ${lesson.refLength}`, strong: true });
    else if (inside === "unknown" && lesson.dayAt !== undefined && r.on && ref.slice(lesson.dayAt, lesson.dayAt + 6) !== yymmdd(r.on)) out.push({ text: "التاريخ داخل رقم العملية غير التاريخ المكتوب", strong: true });
  }
  if (r.look) {
    // the reader itself misses a word now and then
    const missing = lesson.words.filter((w) => !r.look!.words.includes(w));
    if (missing.length >= 2) out.push({ text: `تنقصها كلمات موجودة في كل لقطات ${bank} السليمة`, strong: false });
    if (lesson.big && r.look.big && (r.look.big < lesson.big[0] * 0.75 || r.look.big > lesson.big[1] * 1.25)) out.push({ text: "حجم خط المبلغ مختلف عن اللقطات السليمة", strong: false });
  }
  if (lesson.sameNumber && r.paid?.by === "amount" && r.paid.ref && r.ref) out.push({ text: "وصل المبلغ نفسه، لكن برقم عملية آخر", strong: true });
  return out;
}

export function judge(r: WaReceipt, j: Judge): Verdict {
  const first = j.first.get(r.id);
  const reasons: string[] = [];
  const known = marksOf(r).map((m) => j.fakeMarks.get(m)).find((f) => f && f.id !== r.id);
  if (r.mark === "fake") return { status: "fake", reasons: ["أنت قلت إنها مزوّرة"], ...(first ? { first } : {}) };
  if (known) return { status: "fake", reasons: ["هي نفسها لقطة علّمتَ عليها «مزوّرة»"], first: known };
  if (r.bankAmount !== undefined && r.mark !== "good") {
    return { status: "fake", label: "لا تطابق البنك", reasons: [`البنك يقول ${amountText(r.bankAmount, r.unit)} لنفس رقم العملية، واللقطة تقول ${amountText(r.amount, r.unit)}`], ...(first ? { first } : {}) };
  }
  const elsewhere = usedElsewhere(r, j.other);
  if (first || elsewhere) {
    if (first) reasons.push(`${usable(r.ref) && sameRef(first.ref, r.ref) ? "رقم العملية نفسه" : first.hash === r.hash ? "الصورة نفسها" : "المبلغ والوقت نفسهما"} وصل يوم ${dayTime(first.at)}${fromText(first) ? ` من ${fromText(first)}` : ""}`);
    if (elsewhere) reasons.push(elsewhere);
    return { status: "dup", reasons, ...(first ? { first } : {}) };
  }
  if (r.mark === "good") return { status: "good", reasons: ["أنت قلت إنها سليمة"] };
  if (r.maybe) return { status: "maybe", reasons: ["قد تكون لقطة تحويل، ولم يستطع الهاتف قراءتها"] };
  const signs = shapeSigns(r, j.lessons[r.bank], j.sedad);
  if (r.paid) {
    const odd = signs.filter((s) => s.text.startsWith("وصل المبلغ")).map((s) => s.text);
    return { status: odd.length ? "doubt" : "paid", reasons: odd.length ? odd : [r.paid.by === "ref" ? "إشعار البنك وصل بنفس رقم العملية" : "إشعار البنك وصل بنفس المبلغ"] };
  }
  if (r.silent) reasons.push("لم يصل إشعار من البنك بهذا المبلغ");
  if (senderKey(r) && j.fakeSenders.has(senderKey(r))) reasons.push("هذا المرسل أرسل لقطة مزوّرة من قبل");
  // Claude looked: his eye replaces the phone's guess about the look, never a fact
  reasons.push(...signs.filter((s) => s.strong || !r.ai).map((s) => s.text));
  if (r.ai && r.ai.doubt !== "none") reasons.push(...r.ai.signs.map((s) => `🤖 ${s}`));
  if (reasons.length) return { status: "doubt", reasons };
  return { status: "unsure", reasons: [r.ai ? "🤖 لا علامات تزوير ظاهرة، لكن البنك لم يؤكدها" : "لا علامات تزوير ظاهرة، لكن البنك لم يؤكدها"] };
}

/** Not decided yet: the bank still has time to speak. */
export function stillWaiting(r: WaReceipt, v: Verdict, now: number): boolean {
  return v.status === "unsure" && !r.old && now - Date.parse(r.at) <= BANK_WAIT_MS + 5 * 60_000;
}

export function statusNow(r: WaReceipt, j: Judge, now: number): Verdict {
  const v = judge(r, j);
  return stillWaiting(r, v, now) ? { status: "wait", reasons: ["ننتظر إشعار البنك"] } : v;
}

/** Claude looks only at what is in doubt or can't be read (his choice), once, and never at the old ones. */
export function needsLook(r: WaReceipt, v: Verdict): boolean {
  if (r.ai || r.old || r.mark || r.shot === undefined) return false;
  return v.status === "doubt" || v.status === "maybe" || v.status === "unsure" || (v.status === "fake" && r.bankAmount !== undefined);
}

// ---- words ----

export const STATUS_WORDS: Record<ShotStatus, { icon: string; label: string }> = {
  fake: { icon: "⛔", label: "مزوّرة" },
  dup: { icon: "🔁", label: "مكررة" },
  doubt: { icon: "⚠️", label: "مشكوك فيها" },
  paid: { icon: "✅", label: "وصل المال" },
  good: { icon: "👍", label: "سليمة" },
  wait: { icon: "⏳", label: "تنتظر البنك" },
  unsure: { icon: "❔", label: "لم يؤكدها البنك" },
  maybe: { icon: "❔", label: "غير مقروءة" },
};

export function amountText(amount: number | undefined, unit: WaReceipt["unit"]): string {
  if (amount === undefined) return "مبلغ غير مقروء";
  return `${formatAmount(amount)} ${unit === "CFA" ? "فرانك" : unit === "MRU" ? "MRU" : ""}`.trim();
}

export function fromText(r: Pick<WaReceipt, "from">): string {
  return r.from?.name || r.from?.phone || "";
}

export function dayTime(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The phone's notification: what it is, how much, from whom, why. Null = nothing to say (yet). */
export function tellText(r: WaReceipt, v: Verdict): string | null {
  if (r.old || r.told === v.status || v.status === "wait" || v.status === "maybe" || v.status === "good" || r.mark) return null;
  const w = STATUS_WORDS[v.status];
  return [`${w.icon} لقطة تحويل ${v.label ?? w.label}: ${amountText(r.amount, r.unit)}`, [SHOT_BANK_LABELS[r.bank], fromText(r) ? `من ${fromText(r)}` : ""].filter(Boolean).join(" · "), ...v.reasons.slice(0, 2)].filter(Boolean).join("\n");
}

// ---- kept ----

/** An older number is caught by its date («تاريخها قديم»), so the list stays small. */
const KEEP_DAYS = 120;
const KEEP_MOST = 3000;

export function trimReceipts(list: WaReceipt[], now: number): WaReceipt[] {
  const from = now - KEEP_DAYS * 24 * HOUR;
  // what he marked «مزوّرة» is a lesson: it stays
  const kept = list.filter((r) => r.mark === "fake" || Date.parse(r.at) >= from);
  return kept.length <= KEEP_MOST ? kept : [...kept].sort((a, b) => a.at.localeCompare(b.at)).slice(-KEEP_MOST);
}

/** Adds what was just read; a message already here from another phone of the team is not added twice. */
export function addReceipt(list: WaReceipt[], r: WaReceipt): WaReceipt[] {
  return list.some((x) => x.id === r.id || sameMessage(x, r)) ? list : [...list, r];
}

export function loadWaReceipts(): WaReceipt[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(WA_RECEIPTS_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((r): r is WaReceipt => Boolean(r && typeof r === "object" && typeof (r as WaReceipt).id === "string" && typeof (r as WaReceipt).at === "string" && typeof (r as WaReceipt).hash === "string")) : [];
  } catch {
    return [];
  }
}

export function saveWaReceipts(list: WaReceipt[], now = Date.now()): void {
  try {
    window.localStorage.setItem(WA_RECEIPTS_KEY, JSON.stringify(trimReceipts(list, now)));
    window.dispatchEvent(new Event(WA_RECEIPTS_EVENT));
  } catch {
    // storage full - the banner says so
  }
}

/** One change on one receipt, on what is stored now. */
export function updateWaReceipt(id: string, change: (r: WaReceipt) => WaReceipt): void {
  saveWaReceipts(loadWaReceipts().map((r) => (r.id === id ? change(r) : r)));
}
