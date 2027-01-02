/**
 * 🧾 Between «كلاص» on the phone and the team (lib/receiptChecks.ts): what was checked over the other apps is kept here, and the numbers known go back
 * to the phone, so it answers with the app closed. Browser only.
 */

import { currentAuthor } from "./authorName";
import { ingestBankNotices, loadBankInbox } from "./bankNotices";
import { savedToDisk } from "./bigStorage";
import { cfOn, loadCfState } from "./cfSync";
import { browserLinkStorage, loadLinkConfig, loadLinkState } from "./deviceLink";
import { writeCount } from "./linkDirty";
import { loadMyNames, MY_NAMES_KEY, MY_NUMBERS_KEY } from "./myNumbers";
import { digitsOnly } from "./receiptCheck";
import { addChecks, cleanChecks, knownRefs, loadReceiptChecks, RECEIPT_CHECKS_KEY, saveReceiptChecks } from "./receiptChecks";
import { receiptMoneyNow } from "./receiptMoneyRun";
import { picsRound } from "./receiptPics";
import { isRepWorkspace } from "./repMode";
import { loadRepRequests } from "./repRequests";
import { askKlas } from "./screenIndexRun";
import { loadAccounts } from "./telegramCommands";
import { loadWaReceipts, moneyIn } from "./waReceipts";
import { myReceivingNumbers, shotsPhoneId, usedElsewhereNow } from "./waReceiptsDeps";
import { bankWaiting } from "./waShots";

const STORES = [
  RECEIPT_CHECKS_KEY,
  "starnet_customer_ledger_v1",
  "starnet_wa_receipts_v1",
  "starnet_receipt_refs_v1",
  "starnet_rep_requests_v1",
  "starnet_payment_refs_v1",
  "starnet_bank_inbox_v1",
  "starnet_money_accounts_v1",
  "starnet_portal_pay_v1",
  "starnet_personal_income_v1",
  "starnet_personal_expenses_v1",
  "starnet_party_adjustments_v1",
  "starnet_rep_settlements_v1",
  MY_NUMBERS_KEY,
  MY_NAMES_KEY,
] as const;

/** When this phone last heard from the team (ms); 0 = it is in no team. */
function heardAt(): number {
  const s = browserLinkStorage();
  const at = cfOn(s) ? loadCfState(s).lastAt : loadLinkConfig(s)?.enabled ? loadLinkState(s).lastAt : undefined;
  return (at && Date.parse(at)) || 0;
}

let sent = "";

/** One look. `before`: read what the other page wrote first. Returns how many new checks were kept. */
export async function receiptChecksRound(before: () => Promise<void>): Promise<number> {
  if (isRepWorkspace()) return 0;
  const phone = await askKlas(JSON.stringify({ synced: heardAt() }));
  // an older build answers without `have`
  if (!phone || typeof phone.have !== "boolean") return 0;
  await picsRound();
  let kept = 0;
  const fresh = cleanChecks(phone.checks, currentAuthor(), shotsPhoneId());
  if (fresh.length > 0) {
    await before();
    const list = loadReceiptChecks();
    const next = addChecks(list, fresh);
    kept = next.length - list.length;
    // the phone forgets them only once they are on the disk; until then they come again, and find themselves here
    if ((kept === 0 || saveReceiptChecks(next)) && (await savedToDisk())) await askKlas(JSON.stringify({ done: fresh.map((c) => c.id) }));
  }
  if (!phone.on) return kept;
  const waiting = (await bankWaiting())?.notices ?? [];
  const key = `${writeCount(STORES)}|${waiting.map((n) => n.id).join()}`;
  if (phone.have && key === sent) return kept;
  const mine = myReceivingNumbers();
  const inbox = ingestBankNotices(loadBankInbox(), waiting, mine).inbox;
  const names = new Map((await loadAccounts()).map((a) => [a.id, a.name]));
  const { reps, refs, repName } = usedElsewhereNow();
  const list = knownRefs({
    checks: loadReceiptChecks(),
    money: receiptMoneyNow((id) => names.get(id) ?? ""),
    whatsapp: loadWaReceipts(),
    reps,
    repName,
    refs,
    requests: new Map(loadRepRequests().map((r) => [r.id, r.status])),
    bank: moneyIn(inbox.suggestions.flatMap((s) => s.notices), mine),
    phone: shotsPhoneId(),
    now: Date.now(),
  });
  const ok = await askKlas(JSON.stringify({ known: { mine: mine.map(digitsOnly).filter((n) => n.length >= 8), names: loadMyNames().map((n) => n.id), list } }));
  if (ok?.saved) sent = key;
  return kept;
}
