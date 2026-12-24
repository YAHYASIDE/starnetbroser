"use client";

import { useEffect, useMemo, useState } from "react";
import { formatAmount } from "@/lib/formatAmount";
import { loadClientStore, saveClientStore } from "@/lib/clientStore";
import { ageWords, type Balances, type DState } from "@/lib/repDownlink";
import { useRepInbox } from "@/components/useRepInbox";
import { loadRepCopy } from "@/lib/repCopy";
import { loadRepMode } from "@/lib/repDeviceTransfer";
import { requestRenewal } from "@/lib/repDownlinkRun";
import { loadRepLinkTick, REP_LINK_EVENT, repLinkOn } from "@/lib/repLinkState";

/** Amounts per currency, each as it is (never mixed): «5,000 MRU · 10 USD». */
function moneyWords(b: Balances | undefined): string {
  const parts = Object.entries(b ?? {}).filter(([, v]) => Math.abs(v) > 0.004).map(([c, v]) => `${formatAmount(Math.abs(v))} ${c}`);
  return parts.length > 0 ? parts.join(" · ") : "0";
}

/** The same with the sign kept (a shared loss is a negative commission): «-500 MRU». */
function signedWords(b: Balances | undefined): string {
  const parts = Object.entries(b ?? {}).filter(([, v]) => Math.abs(v) > 0.004).map(([c, v]) => `${v < 0 ? "-" : ""}${formatAmount(Math.abs(v))} ${c}`);
  return parts.length > 0 ? parts.join(" · ") : "0";
}

const D_WORDS: Record<DState, string> = { owes: "🅳 عليه", awaiting: "⏳ D ينتظر الفاتورة", settled: "✅ D سُدّد", none: "" };

/** «آخر تحديث من المسؤول: منذ X» (his Dec 20 2026 decision). On the link: when this phone last found everything of the operator's here - an
 * amount that did not change for a week is not a week old. */
export function InboxAge() {
  const { stored } = useRepInbox();
  const [, tick] = useState(0);
  useEffect(() => {
    const again = () => tick((n) => n + 1);
    const id = window.setInterval(again, 30_000);
    window.addEventListener(REP_LINK_EVENT, again);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(REP_LINK_EVENT, again);
    };
  }, []);
  return <small className="settings-hint rep-inbox-age">آخر تحديث من المسؤول: {ageWords(repLinkOn() ? loadRepLinkTick().lastOkAt : stored?.inbox.at)}</small>;
}

/** 🔁 «اطلب تجديد»: asks the operator; changes nothing here and records no money. */
export async function askRenewal(deviceId: string, deviceName: string): Promise<void> {
  const copy = loadRepCopy();
  const mode = loadRepMode();
  if (!copy?.repSync || !mode) {
    window.alert("هاتفك غير مربوط بالمسؤول بعد - اطلب منه رسالة الربط، ثم الصقها: الإعدادات ← «📋 الصق كود الربط».");
    return;
  }
  if (!window.confirm(`أرسل للمسؤول طلب تجديد «${deviceName}»؟ لا يتغير شيء عندك قبل أن يقرّر.`)) return;
  const result = await requestRenewal(copy.repSync, mode.code, copy.repId, deviceId);
  window.alert(result.ok ? "✓ أُرسل طلب التجديد للمسؤول" : result.message);
}

/** 📡 On the rep's device card, read-only: D, the customer's balance, last payment, last shipment. Nothing here can be edited. */
export function RepCardInfo({ accountId }: { accountId: string }) {
  const { stored, renewals } = useRepInbox();
  const device = stored?.inbox.devices[accountId];
  const customer = device?.clientId ? stored?.inbox.customers[device.clientId] : undefined;
  const renewal = renewals[accountId];
  const d = device ? D_WORDS[device.d] : "";
  // 🧾 the debt on this device (+ = still owed; − = paid more), each currency as it is
  const owes = Object.fromEntries(Object.entries(device?.owed ?? {}).filter(([, v]) => v > 0.004));
  const over = Object.fromEntries(Object.entries(device?.owed ?? {}).filter(([, v]) => v < -0.004));
  const share = device?.share;
  if (!d && !customer && !renewal && !device?.owed && !share) return null;
  return (
    <div className="rep-card-info" data-tour="rep-card-info">
      {d && <span className="party-chip">{d}</span>}
      {Object.keys(owes).length > 0 && (
        <span className="party-chip party-chip-alert" data-tour="rep-card-debt">
          🧾 الدين: <bdi dir="ltr">{moneyWords(owes)}</bdi>
        </span>
      )}
      {Object.keys(over).length > 0 && (
        <span className="party-chip">
          ✓ له: <bdi dir="ltr">{moneyWords(over)}</bdi>
        </span>
      )}
      {share && (
        <span className="party-chip" data-tour="rep-card-share">
          💰 {share.expected ? "عمولتك المتوقعة" : "عمولتك"}: <bdi dir="ltr">{signedWords(share.amount)}</bdi>
        </span>
      )}
      {renewal && (
        <span className={`party-chip rep-chip-long${renewal.state === "rejected" ? " party-chip-alert" : ""}`}>
          {renewal.state === "sent" ? "🔁 ⏳ أُرسل طلب التجديد" : renewal.state === "done" ? "🔁 ✅ جُدّد" : `🔁 ❌ رُفض${renewal.reason ? `: ${renewal.reason}` : ""}`}
        </span>
      )}
      {customer && (
        <>
          <span className="party-chip">رصيد الزبون: <bdi dir="ltr">{moneyWords(customer.balance)}</bdi></span>
          {customer.lastPayment && (
            <span className="party-chip">آخر دفعة: <bdi dir="ltr">{formatAmount(customer.lastPayment.amount)} {customer.lastPayment.currency}</bdi> · {customer.lastPayment.date}</span>
          )}
          {customer.lastShipment && (
            <span className="party-chip">آخر شحنة: <bdi dir="ltr">{formatAmount(customer.lastShipment.amount)} {customer.lastShipment.currency}</bdi> · {customer.lastShipment.date}</span>
          )}
        </>
      )}
    </div>
  );
}

/**
 * 👥 The rep's «الزبائن» (his Dec 20 2026 decision): his customers with their amounts READ-ONLY (from the operator, updated by itself); he
 * edits only a customer's name and phone - the edit reaches the operator through the devices sync (lib/repSync.ts). No ledger, no payment.
 */
export function RepClientsView() {
  const { stored } = useRepInbox();
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [query, setQuery] = useState("");
  const clients = useMemo(() => loadClientStore(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = Object.values(clients)
    .filter((c) => !query.trim() || `${c.name} ${c.phone ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));

  function save(id: string) {
    const current = loadClientStore();
    const c = current[id];
    if (!c || !name.trim()) return;
    // ONLY the name and the phone - nothing else of the customer is touched here
    saveClientStore({ ...current, [id]: { ...c, name: name.trim().slice(0, 120), phone: phone.trim().slice(0, 40) || undefined, updatedAt: new Date().toISOString() } });
    setEditing(null);
    setVersion((v) => v + 1);
  }

  return (
    <main className="home">
      <h1 className="section-title">👥 زبائني</h1>
      <InboxAge />
      <p className="settings-hint">المبالغ للقراءة فقط وتتحدث من المسؤول تلقائيًا. تعدّل هنا اسم الزبون ورقمه فقط.</p>
      <input className="search-input" placeholder="🔎 ابحث بالاسم أو الرقم" value={query} onChange={(e) => setQuery(e.target.value)} />
      {rows.length === 0 && <p className="settings-hint">لا زبائن بعد - يظهرون هنا حين تضيف زبونًا لجهاز.</p>}
      <ul className="party-card-list">
        {rows.map((c) => {
          const info = stored?.inbox.customers[c.id];
          return (
            <li key={c.id} className="party-card">
              {editing === c.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save(c.id);
                  }}
                >
                  <label className="form-field">
                    <span>الاسم</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <label className="form-field">
                    <span>الرقم</span>
                    <input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </label>
                  <div className="dialog-actions">
                    <button type="button" className="dialog-secondary" onClick={() => setEditing(null)}>إلغاء</button>
                    <button type="submit" className="dialog-primary">حفظ</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="party-card-head">
                    <strong>{c.name}</strong>
                    {c.phone && <bdi dir="ltr">{c.phone}</bdi>}
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => {
                        setEditing(c.id);
                        setName(c.name);
                        setPhone(c.phone ?? "");
                      }}
                    >
                      ✎ الاسم والرقم
                    </button>
                  </div>
                  {info ? (
                    <div className="rep-card-info">
                      <span className="party-chip">الرصيد: <bdi dir="ltr">{moneyWords(info.balance)}</bdi></span>
                      {info.lastPayment && <span className="party-chip">آخر دفعة: <bdi dir="ltr">{formatAmount(info.lastPayment.amount)} {info.lastPayment.currency}</bdi> · {info.lastPayment.date}</span>}
                      {info.lastShipment && <span className="party-chip">آخر شحنة: <bdi dir="ltr">{formatAmount(info.lastShipment.amount)} {info.lastShipment.currency}</bdi> · {info.lastShipment.date}</span>}
                    </div>
                  ) : (
                    <small className="settings-hint">المبالغ تصل من المسؤول قريبًا.</small>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}

/** 📊 The rep's «تقاريري» (his Dec 20 2026 decision): his SHARE of the profit only - never his account with the operator. */
export function RepShareView() {
  const { stored } = useRepInbox();
  const share = stored?.inbox.share;
  return (
    <main className="home">
      <h1 className="section-title">📊 حصتي من الأرباح</h1>
      <InboxAge />
      {!share ? (
        <p className="settings-hint">لم تصل بعد بيانات من المسؤول.</p>
      ) : (
        <section className="section">
          <div className="party-card">
            <div className="rep-share-row"><span>✓ حصتي المؤكدة</span><strong><bdi dir="ltr">{moneyWords(share.confirmed)}</bdi></strong></div>
            <div className="rep-share-row"><span>💵 الباقي لي بعد التسويات</span><strong><bdi dir="ltr">{moneyWords(share.left)}</bdi></strong></div>
            {share.expectedCount > 0 && (
              <div className="rep-share-row"><span>⏳ حصتي المتوقعة ({share.expectedCount} بانتظار D)</span><strong><bdi dir="ltr">{moneyWords(share.expected)}</bdi></strong></div>
            )}
          </div>
          <p className="settings-hint">للقراءة فقط. حسابك مع المسؤول عنده.</p>
        </section>
      )}
    </main>
  );
}
