/**
 * كشف حساب الزبون / المورد بشكل فاتورة: the same layout for the shareable image (short: the last
 * operations) and the PDF (every operation). Pure - it returns an HTML string with inline styles
 * only, which imageExport.ts / pdfExport.ts rasterise with the WebView's own text engine.
 */

import { foldedNote, foldedRowNote } from "./sifaFold";
import { dealsInFranc, francBeside, opMoney } from "./opMoney";
import { francPayLine } from "./payCurrency";
import qrcode from "qrcode-generator";
import { formatAmount } from "./formatAmount";
import type { PartyStatementRow, PartyStoreTotals } from "./invoiceStore";
import type { PartyNet } from "./partyNet";
import { LEDGER_CURRENCY_LABELS, LedgerCurrency } from "./ledgerStore";
import { BusinessProfile, DEFAULT_PAYMENT_INSTRUCTIONS, escapeHtml } from "./pdfDocument";

const EPSILON = 0.0001;

/** How many operations the image shows (newest first); the PDF shows all of them. 8 (was 15) since
 * Oct 13 2026: WhatsApp shrinks a tall picture until its text blurs (his «الصورة ليست واضحة دائمًا»),
 * so the picture stays short. */
export const IMAGE_STATEMENT_ROWS = 8;

/** Text size in the picture vs the PDF - bigger, so it stays readable after WhatsApp shrinks it. */
export const IMAGE_FONT_SCALE = 1.3;

/** The statement page made for a picture sent on WhatsApp: every text bigger and the grey text darker
 * (light thin grey is the first thing WhatsApp's compression washes out). */
export function sharpenForImage(html: string, scale = IMAGE_FONT_SCALE): string {
  return html
    .replace(/font-size:(\d+(?:\.\d+)?)px/g, (_, px: string) => `font-size:${Math.round(Number(px) * scale)}px`)
    .replaceAll("#8a94a3", "#3a4250")
    .replaceAll("#5b6472", "#3a4250");
}

/** The operation's icon in the statement (inline SVG, see ICON_PATHS). */
export type StatementIcon = "shipping" | "pay" | "debt" | "adjust" | "return" | "cancel";
/** red = it raises what he owes, green = it lowers it, grey = a cancelled operation (not counted). */
export type StatementTone = "debt" | "paid" | "void";

export interface StatementRowView {
  /** 🔢 The operation's serial number in the whole statement (1 = the oldest), so the picture's last rows keep theirs. */
  seq: number;
  date: string;
  label: string;
  icon: StatementIcon;
  tone: StatementTone;
  /** «أضيفت بواسطة» - the real creator when it was recorded, else «غير مسجل»; undefined for a cancelled operation. */
  addedBy?: string;
  note?: string;
  /** Signed, with its currency - e.g. "+46,000 أوقية". */
  amount: string;
  /** Running balance after this row, with its currency. */
  balance: string;
  due: boolean;
}

export interface StatementTotalsView {
  currency: string;
  total: number;
  paid: number;
  returned: number;
  adjusted: number;
  remaining: number;
  /** 💱 «منه 38,000 سيفا خُصمت بسعر …» under an أوقية balance (sifaFold.ts). */
  foldedNote?: string;
}

/** Everything the statement shows, already in display form (plain data - safe to keep on a
 * PrintableDocument and render later). */
/** ⚖️ His balances in several currencies as one figure in his own currency (lib/partyNet.ts). */
export interface StatementNetView {
  currency: string;
  /** + he owes, − we owe him. */
  amount: number;
  /** «32,000 سيفا عليك ≈ 118,400 أوقية · بسعر 1,000 سيفا = 3,700 أوقية» - one per other currency. */
  lines: string[];
}

export interface StatementData {
  isClient: boolean;
  /** ⚖️ With balances in 2+ currencies: the net in his currency decides what he owes. */
  net?: StatementNetView;
  partyName: string;
  partyPhone?: string;
  /** The client's devices (names), shown under the name. */
  devices?: string[];
  totals: StatementTotalsView[];
  /** Newest first. */
  rows: StatementRowView[];
}

export function statementKindLabel(row: PartyStatementRow, isClient: boolean): string {
  const adjustment = row.adjustment;
  return row.type === "deleted"
    ? "🗑️ عملية محذوفة"
    : row.type === "return"
    ? "↩ مرتجع"
    : row.type === "adjustment" && adjustment
      ? adjustment.direction === "owesUs"
        ? "➕ رصيد عليه"
        : "➖ رصيد له"
      : row.type === "device-charge"
        ? `📡 شحن - ${row.deviceName ?? ""}`
        : row.type === "device-payment"
          ? `💵 دفعة - ${row.deviceName ?? ""}`
          : isClient
            ? "🧾 فاتورة بيع (المتجر)"
            : "🧾 فاتورة شراء";
}

function currencyLabel(code: string): string {
  return LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code;
}

/** «أضيفت بواسطة» for an operation whose creator is not recorded (the records keep no creator yet). */
export const NOT_RECORDED = "غير مسجل";

/** The statement's wording, icon and colour for one operation (the picture and the PDF; the app's list keeps statementKindLabel). */
export function statementRowLook(row: PartyStatementRow, isClient: boolean): { label: string; icon: StatementIcon; tone: StatementTone } {
  const tone: StatementTone = row.type === "deleted" ? "void" : row.delta < 0 ? "paid" : "debt";
  if (row.type === "deleted") return { label: "إلغاء عملية · لا تُحسب", icon: "cancel", tone };
  if (row.type === "return") return { label: "مرتجع", icon: "return", tone };
  if (row.type === "adjustment" && row.adjustment) return { label: row.adjustment.direction === "owesUs" ? "رصيد عليه" : "رصيد له", icon: "adjust", tone };
  if (row.type === "device-charge") return { label: `شحن Starlink · ${row.deviceName ?? ""}`.trim(), icon: "shipping", tone };
  if (row.type === "device-payment") return { label: `تسديد · ${row.deviceName ?? ""}`.trim(), icon: "pay", tone };
  return { label: isClient ? "فاتورة بيع (المتجر)" : "فاتورة شراء", icon: "debt", tone };
}

export function buildStatementData(
  party: { name: string; phone?: string },
  isClient: boolean,
  totals: Record<string, PartyStoreTotals>,
  statement: PartyStatementRow[],
  devices: string[] = [],
  net: PartyNet | null = null,
): StatementData {
  // 🟠 a customer who deals in فرانك: his سيفا balance shows its فرانك beside it (display only)
  const dealsFranc = dealsInFranc(statement.map((r) => ({ currency: r.currencyCode, amount: r.amount, paymentMethod: r.paymentMethod ?? r.adjustment?.paymentMethod })));
  return {
    isClient,
    ...(net ? { net: statementNetView(net, isClient) } : {}),
    partyName: party.name,
    partyPhone: party.phone?.trim() || undefined,
    devices: devices.length > 0 ? devices : undefined,
    totals: Object.entries(totals).map(([code, t]) => ({
      currency: currencyLabel(code),
      total: t.total,
      paid: t.paid,
      returned: t.returned,
      adjusted: t.adjusted,
      remaining: t.remaining,
      ...(t.foldedSifa ? { foldedNote: foldedNote(t.foldedSifa.sifa, t.foldedSifa.rates) } : {}),
    })),
    rows: statement.map((row, index) => {
      const look = statementRowLook(row, isClient);
      // 🟠 a فرانك operation shows «15,000F» (+ its أوقية at its own locked rate in the note) - display only
      const op = { currency: row.currencyCode, amount: row.amount, paymentMethod: row.paymentMethod ?? row.adjustment?.paymentMethod, sifaMruPer1000: row.sifaMruPer1000 ?? row.adjustment?.sifaMruPer1000 };
      const shown = row.type === "deleted" ? undefined : opMoney(op);
      const note = [row.foldedFrom ? foldedRowNote(row.foldedFrom) : shown?.franc ? shown.mru : undefined, row.note?.trim()].filter(Boolean).join(" · ");
      return {
        seq: statement.length - index,
        date: row.date,
        label: look.label,
        icon: look.icon,
        tone: look.tone,
        ...(row.type === "deleted" ? {} : { addedBy: NOT_RECORDED }),
        note: note || undefined,
        amount: row.type === "deleted" ? `${formatAmount(row.amount)} ${currencyLabel(row.currencyCode)}` : `${row.delta < 0 ? "-" : "+"}${shown!.franc ? shown!.text : `${formatAmount(row.amount)} ${currencyLabel(row.currencyCode)}`}`,
        balance: `${formatAmount(row.balanceAfter)} ${currencyLabel(row.currencyCode)}${dealsFranc && row.currencyCode === "SIFA" ? ` ${francBeside(row.balanceAfter)}` : ""}`,
        due: row.balanceAfter > EPSILON,
      };
    }),
  };
}

/** The net as the statement says it: each other currency, which side it is on, and the rate used. */
export function statementNetView(net: PartyNet, isClient: boolean): StatementNetView {
  const side = (v: number) => (v > 0 ? (isClient ? "عليك" : "لك") : isClient ? "لك" : "لنا");
  return {
    currency: currencyLabel(net.currency),
    amount: net.amount,
    lines: net.converted.map((c) => {
      const rate = c.quote ? ` · بسعر ${formatAmount(c.quote.block)} ${currencyLabel(c.quote.foreign)} = ${formatAmount(c.quote.mru)} ${currencyLabel("MRU")}` : "";
      return `${formatAmount(Math.abs(c.amount))} ${currencyLabel(c.currency)} ${side(c.amount)} ≈ ${formatAmount(Math.abs(c.inBase))} ${currencyLabel(net.currency)}${rate}`;
    }),
  };
}

export interface WhatsAppContact {
  country: string;
  flag: string;
  dial: string;
  number: string;
  /** Opens a WhatsApp chat with that number - what the QR code encodes. */
  link: string;
}

/** The statement's WhatsApp numbers (Mauritania then Mali), skipping any left empty. */
export function whatsappContacts(business: BusinessProfile): WhatsAppContact[] {
  const entries = [
    { country: "موريتانيا", flag: "🇲🇷", dial: "222", number: business.whatsappMauritania },
    { country: "مالي", flag: "🇲🇱", dial: "223", number: business.whatsappMali },
  ];
  return entries.flatMap((entry) => {
    const number = (entry.number ?? "").replace(/\D/g, "");
    if (!number) return [];
    return [{ country: entry.country, flag: entry.flag, dial: entry.dial, number, link: `https://wa.me/${entry.dial}${number}` }];
  });
}

/** A QR code as an inline SVG, drawn at the given pixel size. */
export function qrSvg(text: string, size: number): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr
    .createSvgTag({ cellSize: 4, margin: 2, scalable: true })
    .replace("<svg ", `<svg width="${size}" height="${size}" style="display:block" `);
}

const C = {
  ink: "#14181f",
  muted: "#5b6472",
  line: "#e1e5ea",
  soft: "#f4f6f8",
  brand: "#075985",
  brand2: "#0284c7",
  due: "#d0332f",
  dueSoft: "#fdecec",
  clear: "#1a9e5c",
  clearSoft: "#e8f6ee",
};

function money(value: number): string {
  return formatAmount(Math.abs(value));
}

/** "-10,000 أوقية" as the number (kept left-to-right) followed by its currency word, so the sign
 * stays on the number and the word reads after it in the RTL row. */
function moneyCell(value: string): string {
  const space = value.indexOf(" ");
  if (space < 0) return `<bdi dir="ltr">${escapeHtml(value)}</bdi>`;
  return `<bdi dir="ltr">${escapeHtml(value.slice(0, space))}</bdi> ${escapeHtml(value.slice(space + 1))}`;
}

/** The "how to pay" lines (settings ← بيانات النشاط, or the default ones), one per line. */
export function paymentMethodLines(business: BusinessProfile): string[] {
  return (business.paymentInstructions?.trim() || DEFAULT_PAYMENT_INSTRUCTIONS)
    .split("\n")
    .map((line) => line.replace(/^[•\-\s]+/, "").trim())
    .filter(Boolean);
}

/** The block under the statement: the payment methods, then one small QR code per WhatsApp
 * number beside the number (and its country code), then the e-mail. Empty when nothing is set. */
export function contactBlockHtml(business: BusinessProfile, qrSize = 64, sifaOwed?: number): string {
  const e = escapeHtml;
  const email = business.email?.trim();
  const contacts = whatsappContacts(business);
  const methods = paymentMethodLines(business);
  if (!email && contacts.length === 0 && methods.length === 0) return "";
  const payment = methods.length
    ? `<div style="padding:10px 12px;border-radius:12px;background:#fff;border:1px solid ${C.line};margin-bottom:10px">` +
      `<div style="font-size:14px;font-weight:800;color:${C.ink};margin-bottom:6px">💳 طرق الدفع المتاحة</div>` +
      methods
        .map((m) => `<div dir="ltr" style="font-size:15px;font-weight:700;color:${C.brand};text-align:right;padding:3px 0">${e(m)}</div>`)
        .join("") +
      (francPayLine(sifaOwed) ? `<div style="font-size:13px;font-weight:700;color:${C.ink};padding:4px 0 0">${e(francPayLine(sifaOwed))}</div>` : "") +
      `</div>`
    : "";
  const cards = contacts
    .map(
      (c) =>
        `<div style="flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:8px;border:1px solid ${C.line};border-radius:12px;background:#fff">` +
        `<div style="flex:none">${qrSvg(c.link, qrSize)}</div>` +
        `<div style="min-width:0"><div style="font-size:12px;font-weight:700;color:${C.ink}">${c.flag} واتساب ${e(c.country)}</div>` +
        `<div dir="ltr" style="font-size:14px;font-weight:800;color:${C.brand};text-align:right;white-space:nowrap">+${e(c.dial)} ${e(c.number)}</div></div>` +
        `</div>`,
    )
    .join("");
  return (
    `<div style="margin-top:18px;padding:12px;border-radius:14px;background:${C.soft};border:1px solid ${C.line}">` +
    payment +
    (cards
      ? `<div style="text-align:center;font-size:12px;font-weight:700;color:${C.muted};margin-bottom:8px">للتواصل - امسح الرمز لفتح واتساب</div>` +
        `<div style="display:flex;gap:8px">${cards}</div>`
      : "") +
    (email
      ? `<div style="margin-top:10px;text-align:center;font-size:14px;color:${C.ink}">✉️ <span dir="ltr" style="font-weight:700">${e(email)}</span></div>`
      : "") +
    `</div>`
  );
}

export interface StatementHtmlOptions {
  /** Page width in CSS px - the image is phone-shaped, the PDF A4 (794). */
  width: number;
  /** Show at most this many operations (newest first); undefined = all. */
  maxRows?: number;
  /** 🖼️ The picture (his Oct 29 2026 ask «أزل الأجهزة… صورة طبيعية ليست طويلة»): no device list under the name. */
  hideDevices?: boolean;
}

/** The statement's reference number «SN-yyyymmdd-XXXX» - the same for the same party and moment. */
export function statementReference(partyName: string, generatedAt: string): string {
  const day = (generatedAt.match(/\d{4}-\d{2}-\d{2}/) ?? [""])[0].replace(/-/g, "") || "00000000";
  let h = 2166136261;
  for (const ch of `${partyName}|${generatedAt}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return `SN-${day}-${(h >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(-4)}`;
}

/** The operation icons (Feather-style paths, stroke drawn in the current colour). */
const ICON_PATHS: Record<StatementIcon, string> = {
  shipping: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>',
  pay: '<rect x="2.5" y="6" width="19" height="13" rx="2"/><path d="M2.5 10h19"/>',
  debt: '<path d="M12 5v14M5 12h14"/>',
  adjust: '<path d="M4 7h10M4 17h16"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
  return: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  cancel: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5l7 7"/>',
};

function iconHtml(icon: StatementIcon, size = 14): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-left:4px">${ICON_PATHS[icon]}</svg>`;
}

/** The colours of the statement (the approved design of Dec 5 2026, «اختر هاذ»). */
const S = {
  navy: "#0b1f3a",
  navy2: "#163463",
  ink: "#111827",
  muted: "#6b7280",
  line: "#d9dee6",
  zebra: "#e9edf1",
  debt: "#b91c1c",
  debtSoft: "#fdecec",
  paid: "#15803d",
  paidSoft: "#e7f5ec",
  voidGrey: "#6b7280",
};

/** The invoice-style statement page (the approved design: navy header, due card, summary cards, zebra rows with serial numbers). */
export function buildStatementHtml(
  data: StatementData,
  business: BusinessProfile,
  generatedAt: string,
  options: StatementHtmlOptions,
): string {
  const e = escapeHtml;
  const title = data.isClient ? "كشف حساب عميل" : "كشف حساب مورد";
  const titleFr = data.isClient ? "Relevé de compte client" : "Relevé de compte fournisseur";
  const dueWord = data.isClient ? "المبلغ المستحق عليك" : "المبلغ المستحق لك";
  const dueFr = data.isClient ? "Montant dû" : "Montant à recevoir";
  const partyLabel = data.isClient ? "السيد/ة · Client" : "المورد · Fournisseur";
  // ⚖️ 2+ currencies: the net in his currency is what he owes (or is owed) - never one currency alone.
  const net = data.net;
  const owed = net
    ? net.amount > EPSILON ? [{ currency: net.currency, remaining: net.amount }] : []
    : data.totals.filter((t) => t.remaining > EPSILON);
  const credit = net
    ? net.amount < -EPSILON ? [{ currency: net.currency, remaining: net.amount }] : []
    : data.totals.filter((t) => t.remaining < -EPSILON);
  const netNote = net
    ? `<div style="margin:0 0 12px;padding:8px 10px;border-radius:10px;background:${S.zebra};font-size:12px;color:${S.muted}">` +
      `<div style="font-weight:700;color:${S.ink}">⚖️ الحساب بعملتك (${e(net.currency)})${Math.abs(net.amount) <= EPSILON ? " - متعادل" : ""}</div>` +
      net.lines.map((l) => `<div>${e(l)}</div>`).join("") +
      `</div>`
    : "";

  const dueBox =
    owed.length > 0
      ? `<div style="margin:16px 0 14px;padding:18px 22px;border-radius:16px;background:${S.debtSoft};border:1.5px solid #f3b4b4;display:flex;justify-content:space-between;align-items:center;gap:16px">` +
        `<div><div style="font-size:14px;font-weight:700;color:${S.debt}">${dueWord}</div>` +
        `<div dir="ltr" style="font-size:11.5px;color:${S.debt};opacity:.8;text-align:right;margin-top:2px">${dueFr}</div></div>` +
        `<div dir="ltr" style="text-align:left">` +
        owed
          .map(
            (t) =>
              `<div style="font-size:36px;font-weight:800;color:${S.debt};line-height:1">${e(money(t.remaining))}</div>` +
              `<div dir="rtl" style="font-size:14px;font-weight:700;color:${S.debt};margin-top:4px;text-align:right">${e(t.currency)}</div>`,
          )
          .join("") +
        `</div></div>`
      : `<div style="margin:16px 0 14px;padding:16px;border-radius:16px;background:${S.paidSoft};border:1.5px solid #a7dcb9;font-size:17px;font-weight:800;color:${S.paid};text-align:center">✓ لا يوجد مبلغ مستحق${net && Math.abs(net.amount) <= EPSILON ? " - الحساب متعادل" : ""}</div>`;
  const creditLine = credit
    .map(
      (t) =>
        `<div style="margin:-6px 0 12px;font-size:13px;color:${S.paid};font-weight:700">رصيد ${data.isClient ? "لك" : "لنا"}: <span dir="ltr">${e(money(t.remaining))}</span> ${e(t.currency)}</div>`,
    )
    .join("");

  // 📇 The summary cards: one row of cards per currency (only the figures that are not zero).
  const card = (label: string, value: string, unit: string, color = S.ink) =>
    `<div style="flex:1;min-width:0;border:1px solid ${S.line};border-radius:12px;padding:10px 10px 9px;background:#fff">` +
    `<div style="font-size:11.5px;color:${S.muted}">${label}</div>` +
    `<div dir="ltr" style="font-size:16px;font-weight:800;color:${color};text-align:right;margin-top:4px">${value}</div>` +
    `<div style="font-size:10.5px;color:${S.muted};font-weight:600">${unit}</div></div>`;
  const cardsHtml = data.totals
    .map((t) => {
      const cards = [
        card(data.isClient ? "إجمالي المبيعات" : "إجمالي المشتريات", e(money(t.total)), e(t.currency)),
        card("المدفوع", e(money(t.paid)), e(t.currency), S.paid),
        ...(Math.abs(t.returned) > EPSILON ? [card("المرتجع", e(money(t.returned)), e(t.currency))] : []),
        ...(Math.abs(t.adjusted) > EPSILON ? [card("رصيد سابق", `${t.adjusted > 0 ? "+" : "-"}${e(money(t.adjusted))}`, e(t.currency))] : []),
        t.remaining < -EPSILON
          ? card("رصيد له", e(money(t.remaining)), e(t.currency), S.paid)
          : card("المتبقي", e(money(t.remaining)), e(t.currency), t.remaining > EPSILON ? S.debt : S.paid),
      ];
      return `<div style="display:flex;gap:8px;margin-bottom:8px">${cards.join("")}</div>` + (t.foldedNote ? `<div style="margin:-2px 0 8px;font-size:11.5px;color:${S.muted}">${e(t.foldedNote)}</div>` : "");
    })
    .join("");

  const shown = options.maxRows === undefined ? data.rows : data.rows.slice(0, options.maxRows);
  const rowsHtml = shown
    .map((row, index) => {
      const color = row.tone === "debt" ? S.debt : row.tone === "paid" ? S.paid : S.voidGrey;
      const strike = row.tone === "void" ? "text-decoration:line-through;" : "";
      const weight = row.tone === "void" ? "600" : "700";
      const bg = index % 2 ? S.zebra : "#ffffff";
      const kindColor = row.tone === "void" ? S.voidGrey : color;
      return (
        `<tr style="background:${bg}">` +
        `<td style="padding:8px 6px;border-bottom:1px solid ${S.line};font-size:11.5px;font-weight:700;color:${S.muted};text-align:center;vertical-align:top">#${row.seq}</td>` +
        `<td dir="ltr" style="padding:8px 6px;border-bottom:1px solid ${S.line};font-size:11.5px;white-space:nowrap;text-align:right;color:${S.muted};vertical-align:top">${e(row.date)}</td>` +
        `<td style="padding:8px 6px;border-bottom:1px solid ${S.line};font-size:12.5px;vertical-align:top;overflow-wrap:anywhere">` +
        `<span style="display:inline-block;font-weight:700;color:${kindColor};${strike}">${iconHtml(row.icon)}${e(row.label)}</span>` +
        (row.note ? `<span style="display:block;font-size:10.5px;color:${S.muted};margin-top:2px">${e(row.note)}</span>` : "") +
        (row.addedBy ? `<span style="display:block;font-size:10.5px;color:${S.muted};margin-top:3px">أضيفت بواسطة: ${e(row.addedBy)}</span>` : "") +
        `</td>` +
        `<td dir="ltr" style="padding:8px 6px;border-bottom:1px solid ${S.line};font-size:12.5px;white-space:nowrap;text-align:right;vertical-align:top;font-weight:${weight};color:${kindColor};${strike}">${moneyCell(row.amount)}</td>` +
        `<td dir="ltr" style="padding:8px 6px;border-bottom:1px solid ${S.line};font-size:12.5px;white-space:nowrap;text-align:right;vertical-align:top;font-weight:700;color:${row.due ? S.debt : S.paid}">${moneyCell(row.balance)}</td>` +
        `</tr>`
      );
    })
    .join("");
  const th = (label: string, width = "") =>
    `<th style="padding:9px 8px;text-align:right;font-size:12px;font-weight:700;background:${S.navy};color:#fff;${width ? `width:${width};` : ""}">${label}</th>`;
  const operations =
    data.rows.length === 0
      ? `<p style="text-align:center;color:${S.muted};padding:12px">لا توجد عمليات</p>`
      : `<div style="display:flex;justify-content:space-between;align-items:baseline;margin:6px 0 8px">` +
        `<div style="font-size:15px;font-weight:800;color:${S.ink}">تفاصيل العمليات</div>` +
        `<div style="font-size:12px;color:${S.muted}">${shown.length < data.rows.length ? `آخر ${shown.length} عملية من أصل ${data.rows.length}` : `عرض ${data.rows.length} من أصل ${data.rows.length} عمليات`}</div>` +
        `</div>` +
        `<table style="width:100%;border-collapse:collapse;table-layout:auto"><thead><tr>` +
        th("#", "7%") + th("التاريخ", "16%") + th("البيان") + th("المبلغ", "17%") + th("الرصيد بعدها", "17%") +
        `</tr></thead><tbody>${rowsHtml}</tbody></table>`;

  const devices = data.devices?.length && !options.hideDevices
    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;max-width:320px">` +
      data.devices
        .map((d) => `<span dir="ltr" style="font-size:11.5px;padding:3px 9px;border-radius:999px;background:#f0f3f7;border:1px solid ${S.line};color:${S.muted}">${e(d)}</span>`)
        .join("") +
      `</div>`
    : "";
  const contact = [business.phone, business.address].filter(Boolean).map((v) => e(v!)).join(" · ");
  const reference = statementReference(data.partyName, generatedAt);

  return (
    `<div dir="rtl" style="width:${options.width}px;box-sizing:border-box;background:#fff;color:${S.ink};font-family:Tahoma,Arial,sans-serif">` +
    // header: navy, the brand on the right, the bilingual title on the left
    `<div style="display:flex;justify-content:space-between;align-items:center;gap:16px;padding:22px 26px;background:${S.navy};color:#fff">` +
    `<div style="display:flex;align-items:center;gap:12px">` +
    `<div style="width:44px;height:44px;border-radius:12px;background:${S.navy2};border:1px solid #2c4b7d;display:flex;align-items:center;justify-content:center">${iconHtmlWithStroke("#fff", 24)}</div>` +
    `<div><div dir="ltr" style="font-size:26px;font-weight:800;letter-spacing:1px">${e(business.name)}</div>` +
    `<div style="font-size:12px;color:#b8c6dc;margin-top:2px">${contact || "Starlink · الخدمات والاشتراكات"}</div></div></div>` +
    `<div style="text-align:left"><div style="font-size:20px;font-weight:800">${title}</div>` +
    `<div dir="ltr" style="font-size:12px;color:#b8c6dc;margin-top:3px;text-align:right">${titleFr}</div></div>` +
    `</div>` +
    // the issue date and the reference
    `<div style="display:flex;justify-content:space-between;gap:12px;padding:14px 26px;background:#f5f7fa;border-bottom:1px solid ${S.line};font-size:12.5px;color:${S.muted}">` +
    `<span>تاريخ الإصدار: <b dir="ltr" style="color:${S.ink};font-weight:700">${e(generatedAt)}</b></span>` +
    `<span>الرقم المرجعي: <b dir="ltr" style="color:${S.ink};font-weight:700;font-family:Consolas,'Courier New',monospace;letter-spacing:.4px">${e(reference)}</b></span>` +
    `</div>` +
    `<div style="padding:18px 26px 22px">` +
    // the party
    `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px">` +
    `<div><div style="font-size:12px;color:${S.muted}">${partyLabel}</div>` +
    `<div style="font-size:22px;font-weight:800;margin-top:2px">${e(data.partyName)}</div>` +
    (data.partyPhone ? `<div dir="ltr" style="font-size:13px;color:${S.muted};text-align:right;margin-top:3px">${e(data.partyPhone)}</div>` : "") +
    `</div>${devices}</div>` +
    dueBox +
    creditLine +
    netNote +
    cardsHtml +
    operations +
    // the payment methods and the WhatsApp codes (the same block as before)
    contactBlockHtml(
      business,
      64,
      data.net
        ? data.net.currency === LEDGER_CURRENCY_LABELS.SIFA ? Math.max(0, data.net.amount) : 0
        : (data.totals.find((t) => t.currency === LEDGER_CURRENCY_LABELS.SIFA)?.remaining ?? 0),
    ) +
    `<div style="margin-top:14px;padding-top:10px;border-top:1px solid ${S.line};text-align:center;font-size:11.5px;color:${S.muted}">${e(business.name)} - شكراً لتعاملكم معنا</div>` +
    `</div>` +
    `</div>`
  );
}

/** The brand mark's star, drawn in the given colour. */
function iconHtmlWithStroke(color: string, size: number): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 17l-5.3 2.6 1-5.8-4.2-4.1 5.9-.9z"/></svg>`;
}
