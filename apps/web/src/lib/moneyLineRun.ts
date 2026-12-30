/**
 * 📌 Reads the books and the waiting notifications, and shows «خط الرصيد» (lib/moneyLine.ts) through the phone. Browser only.
 */

import { ingestBankNotices, loadBankInbox } from "./bankNotices";
import { loadCardDeposits, mergeCardDeposits } from "./kastCards";
import { writeCount } from "./linkDirty";
import { cleanLineSettings, lineChoices, lineRows, MONEY_LINE_KEY, notInBooks, openMoves, type LineRow, type MoneyLineSettings } from "./moneyLine";
import { loadAccountsBook, myMoneyNumbers } from "./moneyAccounts";
import { loadMovements } from "./placeLedgerData";
import { bankWaiting, showMoneyLine, type LineState } from "./waShots";

export const LINE_EVENT = "starnet:money-line";

export function loadLineSettings(): MoneyLineSettings | null {
  try {
    return cleanLineSettings(JSON.parse(window.localStorage.getItem(MONEY_LINE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function saveLineSettings(s: MoneyLineSettings): void {
  try {
    window.localStorage.setItem(MONEY_LINE_KEY, JSON.stringify(s));
    window.dispatchEvent(new Event(LINE_EVENT));
  } catch {
    // storage full - the banner says so
  }
}

/** Every place with its number now. The phone's waiting notifications are read, never taken: «حسابي» takes them as before. */
export async function readLineChoices(since: string): Promise<LineRow[]> {
  return choicesFrom(since, await bankWaiting());
}

function choicesFrom(since: string, waiting: Awaited<ReturnType<typeof bankWaiting>>): LineRow[] {
  const book = loadAccountsBook();
  const movements = loadMovements([], book);
  const inbox = ingestBankNotices(loadBankInbox(), waiting?.notices ?? [], myMoneyNumbers(book)).inbox;
  const card = mergeCardDeposits(loadCardDeposits(), waiting?.card ?? []);
  return lineChoices({ book, movements, moves: notInBooks(openMoves(inbox.suggestions, card, book), movements, since) });
}

/** The stores a place's balance is added up from: a write to any other one (a device read, a chat) costs nothing here. */
const BOOKS = [
  "starnet_customer_ledger_v1",
  "starnet_store_invoices_v1",
  "starnet_party_adjustments_v1",
  "starnet_rep_settlements_v1",
  "starnet_rep_ledgers_v1",
  "starnet_cash_entries_v1",
  "starnet_cash_closings_v1",
  "starnet_money_accounts_v1",
  "starnet_card_topups_v1",
  "starnet_card_deposits_v1",
  "starnet_personal_income_v1",
  "starnet_personal_expenses_v1",
  "starnet_personal_debts_v1",
  "starnet_remittances_v1",
  "starnet_exchanges_v1",
  "starnet_bank_inbox_v1",
] as const;

let last = { key: "", at: 0 };
/** Without any sign of change the books are added up again this often. */
const ANYWAY_MS = 5 * 60_000;

/** One look: nothing changed → nothing is added up. `force`: he just changed the settings. */
export async function refreshMoneyLine(force = false): Promise<LineState | null> {
  const s = loadLineSettings();
  if (!s || (!s.line && !s.notice)) {
    if (!force && !last.key) return null;
    last = { key: "", at: 0 };
    return showMoneyLine(null);
  }
  const waiting = await bankWaiting();
  const key = `${writeCount(BOOKS)}|${(waiting?.notices ?? []).map((n) => n.id).join()}|${(waiting?.card ?? []).map((d) => d.id).join()}|${JSON.stringify(s)}`;
  if (!force && key === last.key && Date.now() - last.at < ANYWAY_MS) return null;
  const rows = lineRows(choicesFrom(s.since, waiting), s.picks);
  // he changed the settings while this was counting: that change has its own look - an old answer must not bring the line back
  if (JSON.stringify(loadLineSettings()) !== JSON.stringify(s)) return null;
  const state = await showMoneyLine({ line: s.line, notice: s.notice, rows });
  if (state) last = { key, at: Date.now() };
  return state;
}
