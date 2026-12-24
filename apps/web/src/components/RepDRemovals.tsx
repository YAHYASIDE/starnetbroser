"use client";

import { useEffect, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { computeShipmentProfit } from "@/lib/accountingStore";
import { formatAmount } from "@/lib/formatAmount";
import { canRemoveD, confirmRemoval, editRemoval, loadDRemovals, pendingRemovals, rejectRemoval, removeD, saveDRemovals, type DRemoval } from "@/lib/dRemoval";
import { loadLedgerStore, saveLedgerStore, type LedgerEntry } from "@/lib/ledgerStore";
import { ACCOUNTS_CHANGED_EVENT } from "@/lib/repMenuRecords";

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function changed() {
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));
}

function dText(entry: LedgerEntry): string {
  const cost = entry.starlinkCost;
  return cost && cost.amount !== undefined ? `${formatAmount(cost.amount)} ${cost.currencyCode ?? ""}` : "—";
}

function profitText(entry: LedgerEntry): string {
  const profit = computeShipmentProfit(entry);
  return profit.status === "computed" && profit.profitUsd !== undefined ? `${formatAmount(profit.profitUsd)} USD` : "لم يُحسب بعد";
}

/** 🗑️ In a device's operation sheet: removes the open D at once - the review waits above the rep's profit. */
export function RepRemoveDButton({ accountId, repId, entry }: { accountId: string; repId: string; entry: LedgerEntry }) {
  if (!canRemoveD(entry)) return null;
  return (
    <button
      type="button"
      className="dialog-secondary"
      onClick={() => {
        const result = removeD(loadLedgerStore(), loadDRemovals(), entry, accountId, repId, localToday(), undefined);
        if (!result.removal) return;
        saveLedgerStore(result.store);
        saveDRemovals(result.list);
        changed();
      }}
    >
      🗑️ إزالة D (تُراجع فوق ربح المندوب)
    </button>
  );
}

/** ⏳ Above the rep's profit: the removals waiting for his review - «صحيح» keeps, «رفض» brings the D back, «تعديل» changes the note/day. */
export function RepDRemovalsCard({ repId, deviceName }: { repId: string; deviceName: (accountId: string) => string }) {
  const [list, setList] = useState<DRemoval[]>([]);
  const [editing, setEditing] = useState<DRemoval | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editNote, setEditNote] = useState("");

  useEffect(() => {
    const load = () => setList(loadDRemovals());
    load();
    window.addEventListener(ACCOUNTS_CHANGED_EVENT, load);
    return () => window.removeEventListener(ACCOUNTS_CHANGED_EVENT, load);
  }, []);

  const waiting = pendingRemovals(list, repId);
  if (waiting.length === 0) return null;
  const ledger = loadLedgerStore();

  function confirm(removal: DRemoval) {
    const next = confirmRemoval(loadDRemovals(), removal.id);
    saveDRemovals(next);
    setList(next);
    changed();
  }
  function reject(removal: DRemoval) {
    const result = rejectRemoval(loadLedgerStore(), loadDRemovals(), removal.id);
    saveLedgerStore(result.store);
    saveDRemovals(result.list);
    setList(result.list);
    changed();
  }
  function saveEdit() {
    if (!editing) return;
    const next = editRemoval(loadDRemovals(), editing.id, { date: editDate, note: editNote });
    saveDRemovals(next);
    setList(next);
    setEditing(null);
  }

  return (
    <div className="rep-dremoval-card" role="region" aria-label="مراجعة إزالة D">
      <strong>⏳ D أُزيلت وتنتظر مراجعتك ({waiting.length})</strong>
      <p className="settings-hint">أُزيلت من البطاقة. الربح يبقى معلّقًا حتى تراجعه: صحيح = يثبت، رفض = ترجع D إلى البطاقة.</p>
      {waiting.map((removal) => {
        const entry = ledger[removal.accountId]?.find((e) => e.id === removal.entryId);
        return (
          <div key={removal.id} className="rep-dremoval-item">
            <div><span>الجهاز</span> <strong dir="ltr">{deviceName(removal.accountId)}</strong></div>
            {entry ? (
              <>
                <div><span>التاريخ</span> <strong dir="ltr">{entry.date}</strong></div>
                <div><span>البيعة</span> <strong dir="ltr">{formatAmount(entry.amount)} {entry.currency}</strong></div>
                <div><span>D المحذوفة</span> <strong dir="ltr">{dText({ ...entry, starlinkCost: removal.before } as LedgerEntry)}</strong></div>
                <div><span>الربح المعلّق</span> <strong dir="ltr">{profitText(entry)}</strong></div>
              </>
            ) : (
              <div className="rep-receipt-warn">⚠️ العملية لم تعد موجودة</div>
            )}
            <div><span>اليوم</span> <strong dir="ltr">{removal.date}</strong></div>
            {removal.note && <div><span>ملاحظة</span> <strong>{removal.note}</strong></div>}
            <div className="rep-dremoval-actions">
              <button type="button" className="dialog-primary" onClick={() => confirm(removal)}>✅ صحيح</button>
              <button type="button" className="dialog-secondary" onClick={() => reject(removal)}>❌ رفض</button>
              <button
                type="button"
                className="dialog-secondary"
                onClick={() => {
                  setEditing(removal);
                  setEditDate(removal.date);
                  setEditNote(removal.note ?? "");
                }}
              >
                ✏️ تعديل
              </button>
            </div>
          </div>
        );
      })}
      {editing && (
        <PartySheet title="✏️ تعديل إزالة D" onClose={() => setEditing(null)}>
          <label className="settings-hint">
            اليوم
            <input type="date" dir="ltr" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
          </label>
          <label className="settings-hint">
            ملاحظة
            <input type="text" value={editNote} maxLength={200} onChange={(e) => setEditNote(e.target.value)} />
          </label>
          <button type="button" className="dialog-primary" onClick={saveEdit}>حفظ</button>
        </PartySheet>
      )}
    </div>
  );
}
