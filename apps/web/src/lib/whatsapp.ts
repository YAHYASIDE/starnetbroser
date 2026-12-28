/**
 * wa.me link building for the account card's "تواصل عبر واتساب" action. Deliberately pure/
 * framework-free (no window, no DOM) so the phone-number normalization and message wording are
 * directly testable.
 */

import { foldedNote } from "./sifaFold";
import { opMoney, opMoneyLine } from "./opMoney";
import { francPayLine, methodLabel, sifaToFranc } from "./payCurrency";
import { paymentInstructions } from "./pdfDocument";
import { StarlinkAccountSummary } from "@starnet/shared";
import {
  computeBalanceByCurrency,
  LEDGER_CURRENCIES,
  LEDGER_CURRENCY_LABELS,
  PAYMENT_METHOD_LABELS,
  LedgerEntry,
  sortEntriesNewestFirst,
} from "./ledgerStore";
import { computeShipmentPaymentStatus, PaymentAllocation } from "./paymentAllocationStore";
import { formatAmount } from "./formatAmount";
import { dropDoubledCode } from "./phoneCountryCodes";
import { isOwnMailAddress, OWN_MAIL_NOTE } from "./ownMail";
import { Invoice, invoiceBalanceDue, invoicePaymentStatus, invoiceSubtotal, invoiceTotal } from "./invoiceStore";
import { getStoreItem, StoreItemRegistry } from "./storeStore";

/** Strips everything but digits and a leading "00" international-dialing prefix - wa.me wants a
 * bare digit string with the country code, no "+", no "00", no spaces/dashes. Returns null for
 * anything too short to plausibly be a real number (an empty/placeholder phone field), so callers
 * can hide the WhatsApp action entirely rather than link to an unusable "wa.me/123". */
export function normalizePhoneForWhatsApp(phone: string | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  digits = dropDoubledCode(digits);
  return digits.length >= 8 ? digits : null;
}

/** null when the account has no usable phone number - callers must hide the action, never link
 * to a broken wa.me URL. */
export function buildWhatsAppLink(phone: string | undefined, message?: string): string | null {
  const normalized = normalizePhoneForWhatsApp(phone);
  if (!normalized) return null;
  const base = `https://wa.me/${normalized}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/** His own WhatsApp (Mali, +223 74 64 61 58): a device with no registered customer, or none with a number, opens a chat with
 * it carrying the device's email and «الزبون غير معروف لنضيفهم» (his Dec 9 2026 ask), so he can add the customer. */
export const OWNER_UNKNOWN_CUSTOMER_PHONE = "22374646158";
export const UNKNOWN_CUSTOMER_NOTE = "الزبون غير معروف لنضيفهم";

/** The chat link. A text with an email address goes through api.whatsapp.com: his Dec 9 2026 test - the same chat opened with
 * a plain text, but a wa.me link whose text carried the device's email showed «تعذّر فتح رابط الدردشة هذا». */
export function chatUrl(number: string, text?: string): string {
  const query = text ? `text=${encodeURIComponent(text)}` : "";
  if (text && text.includes("@")) return `https://api.whatsapp.com/send?phone=${number}${query ? `&${query}` : ""}`;
  return `https://wa.me/${number}${query ? `?${query}` : ""}`;
}

export function buildUnknownCustomerLink(email?: string): string {
  const text = [email?.trim(), UNKNOWN_CUSTOMER_NOTE].filter(Boolean).join("\n");
  return chatUrl(OWNER_UNKNOWN_CUSTOMER_PHONE, text);
}

/** A device card's WhatsApp link (his Dec 9 2026 report: a registered customer with a number opened WhatsApp with no chat).
 * The REGISTERED customer's number comes first - the same one the card's name, the edit sheet and the messages use - then
 * the number typed on the device itself; with neither, his own chat via buildUnknownCustomerLink. */
export function buildCardWhatsAppLink(input: {
  customerPhone?: string;
  devicePhone?: string;
  message?: string;
  email?: string;
}): string {
  const number = normalizePhoneForWhatsApp(input.customerPhone) ?? normalizePhoneForWhatsApp(input.devicePhone);
  return number ? chatUrl(number, input.message) : buildUnknownCustomerLink(input.email);
}

/** The three canned messages the card's WhatsApp menu offers - kept together so their exact
 * wording is reviewable and testable in one place. */
export function buildExpiryReminderMessage(email?: string): string {
  // 🎁 His offer wording (Dec 9 2026): a reminder that the device ends tonight, and the services he can switch it to.
  // His Dec 9 2026 ask: the full email of the device is in it, and the customer's name is not (no greeting by name).
  const address = email?.trim();
  return (
    `السلام عليكم ورحمة الله،\n\n` +
    `نذكّركم بأن اشتراك Starlink الخاص بكم ينتهي الليلة.\n` +
    (address ? `📧 البريد: ${address}\n` : "") +
    `\n` +
    `إذا كنت مهتمًا بتفعيل جهازك الليلة، اختر إحدى الخدمات التي تريدها:\n` +
    `• 500G\n` +
    `• 100G\n` +
    `• 50G\n` +
    `• تجوال غير محدود\n` +
    `• خدمة SIS ضعيف\n` +
    `• خدمة واتساب\n\n` +
    `أو إذا كان عندك مبلغ معين، أرسله لنا وسنرسل لك الخدمة المتوفرة له.\n\n` +
    `⭐ STAR NET\n\n` +
    `💡 ممكن نفعّلك جهازك الآن وتدفع بعدين`
  );
}

/** The operator's own wording for every "you owe us" WhatsApp reminder (device ledger and client
 * debt alike): the amounts per currency, never summed, then how to pay. */
function debtReminderText(name: string, owedAmounts: string[], sifaOwed = 0): string {
  // 🟠 His rule: أورانج موني / نيتا count in فرانك (5 فرانك = 1 سيفا) - the customer sees what to send.
  const franc = francPayLine(sifaOwed);
  return (
    `السلام عليكم ورحمة الله وبركاته\n\n` +
    `${name}،\n\n` +
    `نود تذكيركم بأن عليكم حاليًا رصيدًا بقيمة ${owedAmounts.join(" و")}\n\n` +
    `يرجى تسوية المبلغ في أقرب وقت، حتى يبقى حسابكم محدثًا وتستمر خدماتكم دون أي تأخير.\n\n` +
    `💳 طرق الدفع المتاحة:\n\n` +
    `${paymentInstructions()}\n\n` +
    (franc ? `${franc}\n\n` : "") +
    `بعد إتمام الدفع، يرجى إرسال إشعار أو صورة العملية عبر الواتساب لتأكيد الدفع وتحديث حسابكم.\n\n` +
    `⭐ STAR NET.OM`
  );
}

/** STAR NET's own payment-collection numbers (not customer data) - shown to the customer inside
 * the balance-reminder WhatsApp message so they know where to send payment. Built entirely from
 * the local customer ledger (see ledgerStore.ts), same as buildAccountStatementMessage below -
 * deliberately never account.balanceDue (Starlink's own synced subscription balance), which is an
 * unrelated, purely internal figure the customer has no reason to see. */
export function buildBalanceReminderMessage(accountName: string, entries: LedgerEntry[]): string {
  const balances = computeBalanceByCurrency(entries);
  const owedAmounts = LEDGER_CURRENCIES.filter((currency) => (balances[currency] ?? 0) > 0.0001).map(
    (currency) => `${formatAmount(balances[currency]!)} ${LEDGER_CURRENCY_LABELS[currency]}`,
  );

  if (owedAmounts.length === 0) {
    return (
      `مرحبًا ${accountName} 👋\n\n` +
      `نود إعلامك بأنه لا يوجد لديك أي رصيد مستحق حاليًا. شكرًا لتعاملك معنا 🙏\n\n` +
      `- STAR NET`
    );
  }

  return debtReminderText(accountName, owedAmounts, balances.SIFA ?? 0);
}

/** Store-debt payment reminder for a client with an outstanding retail balance (invoiceStore.ts) -
 * the same "here's what you owe and how to pay" tone as buildBalanceReminderMessage above, but for
 * the store's own business rather than a device's Starlink ledger, a separate concern. */
export function buildStoreDebtReminderMessage(clientName: string, balanceByCurrency: Record<string, number>): string {
  const owedAmounts = Object.entries(balanceByCurrency)
    .filter(([, amount]) => amount > 0.0001)
    .map(([currency, amount]) => `${formatAmount(amount)} ${LEDGER_CURRENCY_LABELS[currency as keyof typeof LEDGER_CURRENCY_LABELS] ?? currency}`);

  if (owedAmounts.length === 0) {
    return (
      `مرحبًا ${clientName} 👋\n\n` +
      `نود إعلامك بأنه لا يوجد لديك أي رصيد مستحق حاليًا في المتجر. شكرًا لتعاملك معنا 🙏\n\n` +
      `- STAR NET`
    );
  }

  return debtReminderText(clientName, owedAmounts, balanceByCurrency.SIFA ?? 0);
}

/** Store account summary for a client or supplier (AccountsSection's WhatsApp options) - one block
 * per currency with invoiced/paid/remaining, never converted or summed across currencies. */
export function buildStoreStatementMessage(
  partyName: string,
  totalsByCurrency: Record<string, { total: number; paid: number; returned: number; adjusted: number; remaining: number; foldedSifa?: { sifa: number; rates: number[] } }>,
  partyKind: "client" | "supplier",
  /** ⚖️ 2+ currencies: the net in his currency, said once at the end (statementDocument.ts view). */
  net?: { currency: string; amount: number; lines: string[] },
): string {
  const label = (currency: string) => LEDGER_CURRENCY_LABELS[currency as keyof typeof LEDGER_CURRENCY_LABELS] ?? currency;
  const blocks = Object.entries(totalsByCurrency).map(([currency, t]) => {
    const lines = [
      `💰 ${label(currency)}:`,
      `• ${partyKind === "client" ? "مجموع المبيعات" : "مجموع المشتريات"}: ${formatAmount(t.total)}`,
      `• المدفوع: ${formatAmount(t.paid)}`,
    ];
    if (Math.abs(t.returned) > 0.0001) lines.push(`• المرتجع: ${formatAmount(t.returned)}`);
    if (Math.abs(t.adjusted) > 0.0001) lines.push(`• رصيد إضافي: ${t.adjusted > 0 ? "+" : "-"}${formatAmount(Math.abs(t.adjusted))}`);
    const remainingLabel =
      t.remaining > 0.0001
        ? partyKind === "client"
          ? "المتبقي عليكم"
          : "المتبقي لكم"
        : t.remaining < -0.0001
          ? partyKind === "client"
            ? "رصيدكم لدينا"
            : "رصيدنا لديكم"
          : "المتبقي";
    lines.push(`• ${remainingLabel}: ${formatAmount(Math.abs(t.remaining))}`);
    if (t.foldedSifa) lines.push(`  (${foldedNote(t.foldedSifa.sifa, t.foldedSifa.rates)})`);
    return lines.join("\n");
  });

  return (
    `مرحبًا ${partyName} 👋\n\n` +
    `كشف حسابكم لدى متجر STAR NET:\n\n` +
    (blocks.length > 0 ? blocks.join("\n\n") : "لا توجد حركات مسجلة بعد.") +
    (net
      ? `\n\n⚖️ الحساب بعملتكم (${net.currency}):\n` +
        net.lines.map((l) => `• ${l}`).join("\n") +
        `\n• ${Math.abs(net.amount) <= 0.005 ? "الحساب متعادل ✓ - لا شيء عليكم" : net.amount > 0 ? `${partyKind === "client" ? "المتبقي عليكم" : "المتبقي لكم"}: ${formatAmount(net.amount)} ${net.currency}` : `${partyKind === "client" ? "رصيدكم لدينا" : "رصيدنا لديكم"}: ${formatAmount(-net.amount)} ${net.currency}`}`
      : "") +
    `\n\nشكرًا لتعاملكم معنا 🙏\n- STAR NET`
  );
}

/** Representative's account summary (representatives page WhatsApp options): his share of his
 * devices' profit, what is still owed to him per currency, and cash he is holding. */
export function buildRepStatementMessage(
  repName: string,
  summary: { profitUsd: number; repShareUsd: number; pendingCount: number },
  owedByCurrency: Record<string, number>,
  cashHeldByCurrency: Record<string, number>,
): string {
  const label = (currency: string) => LEDGER_CURRENCY_LABELS[currency as keyof typeof LEDGER_CURRENCY_LABELS] ?? currency;
  const list = (values: Record<string, number>) =>
    Object.entries(values)
      .filter(([, v]) => Math.abs(v) > 0.0001)
      .map(([c, v]) => `${formatAmount(v)} ${label(c)}`)
      .join(" و") || "0";
  const lines = [
    `مرحبًا ${repName} 👋`,
    "",
    "ملخص حسابك لدى STAR NET:",
    `• ربح الأجهزة المرتبطة بك: ${formatAmount(summary.profitUsd)} USD`,
    `• حصتك من الربح: ${formatAmount(summary.repShareUsd)} USD`,
    `• المستحق لك حاليًا: ${list(owedByCurrency)}`,
  ];
  if (Object.values(cashHeldByCurrency).some((v) => Math.abs(v) > 0.0001)) {
    lines.push(`• نقد لديك لم يُسلَّم بعد: ${list(cashHeldByCurrency)}`);
  }
  if (summary.pendingCount > 0) {
    lines.push(`• ${summary.pendingCount} عملية بانتظار تسديد تكلفة Starlink - تُحتسب حصتك منها بعد التسديد`);
  }
  lines.push("", "- STAR NET");
  return lines.join("\n");
}

/** Same summary with figures already formatted in the currency the operator chose to view the
 * representative in (أوقية / سيفا / both) - `balance` is his whole running balance in words. */
export function buildRepSummaryMessage(
  repName: string,
  summary: { profit: string; share: string; balance: string; pendingCount: number },
): string {
  const lines = [
    `مرحبًا ${repName} 👋`,
    "",
    "ملخص حسابك لدى STAR NET:",
    `• ربح الأجهزة المرتبطة بك: ${summary.profit}`,
    `• حصتك من الربح: ${summary.share}`,
    `• رصيدك: ${summary.balance}`,
  ];
  if (summary.pendingCount > 0) {
    lines.push(`• ${summary.pendingCount} عملية بانتظار تسديد تكلفة Starlink - تُحتسب حصتك منها بعد التسديد`);
  }
  lines.push("", "- STAR NET");
  return lines.join("\n");
}

const PAYMENT_STATUS_SUFFIX: Record<"unpaid" | "partial" | "paid", string> = {
  unpaid: "",
  partial: " (مدفوعة جزئيًا)",
  paid: " (مدفوعة بالكامل)",
};

/**
 * "كشف الحساب" - a detailed statement built entirely from the local customer ledger (see
 * ledgerStore.ts): the current balance per currency, followed by every recorded transaction
 * newest-first. Deliberately never mentions account.balanceDue (Starlink's own synced
 * subscription balance) - this statement is only about what the customer owes/is owed by the
 * operator, a separate concern.
 *
 * `allocations` (optional, defaults to none) only ever adds each shipment's own PAYMENT status
 * (unpaid/partial/paid) - this message is sent directly to the customer over WhatsApp, so it must
 * never include Starlink's own cost, the D mark, or profit/loss, all of which are the operator's
 * internal business figures, never the customer's business.
 */
export function buildAccountStatementMessage(
  accountName: string,
  entries: LedgerEntry[],
  allocations: PaymentAllocation[] = [],
): string {
  const balances = computeBalanceByCurrency(entries);
  const balanceLines = LEDGER_CURRENCIES.filter((currency) => balances[currency]).map((currency) => {
    const balance = balances[currency]!;
    return balance > 0
      ? `• عليه ${formatAmount(balance)} ${LEDGER_CURRENCY_LABELS[currency]}${currency === "SIFA" ? ` (🟠 بأورانج / نيتا: ${formatAmount(sifaToFranc(balance))} فرانك)` : ""}`
      : `• له ${formatAmount(-balance)} ${LEDGER_CURRENCY_LABELS[currency]}`;
  });

  const entryLines = sortEntriesNewestFirst(entries).map((entry) => {
    const kindLabel = entry.kind === "debit" ? "عليه" : "له";
    // 🟠 a فرانك payment shows «15,000F ≈ 10,800 أوقية» (the equivalent at its own locked rate), not «3,000 سيفا»
    const francOp = opMoney(entry).franc;
    const amount = francOp ? opMoneyLine(entry) : `${formatAmount(entry.amount)} ${LEDGER_CURRENCY_LABELS[entry.currency]}`;
    const method = entry.paymentMethod ? ` (${francOp ? PAYMENT_METHOD_LABELS[entry.paymentMethod] : methodLabel(entry.paymentMethod, entry.currency, entry.amount)})` : "";
    const note = entry.note ? ` - ${entry.note}` : "";
    const paymentStatus = entry.kind === "debit" ? PAYMENT_STATUS_SUFFIX[computeShipmentPaymentStatus(entry, allocations)] : "";
    return `${entry.date}: ${kindLabel} ${amount}${method}${note}${paymentStatus}`;
  });

  return (
    `كشف حساب - ${accountName} 📋\n\n` +
    (balanceLines.length > 0
      ? `الرصيد الحالي:\n${balanceLines.join("\n")}\n\n`
      : `لا يوجد رصيد مستحق حاليًا.\n\n`) +
    (entryLines.length > 0 ? `تفاصيل الحركات:\n${entryLines.join("\n")}\n\n` : "") +
    `- STAR NET`
  );
}

/**
 * "فاتورة بيع/شراء" sent directly to the customer/supplier over WhatsApp - built entirely from one
 * store invoice (invoiceStore.ts). Only ever sent for a sale (the customer is who reads it); a
 * purchase invoice has no WhatsApp action in the UI since the supplier didn't ask STAR NET for one.
 */
export function buildInvoiceMessage(invoice: Invoice, items: StoreItemRegistry, counterpartyName: string): string {
  const currencyLabel = LEDGER_CURRENCY_LABELS[invoice.currencyCode as keyof typeof LEDGER_CURRENCY_LABELS] ?? invoice.currencyCode;
  const title = invoice.kind === "sale" ? "فاتورة بيع" : "فاتورة شراء";

  const lineTexts = invoice.lines.flatMap((line) => {
    const item = getStoreItem(items, line.itemId);
    const name = item?.name ?? "مادة";
    const unit = item?.unit ?? "";
    const lineTotal = line.quantity * line.unitPrice;
    const texts = [`• ${name}: ${formatAmount(line.quantity)} ${unit} × ${formatAmount(line.unitPrice)} ${currencyLabel} = ${formatAmount(lineTotal)} ${currencyLabel}`];
    if (line.shippingCharge !== undefined) {
      texts.push(`  🚚 شحن: ${formatAmount(line.shippingCharge)} ${currencyLabel}`);
    }
    return texts;
  });

  const subtotal = invoiceSubtotal(invoice);
  const total = invoiceTotal(invoice);
  const due = invoiceBalanceDue(invoice);
  const status = invoicePaymentStatus(invoice);
  const refund = invoice.refund ?? 0;
  const statusLine = invoice.returnOfInvoiceId
    ? [refund > 0 ? `💵 أُعيد نقدًا ${formatAmount(refund)} ${currencyLabel}` : "", total - refund > 0.005 ? `📒 خُصم من الحساب ${formatAmount(total - refund)} ${currencyLabel}` : ""].filter(Boolean).join("\n")
    : status === "paid"
      ? "✅ مدفوعة بالكامل"
      : status === "partial"
        ? `⚠️ مدفوعة جزئيًا - المتبقي ${formatAmount(due)} ${currencyLabel}`
        : `❌ غير مدفوعة (دين) - ${formatAmount(due)} ${currencyLabel}`;

  return (
    `${invoice.returnOfInvoiceId ? "مرتجع - " : ""}${title} - ${counterpartyName} 🧾\n` +
    `${invoice.date}\n\n` +
    `${lineTexts.join("\n")}\n\n` +
    (invoice.discount > 0
      ? `المجموع الفرعي: ${formatAmount(subtotal)} ${currencyLabel}\nالخصم: ${formatAmount(invoice.discount)} ${currencyLabel}\n`
      : "") +
    `الإجمالي: ${formatAmount(total)} ${currencyLabel}\n` +
    `${statusLine}\n\n` +
    (invoice.note ? `ملاحظة: ${invoice.note}\n\n` : "") +
    `- STAR NET`
  );
}

/**
 * "معلومات الجهاز الكاملة" - everything the customer needs to actually use/manage the device
 * they were handed: its KIT/serial/subscription identifiers, the Wi-Fi password, and every email
 * registered on it (the primary one plus up to two extra) with each one's own password when
 * known. Built entirely from the operator's own manually-entered StarlinkAccountSummary fields -
 * never Starlink's own synced account fields (starlinkAccountEmail etc.), which are a separate,
 * read-only concern unrelated to what was handed to this customer.
 */
export function buildDeviceInfoMessage(account: StarlinkAccountSummary): string {
  const lines: string[] = [`معلومات الجهاز - ${account.name} 📋`, ""];

  const identifiers: string[] = [];
  if (account.kitNumber) identifiers.push(`KIT: ${account.kitNumber}`);
  if (account.serialNumber) identifiers.push(`Serial: ${account.serialNumber}`);
  if (account.subscriptionId) identifiers.push(`رقم الاشتراك: ${account.subscriptionId}`);
  if (identifiers.length > 0) lines.push(...identifiers, "");

  if (account.wifiPassword) lines.push(`كلمة سر Wi-Fi: ${account.wifiPassword}`, "");

  const emailLines: string[] = [];
  let ownMail = false;
  if (account.expectedEmail) {
    const own = isOwnMailAddress(account.expectedEmail);
    ownMail ||= own;
    emailLines.push(`• البريد الرئيسي: ${account.expectedEmail}${!own && account.expectedEmailPassword ? ` - كلمة السر: ${account.expectedEmailPassword}` : ""}`);
  }
  (account.extraEmails ?? []).forEach((entry, index) => {
    if (!entry.address) return;
    const own = isOwnMailAddress(entry.address);
    ownMail ||= own;
    emailLines.push(`• بريد إضافي ${index + 1}: ${entry.address}${!own && entry.password ? ` - كلمة السر: ${entry.password}` : ""}`);
  });
  // 📮 his own domain: no mailbox password in a customer's message - the forwarding note instead (Dec 16 2026)
  if (emailLines.length > 0) lines.push("البريد الإلكتروني:", ...emailLines, ...(ownMail ? [OWN_MAIL_NOTE] : []), "");

  if (identifiers.length === 0 && !account.wifiPassword && emailLines.length === 0) {
    lines.push("لا توجد معلومات إضافية مسجلة لهذا الجهاز.", "");
  }

  lines.push("- STAR NET");
  return lines.join("\n");
}

/** «إرسال البيانات» (the edit dialog): everything known about the device, to share anywhere. */
export function buildFullDeviceMessage(account: StarlinkAccountSummary, client?: { name: string; phone?: string }): string {
  const line = (label: string, value: string | undefined) => (value && value.trim() ? [`${label}: ${value.trim()}`] : []);
  const emails = [
    ...(account.expectedEmail ? [`• ${account.expectedEmail}${!isOwnMailAddress(account.expectedEmail) && account.expectedEmailPassword ? ` - كلمة السر: ${account.expectedEmailPassword}` : ""}`] : []),
    ...(account.extraEmails ?? []).filter((e) => e.address).map((e) => `• ${e.address}${!isOwnMailAddress(e.address) && e.password ? ` - كلمة السر: ${e.password}` : ""}`),
  ];
  // 📮 his own domain: no mailbox password in a customer's message - the forwarding note instead (Dec 16 2026)
  const ownMail = [account.expectedEmail, ...(account.extraEmails ?? []).map((e) => e.address)].some((a) => isOwnMailAddress(a));
  return [
    `📋 بيانات الجهاز - ${account.name}`,
    "",
    ...line("👤 الزبون", client?.name),
    ...line("📞 الهاتف", client?.phone || account.phone),
    ...line("📅 التجديد", account.rechargeDate),
    ...line("🛰️ الباقة", account.planName),
    ...line("🌍 الدولة", account.serviceCountry),
    "",
    ...line("🔢 KIT", account.kitNumber),
    ...line("🔢 SN", account.serialNumber),
    ...line("🧾 رقم الاشتراك", account.subscriptionId),
    ...line("🧾 رقم الحساب", account.accountNumber),
    ...line("🪪 الاسم في Starlink", account.starlinkAccountHolderName),
    ...(emails.length > 0 ? ["", "📧 البريد:", ...emails, ...(ownMail ? [OWN_MAIL_NOTE] : [])] : []),
    ...line("📶 كود الواي فاي", account.wifiPassword),
    ...line("📝 ملاحظة", account.alertReason),
    "",
    "- STAR NET",
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}
