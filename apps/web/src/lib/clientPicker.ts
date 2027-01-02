import type { StarlinkAccountSummary } from "@starnet/shared";
import { codeOf } from "./clientNumbers";
import type { Client, CreateClientInput } from "./clientStore";
import { computeBalanceByCurrency, getAccountEntries, type LedgerByAccount, type LedgerCurrency } from "./ledgerStore";

/**
 * 👤 The customer field of a device (his Oct 30 2026 asks): edit the chosen customer, a customer with only his number
 * («بلا اسم»), a searched number added in one tap, and each customer's
 * devices and balance in the list.
 */

/** The search is a phone number (digits, spaces, «+», «-»; 6 digits or more) - «➕ أضف هذا الرقم كزبون». */
export function isPhoneQuery(query: string): boolean {
  const q = query.trim();
  return /^[+\d][\d\s-]*$/.test(q) && q.replace(/\D/g, "").length >= 6;
}

/** A new customer from the form: his name, or - none typed - his number (digits) shown as his name and marked «بلا اسم».
 * Null when there is neither. `phone` is the stored digits (country code included). */
export function newClientInput(name: string, phone: string): CreateClientInput | null {
  const trimmed = name.trim();
  if (trimmed) return { name: trimmed, phone: phone || undefined, noName: false };
  if (!phone) return null;
  return { name: phone, phone, noName: true };
}

/** By name, by «SL-KIT 57» (`n`), or by phone without «+», spaces and dashes. */
export function clientMatches(client: Client, query: string, n?: number): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (client.name.toLowerCase().includes(q)) return true;
  if (n !== undefined && `${codeOf(n)} ${client.name}`.toLowerCase().includes(q)) return true;
  const digits = q.replace(/\D/g, "");
  return digits.length >= 3 && (client.phone ?? "").replace(/\D/g, "").includes(digits);
}

export interface ClientPickerInfo {
  devices: number;
  /** Per currency, what he owes (+) or has (−) on his devices, zero balances left out. */
  owed: [LedgerCurrency, number][];
}

/** 📊 His devices and their balance, for the picker's list. */
export function clientPickerInfo(clientId: string, accounts: StarlinkAccountSummary[], ledger: LedgerByAccount): ClientPickerInfo {
  const his = accounts.filter((a) => a.clientId === clientId && !a.deletedAt);
  const sum: Partial<Record<LedgerCurrency, number>> = {};
  for (const device of his) {
    for (const [code, value] of Object.entries(computeBalanceByCurrency(getAccountEntries(ledger, device.id)))) {
      if (value === undefined) continue;
      sum[code as LedgerCurrency] = (sum[code as LedgerCurrency] ?? 0) + value;
    }
  }
  const owed = (Object.entries(sum) as [LedgerCurrency, number][]).filter(([, v]) => Math.abs(v) > 0.0001);
  return { devices: his.length, owed };
}
