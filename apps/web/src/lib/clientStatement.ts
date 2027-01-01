/**
 * 🧾 One customer's account as it is on the phone now - the same totals, rows and picture as «تصدير ← 🖼️ صورة الكشف» on their card, for the places that
 * have no card open (the offer after an operation, the phone's list of customers). Browser only.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { buildClientCombinedStatement, computeClientCardTotals } from "./clientAccount";
import { clientDevicesWithHistory, loadClientMoves } from "./clientMoves";
import { getClient, loadClientStore } from "./clientStore";
import { getCurrency, loadCurrencyStore } from "./currencyStore";
import { deletedNow } from "./deletedOpsStore";
import { buildDeviceStatementData } from "./deviceStatementImage";
import { loadInvoices } from "./invoiceStore";
import { loadLedgerStore } from "./ledgerStore";
import { loadPartyAdjustments } from "./partyBalanceStore";
import { autoCurrencyOf } from "./partyCurrency";
import { loadPartyCurrencyContext } from "./partyCurrencyData";
import { partyNetIn } from "./partyNet";
import { targetForAccount, targetForClient } from "./repMessageTarget";
import { buildStatementData, type StatementData } from "./statementDocument";
import { pictureSends, type PictureSend, type StatementOf } from "./statementOffer";

export interface ReadyStatement {
  name: string;
  data: StatementData;
  sends: PictureSend[];
}

const remainingOf = (totals: ReturnType<typeof computeClientCardTotals>) => Object.fromEntries(Object.entries(totals).map(([c, t]) => [c, t.remaining]));

/** What each customer owes per currency, asked one by one; the stores are read once. */
export function remainingNow(accounts: StarlinkAccountSummary[]): (clientId: string) => Record<string, number> {
  const invoices = loadInvoices();
  const adjustments = loadPartyAdjustments();
  const ledger = loadLedgerStore();
  const moves = loadClientMoves();
  return (id) => remainingOf(computeClientCardTotals(invoices, adjustments, id, clientDevicesWithHistory(accounts, id, moves), ledger, moves));
}

export function statementNow(of: StatementOf, accounts: StarlinkAccountSummary[]): ReadyStatement | null {
  const device = "deviceId" in of ? accounts.find((a) => a.id === of.deviceId && !a.deletedAt) : undefined;
  if ("deviceId" in of && !device) return null;
  const clientId = "clientId" in of ? of.clientId : device?.clientId;
  const client = clientId ? getClient(loadClientStore(), clientId) : undefined;
  const ledger = loadLedgerStore();
  if (!client) {
    // a device with no customer: its own operations
    if (!device) return null;
    return { name: device.name, data: buildDeviceStatementData(device.name, device.phone, ledger[device.id] ?? []), sends: pictureSends(targetForAccount(device), device.phone) };
  }
  const invoices = loadInvoices();
  const adjustments = loadPartyAdjustments();
  const moves = loadClientMoves();
  const history = clientDevicesWithHistory(accounts, client.id, moves);
  const mine = accounts.filter((a) => a.clientId === client.id && !a.deletedAt);
  const totals = computeClientCardTotals(invoices, adjustments, client.id, history, ledger, moves);
  const rows = buildClientCombinedStatement(invoices, adjustments, client.id, history, ledger, moves, deletedNow());
  const currencies = loadCurrencyStore();
  const base = client.defaultCurrency ?? autoCurrencyOf("client", client.id, loadPartyCurrencyContext(accounts)) ?? "MRU";
  const net = partyNetIn(remainingOf(totals), base, (code) => getCurrency(currencies, code)?.rateFromUsd);
  return {
    name: client.name,
    data: buildStatementData(client, true, totals, rows, mine.map((d) => d.name.trim()).filter(Boolean), net),
    sends: pictureSends(targetForClient(client, mine), client.phone),
  };
}
