/** 💸 What was recorded with each receipt, from the books on this phone (lib/receiptMoney.ts). Browser only. */

import { loadBankInbox } from "./bankNotices";
import { getClient, loadClientStore } from "./clientStore";
import { loadExchanges } from "./exchanges";
import { loadLedgerStore } from "./ledgerStore";
import { loadAccountsBook } from "./moneyAccounts";
import { loadIncome } from "./myMoney";
import { loadPartyAdjustments } from "./partyBalanceStore";
import { loadPersonalExpenses } from "./personalExpenses";
import { moneyWithReceipts, type ReceiptUsed } from "./receiptMoney";
import { loadRepresentativeStore, loadRepSettlements } from "./repStore";

export function receiptMoneyNow(deviceName: (accountId: string) => string): Map<string, ReceiptUsed> {
  const clients = loadClientStore();
  const reps = loadRepresentativeStore();
  return moneyWithReceipts(
    { ledger: loadLedgerStore(), incomes: loadIncome(), expenses: loadPersonalExpenses(), adjustments: loadPartyAdjustments(), transfers: loadAccountsBook().transfers ?? [], exchanges: loadExchanges(), settlements: loadRepSettlements(), bank: loadBankInbox().suggestions },
    { device: deviceName, client: (id) => getClient(clients, id)?.name ?? "", rep: (id) => reps[id]?.name ?? "" },
  );
}
