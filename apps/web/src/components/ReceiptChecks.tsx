"use client";

import { useRouter } from "next/navigation";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { useEffect, useMemo, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { PaymentPickerSheet } from "@/components/HomeFab";
import { loadClientStore } from "@/lib/clientStore";
import { normalizeSearchText } from "@/lib/homeInsights";
import { homePaymentHref, type PaymentPrefill } from "@/lib/homeActions";
import { loadUsedRefs, normalizeRef, usedRefText } from "@/lib/paymentRefs";
import { loadLedgerStore, PAYMENT_METHODS } from "@/lib/ledgerStore";
import { refText } from "@/lib/masrviPage";
import { CFA_PER_SIFA, receiptDateLabel } from "@/lib/receiptCheck";
import { firstChecks, loadReceiptChecks, saveReceiptChecks, type CheckLevel, type ReceiptCheck, type ReceiptPay } from "@/lib/receiptChecks";
import { receiptOuguiya } from "@/lib/receiptMoney";
import { receiptMoneyNow } from "@/lib/receiptMoneyRun";
import { devicesOfPick } from "@/lib/screenIndex";
import { removePic } from "@/lib/receiptPics";
import { loadAccounts } from "@/lib/telegramCommands";
import { amountText, dayTime, SHOT_BANK_LABELS } from "@/lib/waReceipts";
import { shotsPhoneId } from "@/lib/waReceiptsDeps";

export const LEVEL: Record<CheckLevel, { icon: string; label: string; look: string }> = {
  ok: { icon: "✅", label: "سليم", look: "good" },
  warn: { icon: "🟠", label: "انتبه", look: "doubt" },
  fake: { icon: "🔴", label: "غالبًا مزوّر", look: "fake" },
  plain: { icon: "ℹ️", label: "بلا حكم", look: "unsure" },
};

const PAGE = 40;

export function useDevices(): StarlinkAccountSummary[] | null {
  const [accounts, setAccounts] = useState<StarlinkAccountSummary[] | null>(null);
  useEffect(() => void loadAccounts().then(setAccounts), []);
  return accounts;
}

/** The payment form opens with this: a فرانك receipt is a سيفا payment (÷5) by أورانج / نيتا; a bank's MRU is ten of the app's أوقية. */
function prefillOf(p: ReceiptPay & { amount: number }): PaymentPrefill {
  const method = PAYMENT_METHODS.find((m) => m === p.bank);
  if (p.unit === "CFA") return { amount: p.amount / CFA_PER_SIFA, currency: "SIFA", ref: p.ref, ...(method === "orange" || method === "nita" ? { method } : {}) };
  return { amount: p.unit === "MRU" ? receiptOuguiya(p.amount) : p.amount, currency: "MRU", ref: p.ref, ...(method ? { method } : {}) };
}

/** 💵 «سجّل دفعة زبون» of a checked receipt: the customer, then his payment form with the amount and the receipt's number. A receipt already used says so first. */
export function ReceiptPaySheet({ pay, onClose }: { pay: ReceiptPay; onClose: () => void }) {
  const router = useRouter();
  const accounts = useDevices();
  const [clients] = useState(loadClientStore);
  const [ledger] = useState(loadLedgerStore);
  const [anyway, setAnyway] = useState(false);
  const [orders] = useState(loadUsedRefs);
  const order = orders.find((u) => normalizeRef(u.key.split("|")[1] ?? "") === normalizeRef(pay.ref));
  const paid = useMemo(() => receiptMoneyNow((id) => accounts?.find((a) => a.id === id)?.name ?? "").get(normalizeRef(pay.ref)), [accounts, pay.ref]);
  if (!accounts) return <PartySheet title="💵 دفعة من إيصال" onClose={onClose}><p className="party-empty">أفتح قائمة الزبائن…</p></PartySheet>;
  if ((paid || order) && !anyway) {
    return (
      <PartySheet title="💵 دفعة من إيصال" onClose={onClose}>
        <div className="shot-sheet">
          <div className="shot-verdict is-fake">
            <strong>⛔ هذا الإيصال مستعمل من قبل</strong>
            <span>{paid ? paid.text : usedRefText(order!)}</span>
          </div>
          <button type="button" className="dialog-primary" onClick={onClose}>
            إغلاق
          </button>
          <button type="button" className="dialog-secondary" onClick={() => setAnyway(true)}>
            أعرف، سجّله مع ذلك
          </button>
        </div>
      </PartySheet>
    );
  }
  return (
    <PaymentPickerSheet
      accounts={accounts}
      clientStore={clients}
      ledgerStore={ledger}
      first={devicesOfPick(pay.who, accounts)}
      onPick={(a) => router.push(homePaymentHref(a.id, prefillOf({ ...pay, amount: pay.amount ?? 0 })))}
      onClose={onClose}
    />
  );
}

/** The check and its picture; null = he said no. */
export function removeReceiptCheck(c: ReceiptCheck): ReceiptCheck[] | null {
  if (!window.confirm("حذف هذا الفحص وصورته من هواتفكم؟ إن جاء الإيصال مرة أخرى سيظهر كأنه لم يُفحص. (نسخة الصورة في Google Drive تبقى)")) return null;
  const ref = normalizeRef(c.ref);
  const next = loadReceiptChecks().filter((x) => normalizeRef(x.ref) !== ref);
  saveReceiptChecks(next);
  void removePic(c.ref);
  return next;
}

/** 🧾 Every receipt «كلاص» checked, on any phone of the team. */
export function ReceiptChecksSheet({ onClose, onPay }: { onClose: () => void; onPay: (p: ReceiptPay) => void }) {
  const [list, setList] = useState<ReceiptCheck[]>(loadReceiptChecks);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const accounts = useDevices();
  const me = shotsPhoneId();
  const paid = useMemo(() => receiptMoneyNow((id) => accounts?.find((a) => a.id === id)?.name ?? ""), [accounts]);
  const rows = useMemo(() => {
    const q = normalizeSearchText(query);
    return firstChecks(list).filter((c) => !q || normalizeSearchText([c.ref, c.amount, c.by, SHOT_BANK_LABELS[c.bank]].filter(Boolean).join(" ")).includes(q));
  }, [list, query]);

  function remove(c: ReceiptCheck) {
    const next = removeReceiptCheck(c);
    if (next) setList(next);
  }

  return (
    <PartySheet title="🧾 فحوص «كلاص»" onClose={onClose}>
      <div className="shot-sheet">
        <p className="settings-hint">اضغط زر «كلاص» العائم مطولًا فوق أي إيصال: يفحصه ويحفظه هنا، ويراه كل الفريق.</p>
        {list.length > 0 && <input className="assistant-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔎 رقم العملية، المبلغ، من فحصه" aria-label="بحث في الفحوص" />}
        {rows.length === 0 ? (
          <p className="party-empty">{query ? "لا شيء بهذا البحث" : "لا فحوص بعد"}</p>
        ) : (
          <ul className="shots-list">
            {rows.slice(0, shown).map((c) => {
              const l = LEVEL[c.level] ?? LEVEL.plain;
              const used = paid.get(normalizeRef(c.ref));
              return (
                <li key={c.id}>
                  <button type="button" className={`shot-row is-${l.look}`} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                    <span className="shot-top">
                      <strong>
                        <bdi>{amountText(c.amount, c.unit)}</bdi>
                      </strong>
                      <span className="shot-status">
                        {l.icon} {l.label}
                      </span>
                    </span>
                    <span className="shot-sub">
                      {[SHOT_BANK_LABELS[c.bank], c.phone === me ? "أنت" : c.by].filter(Boolean).join(" · ")} · <bdi dir="ltr">{dayTime(c.at)}</bdi>
                    </span>
                    {used && <span className="shot-why">💵 {used.text}</span>}
                  </button>
                  {open === c.id && (
                    <div className="receipt-check-open">
                      {c.why.map((w) => (
                        <p key={w}>{w}</p>
                      ))}
                      <p>
                        رقم العملية: <bdi>{refText(c.ref)}</bdi>
                      </p>
                      {c.on && (
                        <p>
                          تاريخه <bdi dir="ltr">{receiptDateLabel(c.on.slice(0, 16))}</bdi>
                        </p>
                      )}
                      {c.again.map((a) => (
                        <p key={a.id}>
                          🔁 فحصه أيضًا {a.phone === me ? "أنت" : (a.by ?? "عضو آخر")} · <bdi dir="ltr">{dayTime(a.at)}</bdi>
                        </p>
                      ))}
                      {!used && c.level !== "fake" && (
                        <button type="button" className="dialog-primary" onClick={() => onPay({ ref: c.ref, bank: c.bank, amount: c.amount, unit: c.unit })}>
                          💵 سجّل دفعة زبون
                        </button>
                      )}
                      <button type="button" className="dialog-secondary" onClick={() => remove(c)}>
                        🗑️ حذف الفحص
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > shown && (
          <button type="button" className="dialog-secondary" onClick={() => setShown((n) => n + PAGE)}>
            أظهر المزيد ({rows.length - shown})
          </button>
        )}
      </div>
    </PartySheet>
  );
}
