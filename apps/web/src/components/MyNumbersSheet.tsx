"use client";

import { useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { currentAuthor } from "@/lib/authorName";
import { loadAccountsBook, myMoneyNumbers } from "@/lib/moneyAccounts";
import { addMyName, addMyNumber, loadMyNames, loadMyNumbers, okName, okNumber, sameName, saveMyNames, saveMyNumbers } from "@/lib/myNumbers";
import { loadPayWays, receivingNumbersOf } from "@/lib/paymentRefs";
import { digitsOnly } from "@/lib/receiptCheck";

/** 🔢 The numbers his money comes to: a receipt to any other one is flagged. `ask`: the number of the receipt he just checked. */
export function MyNumbersSheet({ ask, onClose }: { ask?: string; onClose: () => void }) {
  const [list, setList] = useState(loadMyNumbers);
  const [names, setNames] = useState(loadMyNames);
  const [number, setNumber] = useState(ask ?? "");
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [fixed] = useState(() => [...new Set([...receivingNumbersOf(loadPayWays()), ...myMoneyNumbers(loadAccountsBook())].map(digitsOnly).filter((n) => n.length >= 8))]);

  function addName() {
    if (names.some((n) => sameName(n.id, number))) return setNote("هذا الاسم موجود");
    const next = addMyName(loadMyNames(), number, { at: new Date().toISOString(), by: currentAuthor() });
    if (!saveMyNames(next)) return setNote("تعذّر الحفظ: ذاكرة التطبيق ممتلئة");
    setNames(next);
    setNumber("");
    setLabel("");
    setNote("✓ أُضيف. يعرفه زر «كلاص» خلال دقيقة");
  }

  function removeName(id: string) {
    if (!window.confirm("حذف هذا الاسم؟ الإيصالات المرسلة إليه ستظهر بتنبيه.")) return;
    const next = loadMyNames().filter((n) => n.id !== id);
    if (saveMyNames(next)) setNames(next);
  }

  function add() {
    if (okName(number)) return addName();
    if (!okNumber(number)) return setNote("اكتب الرقم كاملًا (8 أرقام أو أكثر)، أو الاسم واسم العائلة بالحروف اللاتينية كما يكتبهما البنك");
    if (fixed.includes(digitsOnly(number)) || list.some((n) => n.id === digitsOnly(number))) return setNote("هذا الرقم موجود");
    const next = addMyNumber(loadMyNumbers(), number, { label, at: new Date().toISOString(), by: currentAuthor() });
    if (!saveMyNumbers(next)) return setNote("تعذّر الحفظ: ذاكرة التطبيق ممتلئة");
    setList(next);
    setNumber("");
    setLabel("");
    setNote("✓ أُضيف. يعرفه زر «كلاص» خلال دقيقة");
  }

  function remove(id: string) {
    if (!window.confirm("حذف هذا الرقم؟ الإيصالات المرسلة إليه ستظهر بتنبيه.")) return;
    const next = loadMyNumbers().filter((n) => n.id !== id);
    if (saveMyNumbers(next)) setList(next);
  }

  return (
    <PartySheet title="🔢 أرقامي وحساباتي" onClose={onClose}>
      <div className="shot-sheet">
        <p className="settings-hint">المال يصل إلى هذه الأرقام والأسماء فقط. أي إيصال إلى غيرها يظهر بتنبيه. الاسم يلزم لإيصالات مصرفي التي لا تكتب رقمًا.</p>
        {ask && <p className="settings-hint">⚠️ أضفه فقط إن كان رقمك أو حسابك أو اسمك أنت.</p>}
        <input className="assistant-input" type="text" dir="ltr" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="رقم الهاتف أو الحساب، أو اسمك في البنك" aria-label="رقم الهاتف أو الحساب، أو اسمك في البنك" />
        <input className="assistant-input" type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="اسمه (اختياري): حسابي في البنك" aria-label="اسم الرقم" />
        <button type="button" className="dialog-primary" onClick={add}>
          ✅ هذا لي، أضفه
        </button>
        {note && (
          <p className="settings-hint" role="status">
            {note}
          </p>
        )}
        <ul className="my-numbers">
          {names.map((n) => (
            <li key={n.id}>
              <span>
                <bdi dir="ltr">{n.id}</bdi>
                <small>اسمي في البنك</small>
              </span>
              <button type="button" className="klas-chip" onClick={() => removeName(n.id)} aria-label={`حذف ${n.id}`}>
                🗑️ حذف
              </button>
            </li>
          ))}
          {list.map((n) => (
            <li key={n.id}>
              <span>
                <bdi dir="ltr">{n.id}</bdi>
                {n.label && <small>{n.label}</small>}
              </span>
              <button type="button" className="klas-chip" onClick={() => remove(n.id)} aria-label={`حذف ${n.id}`}>
                🗑️ حذف
              </button>
            </li>
          ))}
          {fixed.map((n) => (
            <li key={n}>
              <span>
                <bdi dir="ltr">{n}</bdi>
                <small>من «حسابي» وطرق الدفع</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </PartySheet>
  );
}
