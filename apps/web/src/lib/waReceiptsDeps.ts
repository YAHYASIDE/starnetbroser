/**
 * 📥 The real parts of a «لقطات التحويل» round (lib/waReceiptsRun.ts): the phone, the stores and Claude put together. Used by the runner and by
 * the page. Browser only.
 */

import { notifyPhone } from "./appEvents";
import { loadBankInbox, type RawBankNotice } from "./bankNotices";
import { hasClaudeKey } from "./claudeKey";

/** ⚡ The Claude SDK loads only when Claude is really asked - this runs on every page (his Dec 30 2026 «التطبيق بطيء جدًا»). */
async function askClaudeJson<T>(input: Parameters<typeof import("./claudeClient").askClaudeJson>[0]) {
  return (await import("./claudeClient")).askClaudeJson<T>(input);
}
import { loadMyNumbers } from "./myNumbers";
import { receivingNumbersOf, loadPayWays, loadUsedRefs } from "./paymentRefs";
import { loadAccountsBook, myMoneyNumbers } from "./moneyAccounts";
import { loadReceiptRegistry } from "./receiptCheck";
import { loadRepresentativeStore } from "./repStore";
import { teamSelf } from "./teamSelf";
import { loadWaReceipts, saveWaReceipts, SHOT_BANK_LABELS, type UsedElsewhere, type WaReceipt } from "./waReceipts";
import { loadShotsSettings, saveShotsSettings, type RoundDeps } from "./waReceiptsRun";
import { LOOK_KEYS, LOOK_SCHEMA, LOOK_SYSTEM, lookQuestion, type LookAnswer } from "./waShotLook";
import { allSamples, examplesFor, keepSample } from "./waShotSamples";
import { bankWaiting, listShots, readShotText, shotPicture } from "./waShots";

export const TRANSFERS_ROUTE = "/transfers";

/** This phone's id on its receipts (a phone in no team: a fixed word). */
export const shotsPhoneId = (): string => teamSelf()?.id ?? "phone";

export function myReceivingNumbers(): string[] {
  return [...new Set([...receivingNumbersOf(loadPayWays()), ...myMoneyNumbers(loadAccountsBook()), ...loadMyNumbers().map((n) => n.id)])];
}

export function usedElsewhereNow(): UsedElsewhere {
  const reps = loadRepresentativeStore();
  return { reps: loadReceiptRegistry(), refs: loadUsedRefs(), repName: (id) => reps[id]?.name ?? "" };
}

/** Every bank notification known here: those still waiting on the phone, and those «حسابي» already took. */
async function bankNow(): Promise<{ mine: RawBankNotice[]; all: RawBankNotice[]; readerAt: number }> {
  const taken = loadBankInbox().suggestions.flatMap((s) => s.notices).map((n) => ({ id: n.id, app: n.app, title: n.title, text: n.text, at: n.at }));
  const live = await bankWaiting();
  const mine = live?.notices ?? [];
  const reader = live?.reader;
  return { mine, all: [...taken, ...mine], readerAt: !reader?.enabled ? 0 : reader.connected ? Date.now() : reader.lastSeenAt };
}

/** Claude's look at one picture, beside true and forged ones of the same bank. The picture leaves the phone for this only. */
export async function askLook(r: WaReceipt, reasons: string[]): Promise<{ ok: true; value: LookAnswer } | { ok: false; message: string }> {
  const picture = r.shot === undefined ? null : await shotPicture(r.shot, 1200);
  if (!picture) return { ok: false, message: "الصورة لم تعد على هذا الهاتف" };
  const examples = examplesFor(await allSamples(), r.bank, r.id);
  const bank = SHOT_BANK_LABELS[r.bank] ?? "";
  return askClaudeJson<LookAnswer>({
    system: LOOK_SYSTEM,
    user: lookQuestion(r, reasons),
    images: [
      ...examples.map((e, i) => ({ name: `Example ${i + 1}: a ${e.kind === "good" ? "TRUE" : "FORGED"} one (${bank})`, jpegBase64: e.data })),
      { name: "THE PICTURE TO CHECK", jpegBase64: picture },
    ],
    schema: LOOK_SCHEMA,
    keys: LOOK_KEYS,
    effort: "medium",
  });
}

export function realRound(): RoundDeps {
  return {
    settings: loadShotsSettings,
    saveSettings: saveShotsSettings,
    load: loadWaReceipts,
    save: (list) => saveWaReceipts(list),
    list: listShots,
    read: readShotText,
    bank: bankNow,
    other: usedElsewhereNow,
    myNumbers: myReceivingNumbers,
    phoneId: shotsPhoneId,
    ...(hasClaudeKey()
      ? {
          look: async (r: WaReceipt, reasons: string[]) => {
            const a = await askLook(r, reasons);
            return a.ok ? a.value : null;
          },
        }
      : {}),
    learn: async (r) => {
      const data = r.shot === undefined || r.phone !== shotsPhoneId() ? null : await shotPicture(r.shot, 1200);
      if (data) await keepSample(r.id, { bank: r.bank, kind: "good", at: r.at, data });
    },
    tell: (text) => notifyPhone(text, TRANSFERS_ROUTE),
    now: () => new Date(),
  };
}
