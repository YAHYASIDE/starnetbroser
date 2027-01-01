/**
 * 👁 Hands the phone the list «كلاص» searches (lib/screenIndex.ts), and «دفعة زبون» of the bank icons - only while one of them is on, only when a device, a customer, a rep or
 * an operation changed, and never on a rep's phone.
 */

import { LocalBrowser } from "@starnet/local-browser-plugin";
import { remainingNow } from "./clientStatement";
import { CLIENT_NUMBERS_KEY, loadClientNumbers } from "./clientNumbers";
import { loadClientStore } from "./clientStore";
import { loadLedgerStore } from "./ledgerStore";
import { writeCount } from "./linkDirty";
import { isRunningInAndroidApp } from "./localBrowser";
import { isRepWorkspace } from "./repMode";
import { loadRepresentativeStore } from "./repStore";
import { buildScreenIndex, indexClients } from "./screenIndex";
import { loadAccounts } from "./telegramCommands";

const STORES = ["starnet_demo_accounts_v1", "starnet_clients_v1", CLIENT_NUMBERS_KEY, "starnet_representatives_v1", "starnet_customer_ledger_v1", "starnet_party_adjustments_v1", "starnet_store_invoices_v1"] as const;

type Bridge = { klasScreen?: (arg: string) => string };

export interface KlasAnswer {
  on: boolean;
  saved?: boolean;
  /** 🧾 The receipts' side (lib/receiptChecksRun.ts): is their list on the phone, and what was checked and not kept yet. */
  have?: boolean;
  checks?: unknown;
  /** 🗂️ The receipts' pictures (lib/receiptPics.ts). */
  pics?: unknown;
}

/** "" = is the list wanted? Else the list, kept beside it. Null = not on a phone, or an older build. */
export async function askKlas(arg: string): Promise<KlasAnswer | null> {
  try {
    const bridge = (window as unknown as { StarnetLinkBg?: Bridge }).StarnetLinkBg;
    if (typeof bridge?.klasScreen === "function") return JSON.parse(bridge.klasScreen(arg)) as KlasAnswer;
    if (!isRunningInAndroidApp()) return null;
    return await LocalBrowser.klasScreen({ arg });
  } catch {
    return null;
  }
}

let sent = -1;
let sentAt = 0;
/** Written again after this long even if nothing was seen to change: a change nobody counted is not missing for days. */
const AGAIN_MS = 60 * 60_000;

/** One look; true = a new list went to the phone. `force`: he just turned the button on. */
export async function refreshScreenIndex(force = false): Promise<boolean> {
  const count = writeCount(STORES);
  if (!force && count === sent && Date.now() - sentAt < AGAIN_MS) return false;
  if (isRepWorkspace() || !(await askKlas(""))?.on) return false;
  const accounts = await loadAccounts();
  // not loaded (signed out, no network): the list it has stays
  if (accounts.length === 0) return false;
  const clients = loadClientStore();
  const reps = loadRepresentativeStore();
  const numbers = loadClientNumbers();
  const list = [...buildScreenIndex(accounts, clients, reps, loadLedgerStore(), numbers), ...indexClients(accounts, clients, reps, remainingNow(accounts), numbers)];
  const ok = await askKlas(JSON.stringify(list));
  // the phone could not keep it (full): tried again on the next turn
  if (!ok || ok.saved === false) return false;
  sent = count;
  sentAt = Date.now();
  return true;
}
