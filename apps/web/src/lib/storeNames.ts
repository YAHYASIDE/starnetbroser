/** Store keys → what he calls them (what vanished at once, the conflicts list). */
const STORE_NAMES: Record<string, string> = {
  starnet_demo_accounts_v1: "الأجهزة",
  starnet_clients_v1: "الزبائن",
  starnet_customer_ledger_v1: "عمليات الأجهزة",
  starnet_store_invoices_v1: "الفواتير",
  starnet_store_items_v1: "أصناف المتجر",
  starnet_cash_entries_v1: "الكاش",
  starnet_rep_settlements_v1: "تسويات المندوبين",
  starnet_representatives_v1: "المندوبون",
};

export const storeName = (key: string): string => STORE_NAMES[key] ?? key.replace(/^starnet_/, "").replace(/_v\d+$/, "");
