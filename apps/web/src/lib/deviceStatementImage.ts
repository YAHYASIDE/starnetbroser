/**
 * 🖼️ The device's statement as a picture («كشف غير مرسلة» row and any device): the same ledger entries as
 * buildAccountStatementMessage (the WhatsApp text), so the picture and the text always show the same balance.
 * Pure - returns the StatementData that statementDocument.ts draws.
 */
import { computeBalanceByCurrency, LEDGER_CURRENCY_LABELS, PAYMENT_METHOD_LABELS, sortEntriesNewestFirst, type LedgerCurrency, type LedgerEntry } from "./ledgerStore";
import { formatAmount } from "./formatAmount";
import { dealsInFranc, francBeside, opMoney } from "./opMoney";
import { NOT_RECORDED, type StatementData, type StatementRowView, type StatementTotalsView } from "./statementDocument";

const EPSILON = 0.0001;

export function buildDeviceStatementData(deviceName: string, phone: string | undefined, entries: LedgerEntry[]): StatementData {
  // Oldest first, so each row can show the balance right after it (serial 1 = the oldest, like the party statement).
  const ascending = [...sortEntriesNewestFirst(entries)].reverse();
  const running: Partial<Record<LedgerCurrency, number>> = {};
  const dealsFranc = dealsInFranc(entries);
  const rowsAscending: StatementRowView[] = ascending.map((entry, index) => {
    const delta = entry.kind === "debit" ? entry.amount : -entry.amount;
    const balance = (running[entry.currency] ?? 0) + delta;
    running[entry.currency] = balance;
    const currency = LEDGER_CURRENCY_LABELS[entry.currency];
    // 🟠 a فرانك payment shows «15,000F» (+ its أوقية at its own locked rate), the balance its فرانك beside it
    const shown = opMoney(entry);
    const isDebit = entry.kind === "debit";
    const method = !isDebit && entry.paymentMethod ? ` · ${PAYMENT_METHOD_LABELS[entry.paymentMethod]}` : "";
    return {
      seq: index + 1,
      date: entry.date,
      label: isDebit ? "🛰️ شحن" : `💵 دفعة${method}`,
      icon: isDebit ? "shipping" : "pay",
      tone: isDebit ? "debt" : "paid",
      addedBy: NOT_RECORDED,
      note: [shown.franc ? shown.mru : undefined, entry.note.trim()].filter(Boolean).join(" · ") || undefined,
      amount: `${isDebit ? "+" : "-"}${shown.franc ? shown.text : `${formatAmount(entry.amount)} ${currency}`}`,
      balance: `${formatAmount(balance)} ${currency}${dealsFranc && entry.currency === "SIFA" ? ` ${francBeside(balance)}` : ""}`,
      due: balance > EPSILON,
    };
  });

  const balances = computeBalanceByCurrency(entries);
  const totals: StatementTotalsView[] = (Object.keys(balances) as LedgerCurrency[]).map((code) => {
    const mine = entries.filter((e) => e.currency === code);
    const debit = mine.filter((e) => e.kind === "debit").reduce((sum, e) => sum + e.amount, 0);
    const credit = mine.filter((e) => e.kind === "credit").reduce((sum, e) => sum + e.amount, 0);
    return { currency: LEDGER_CURRENCY_LABELS[code], total: debit, paid: credit, returned: 0, adjusted: 0, remaining: balances[code] ?? 0 };
  });

  return {
    isClient: true,
    partyName: deviceName,
    partyPhone: phone?.trim() || undefined,
    totals,
    rows: rowsAscending.reverse(),
  };
}
