/**
 * 💰 The stores that hold money records (his Dec 12 2026 «يجب أن تُحفظ كل عملية مالية فورًا ولا تضيع»): the customer ledger
 * (operations, D, payments, rep operations inside it), cash, balances, debts, payment allocations, rep settlements, store
 * invoices, card movements. Their saves do not wait for the 300 ms gather: a freeze or a kill in that gap lost them.
 */
export const FINANCIAL_KEYS: ReadonlySet<string> = new Set([
  "starnet_customer_ledger_v1",
  "starnet_cash_entries_v1",
  "starnet_cash_closings_v1",
  "starnet_party_adjustments_v1",
  "starnet_payment_allocations_v1",
  "starnet_previous_debts_v1",
  "starnet_personal_debts_v1",
  "starnet_rep_settlements_v1",
  "starnet_rep_ledgers_v1",
  "starnet_rep_past_ledger_v1",
  "starnet_representatives_v1",
  "starnet_store_invoices_v1",
  "starnet_store_transactions_v1",
  "starnet_store_transfers_v1",
  "starnet_store_warehouses_v1",
  "starnet_card_topups_v1",
  "starnet_card_deposits_v1",
  "starnet_exchanges_v1",
  "starnet_remittances_v1",
  "starnet_personal_income_v1",
  "starnet_personal_expenses_v1",
]);

export function isFinancialKey(key: string): boolean {
  return FINANCIAL_KEYS.has(key);
}
