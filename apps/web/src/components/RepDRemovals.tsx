"use client";

import { useEffect, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { computeShipmentProfit } from "@/lib/accountingStore";
import { formatAmount } from "@/lib/formatAmount";
import { acceptRemoval, canRemoveD, editRemoval, loadDRemovals, pendingRemovals, rejectRemoval, requestRemoval, saveDRemovals, type DRemoval } from "@/lib/dRemoval";
import { loadLedgerStore, saveLedgerStore, type LedgerEntry } from "@/lib/ledgerStore";
import { ACCOUNTS_CHANGED_EVENT } from "@/lib/repMenuRecords";

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function dText(entry: LedgerEntry): string {
  const cost = entry.starlinkCost;
  return cost && cost.amount !== undefined ? `${formatAmount(cost.amount)} ${cost.currencyCode ?? ""}` : "—";
}

function profitText(profit: ReturnType<typeof computeShipmentProfit> | undefined): string {
  return profit && profit.status === "computed" && profit.profitUsd !== undefined ? `${formatAmount(profit.profitUsd)} USD` : "لم يُحسب بعد";
}

function changed() {
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));
}

/** 🗑️ In a device's operation sheet: asks for the removal of its open D (it waits for his approval above the rep's profit). */
export function RepRemoveDButton({ accountId, repId, entry }: { accountId: string; repId: string; entry: LedgerEntry }) {
  const [sent, setSent] = useState(false);
  if (!canRemoveD(entry)) return null;
  const alreadyWaiting = loadDRemovals().some((r) => r.entryId === entry.id && r.status === "pending");
  if (sent || alreadyWaiting) {
    return <p className="settings-hint">⏳ طلب إزالة D لهذه العملية بانتظار قرارك - يظهر فوق أرباح المندوب.</p>;
  }
  return (
    <button
      type="button"
      className="dialog-secondary"
      onClick={() => {
        const { list, removal } = requestRemoval(loadDRemovals(), entry, accountId, repId, localToday(), undefined);
        if (!removal) return;
        saveDRemovals(list);
        setSent(true);
        changed();
      }}
    >
      🗑️ طلب إزالة D بدون ربح
    </button>
  );
}

/** ⏳ Above the rep's profit: the removals waiting for the operator - the whole operation shown, with accept / reject / edit. */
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

  function accept(removal: DRemoval) {
    const result = acceptRemoval(loadLedgerStore(), removal, loadDRemovals());
    if (result.applied) saveLedgerStore(result.store);
    saveDRemovals(result.list);
    setList(result.list);
    changed();
  }
  function reject(removal: DRemoval) {
    const next = rejectRemoval(loadDRemovals(), removal.id);
    saveDRemovals(next);
    setList(next);
  }
  function saveEdit() {
    if (!editing) return;
    const next = editRemoval(loadDRemovals(), editing.id, { date: editDate, note: editNote });
    saveDRemovals(next);
    setList(next);
    setEditing(null);
  }

  return (
    <div className="rep-dremoval-card" role="region" aria-label="طلبات إزالة D">
      <strong>⏳ طلبات إزالة D تنتظر قرارك ({waiting.length})</strong>
      <p className="settings-hint">لا تُطبَّق على الأرباح قبل قبولك. قبول: تُحذف D ويصبح ربح هذه العملية صفرًا لك وللمندوب، والبيعة تبقى.</p>
      {waiting.map((removal) => {
        const entry = ledger[removal.accountId]?.find((e) => e.id === removal.entryId);
        const profit = entry ? computeShipmentProfit(entry) : undefined;
        return (
          <div key={removal.id} className="rep-dremoval-item">
            <div><span>الجهاز</span> <strong dir="ltr">{deviceName(removal.accountId)}</strong></div>
            {entry ? (
              <>
                <div><span>التاريخ</span> <strong dir="ltr">{entry.date}</strong></div>
                <div><span>البيعة</span> <strong dir="ltr">{formatAmount(entry.amount)} {entry.currency}</strong></div>
                <div><span>D المطلوبة</span> <strong dir="ltr">{dText(entry)}</strong></div>
                <div><span>الربح الذي يسقط</span> <strong dir="ltr">{profitText(profit)}</strong></div>
              </>
            ) : (
              <div className="rep-receipt-warn">⚠️ العملية لم تعد موجودة</div>
            )}
            <div><span>اليوم المقترح</span> <strong dir="ltr">{removal.date}</strong></div>
            {removal.note && <div><span>ملاحظة</span> <strong>{removal.note}</strong></div>}
            <div className="rep-dremoval-actions">
              <button type="button" className="dialog-primary" onClick={() => accept(removal)} disabled={!entry}>✅ قبول</button>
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
        <PartySheet title="✏️ تعديل طلب إزالة D" onClose={() => setEditing(null)}>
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
