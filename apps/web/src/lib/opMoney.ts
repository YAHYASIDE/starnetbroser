/**
 * 🟠 «الفرنك يظهر فرنكًا» (his Dec 18 2026 decision, references/business.md): an operation recorded in فرانك
 * (a سيفا payment by أورانج موني / نيتا, kept as سيفا ÷5) shows «15,000F» wherever it is listed - not
 * «3,000 سيفا» - and, when it carries its own locked rate («1,000 سيفا = X أوقية», `sifaMruPer1000`), its
 * أوقية equivalent at THAT rate: «15,000F ≈ 10,800 أوقية».
 * DISPLAY ONLY: amounts and balances are untouched (سيفا = 5F, never mixed with أوقية).
 */

import { formatAmount } from "./formatAmount";
import { LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "./ledgerStore";
import { francPerSifa, isFrancOp } from "./opMoneyCore";
import { sifaToMru } from "./sifaMru";

export interface OpMoneyInput {
  currency: string;
  amount: number;
  paymentMethod?: string;
  sifaMruPer1000?: number;
}

export interface OpMoney {
  /** «15,000F» / «3,000 سيفا» / «450 أوقية». */
  text: string;
  /** «≈ 10,800 أوقية» - only for a فرانك operation that carries its own locked rate. */
  mru?: string;
  /** True when it is shown in فرانك. */
  franc: boolean;
}

export function opMoney(op: OpMoneyInput): OpMoney {
  if (isFrancOp(op)) {
    const franc = op.amount * francPerSifa();
    const rate = op.sifaMruPer1000;
    return {
      text: `${formatAmount(franc)}F`,
      ...(typeof rate === "number" && rate > 0 ? { mru: `≈ ${formatAmount(Math.round(sifaToMru(op.amount, rate)))} أوقية` } : {}),
      franc: true,
    };
  }
  return { text: `${formatAmount(op.amount)} ${LEDGER_CURRENCY_LABELS[op.currency as LedgerCurrency] ?? op.currency}`, franc: false };
}

/** One line: «15,000F ≈ 10,800 أوقية» / «3,000 سيفا». */
export function opMoneyLine(op: OpMoneyInput): string {
  const m = opMoney(op);
  return m.mru ? `${m.text} ${m.mru}` : m.text;
}

/** «(= 40,000F)» beside a سيفا balance of a customer who deals in فرانك (display only), else "". */
export function francBeside(sifaAmount: number): string {
  return `(= ${formatAmount(sifaAmount * francPerSifa())}F)`;
}

/** Does any of these operations come in فرانك? (a customer who deals in فرانك). */
export function dealsInFranc(ops: OpMoneyInput[]): boolean {
  return ops.some(isFrancOp);
}
