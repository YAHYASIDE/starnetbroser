"use client";

import { isRepWorkspace } from "@/lib/repMode";
import { listOpenPreviousDebts, loadPreviousDebts } from "@/lib/previousDebt";
import { cardShortfallForSuspended, currentCardBalanceUsd, listOpenShipmentDebts, listSuspendedWithDebt } from "@/lib/starlinkDebt";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { doneDeviceReminder, listDeviceReminders } from "@/lib/localBrowser";
import { reminderWhenLabel, sortReminders, type DeviceReminder } from "@/lib/deviceReminders";
import { asDeviceReminder, doneReminder, isMyReminder, openReminders, reminderTargetHref, updateMyReminders } from "@/lib/myReminders";
import { useMyReminders } from "@/lib/useMyReminders";
import { homeSearchHref } from "@/lib/homeActions";
import { StarlinkAccountSummary } from "@starnet/shared";
import { demoAccounts } from "@/lib/demoData";
import { getLastBackupAt, isDemoMode, isLoggedIn } from "@/lib/settingsStore";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { listAccounts } from "@/lib/apiClient";
import { LEDGER_CURRENCY_LABELS, LedgerByAccount, LedgerCurrency, loadLedgerStore } from "@/lib/ledgerStore";
import { Client, ClientStore, loadClientStore } from "@/lib/clientStore";
import { hiddenRepIds, isHiddenRepDevice, ownerOnly, repContact } from "@/lib/repSeparation";
import { loadRepresentativeStore, type RepresentativeStore } from "@/lib/repStore";
import { noLinkText, resolveClientTarget, resolveMessageTarget, routeLink, targetLabel, type MessageTarget } from "@/lib/repMessageTarget";
import { InvoiceList, loadInvoices } from "@/lib/invoiceStore";
import { loadPartyAdjustments, PartyAdjustmentList } from "@/lib/partyBalanceStore";
import { loadStoreItems, loadStoreTransactions, StoreItemRegistry, StoreTransactionList } from "@/lib/storeStore";
import {
  computeDeviceDebtReminders,
  computeLowStockReminders,
  computeRenewalReminders,
  computeRestrictedDeviceReminders,
  computeStoreDebtReminders,
  isBackupOverdue,
} from "@/lib/reminders";
import { daysRemainingLabel, formatRelativeTime } from "@/lib/date";
import { formatAmount } from "@/lib/formatAmount";
import { BulkWhatsAppSender } from "@/components/BulkWhatsAppSender";
import { bucketPromises, loadPromises, type PaymentPromise } from "@/lib/paymentPromises";
import { DebtAgingSection } from "@/components/DebtAgingSection";
import { computeDebtAging } from "@/lib/debtAging";
import { buildBalanceReminderMessage, buildExpiryReminderMessage, buildStoreDebtReminderMessage } from "@/lib/whatsapp";
import { deviceEmail } from "@/lib/mailboxes";

function currencyLabel(code: string): string {
  return LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code;
}

function urgencyClass(daysRemaining: number): string {
  // The renewal date is the stop instant: 0 (stops today) is already expired, matching the card.
  return daysRemaining <= 0 ? "date-expired" : daysRemaining <= 3 ? "date-warning" : "date-safe";
}

export default function RemindersPage() {
  const [accounts, setAccounts] = useState<StarlinkAccountSummary[]>(demoAccounts);
  const [ledgerStore, setLedgerStore] = useState<LedgerByAccount>({});
  const [clientStore, setClientStore] = useState<ClientStore>({});
  // 🔒 Reps with «زبائنه عنده فقط»: their customers' debts are not chased here; messages go to the rep.
  const [repStore, setRepStore] = useState<RepresentativeStore>({});
  useEffect(() => setRepStore(loadRepresentativeStore()), []);
  const hiddenReps = useMemo(() => hiddenRepIds(repStore), [repStore]);
  // 🤝 The reps follow their own devices and customers - his Oct 2026 ask «ازل عني فيها اجهزة
  // المندوبين». Only «توقفت وعليها D» keeps every device: he pays Starlink for theirs too.
  // 📱 On a rep's phone: no store, no promises, no Starlink bill - those pages are not his (lib/repPermissions.ts). The debts on his devices
  // come from the operator and are on his home page («عليها دين»); this phone's own ledger has none, so «no debts» here would be untrue.
  const rep = isRepWorkspace();
  const own = useMemo(() => (isRepWorkspace() ? { accounts, clients: clientStore } : ownerOnly(accounts, clientStore)), [accounts, clientStore]);
  const ownAccounts = own.accounts;
  const ownClientStore = own.clients;
  const [invoices, setInvoices] = useState<InvoiceList>([]);
  const [partyAdjustments, setPartyAdjustments] = useState<PartyAdjustmentList>([]);
  const [storeItems, setStoreItems] = useState<StoreItemRegistry>({});
  const [storeTransactions, setStoreTransactions] = useState<StoreTransactionList>([]);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  // ⏰ the reminders he set in devices' browsers (his Oct 30 2026 ask)
  const [browserReminders, setDeviceReminders] = useState<DeviceReminder[]>([]);
  // ⏰ … and the team's on customers and devices (his Dec 28 2026 ask, lib/myReminders.ts), under the name they have now
  const myReminders = useMyReminders();
  const myById = useMemo(() => new Map(openReminders(myReminders).map((r) => [r.id, r])), [myReminders]);
  const deviceReminders = useMemo(
    () => [
      ...browserReminders,
      ...[...myById.values()].map((r) => ({ ...asDeviceReminder(r), device: (r.kind === "client" ? clientStore[r.targetId]?.name : accounts.find((a) => a.id === r.targetId)?.name) || r.name })),
    ],
    [browserReminders, myById, clientStore, accounts],
  );
  useEffect(() => {
    const read = () => void listDeviceReminders().then(setDeviceReminders);
    read();
    const onVisible = () => document.visibilityState === "visible" && read();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    setLastBackupAt(getLastBackupAt());
    setLedgerStore(loadLedgerStore());
    setClientStore(loadClientStore());
    setInvoices(loadInvoices());
    setPartyAdjustments(loadPartyAdjustments());
    setStoreItems(loadStoreItems());
    setStoreTransactions(loadStoreTransactions());
    if (isDemoMode()) {
      setAccounts(loadDemoAccounts(demoAccounts));
      return;
    }
    if (!isLoggedIn()) return;
    listAccounts().then(setAccounts).catch(() => {});
  }, []);

  const todayKey = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const [duePromises, setDuePromises] = useState<PaymentPromise[]>([]);
  useEffect(() => {
    const buckets = bucketPromises(loadPromises(), todayKey);
    setDuePromises([...buckets.overdue, ...buckets.today]);
  }, [todayKey]);
  const restrictedReminders = useMemo(() => computeRestrictedDeviceReminders(ownAccounts), [ownAccounts]);
  const suspendedWithDebt = useMemo(
    () => listSuspendedWithDebt(accounts, listOpenShipmentDebts(ledgerStore), listOpenPreviousDebts(loadPreviousDebts(), ledgerStore)),
    [accounts, ledgerStore],
  );
  const suspendedCardShortfall = useMemo(
    () => (suspendedWithDebt.length > 0 ? cardShortfallForSuspended(suspendedWithDebt, currentCardBalanceUsd(ledgerStore)) : 0),
    [suspendedWithDebt, ledgerStore],
  );
  const renewalReminders = useMemo(() => computeRenewalReminders(ownAccounts), [ownAccounts]);
  const deviceDebtReminders = useMemo(() => computeDeviceDebtReminders(ownAccounts, ledgerStore, ownClientStore), [ownAccounts, ledgerStore, ownClientStore]);
  const storeDebtReminders = useMemo(() => computeStoreDebtReminders(ownClientStore, invoices, partyAdjustments), [ownClientStore, invoices, partyAdjustments]);
  const lowStockReminders = useMemo(
    () => computeLowStockReminders(storeItems, storeTransactions),
    [storeItems, storeTransactions],
  );
  const backupOverdue = isBackupOverdue(lastBackupAt);
  const debtors = useMemo(
    () =>
      computeDebtAging({
        clients: Object.values(ownClientStore),
        accounts: ownAccounts,
        invoices,
        adjustments: partyAdjustments,
        ledgerStore,
        today: new Date().toISOString().slice(0, 10),
      }),
    [ownClientStore, ownAccounts, invoices, partyAdjustments, ledgerStore],
  );
  /** A device's own phone, or else the phone of the client it's linked to. */
  const phoneFor = (account: StarlinkAccountSummary) =>
    isHiddenRepDevice(account, hiddenReps) ? repContact(account, repStore)?.phone : account.phone || (account.clientId ? clientStore[account.clientId]?.phone : undefined);

  // 🤝 A rep's customer: every reminder goes to the rep's WhatsApp (his Dec 16 2026 decision), never the customer's number.
  const targetOfDevice = (account: StarlinkAccountSummary): MessageTarget =>
    isRepWorkspace() ? { kind: "customer" } : resolveMessageTarget(account, account.clientId ? clientStore[account.clientId] : undefined, repStore);
  const targetOfClient = (client: Client): MessageTarget =>
    isRepWorkspace() ? { kind: "customer" } : resolveClientTarget(client, accounts.filter((a) => a.clientId === client.id), repStore);
  const deviceLink = (account: StarlinkAccountSummary, text: string) => routeLink(targetOfDevice(account), phoneFor(account), text);
  const toRepName = (target: MessageTarget, name: string) => (target.kind === "customer" ? name : `${name} ← ${target.repName}`);

  const renewalTargets = renewalReminders.flatMap(({ account }) => {
    const link = deviceLink(account, buildExpiryReminderMessage(deviceEmail(account)));
    return link ? [{ id: account.id, name: toRepName(targetOfDevice(account), account.name), link }] : [];
  });
  const deviceDebtTargets = deviceDebtReminders.flatMap(({ account }) => {
    const link = deviceLink(account, buildBalanceReminderMessage(account.name, ledgerStore[account.id] ?? []));
    return link ? [{ id: account.id, name: toRepName(targetOfDevice(account), account.name), link }] : [];
  });
  const storeDebtTargets = storeDebtReminders.flatMap(({ client, balances }) => {
    const target = targetOfClient(client);
    const link = routeLink(target, client.phone, buildStoreDebtReminderMessage(client.name, balances));
    return link ? [{ id: client.id, name: toRepName(target, client.name), link }] : [];
  });

  return (
    <main className="home">
      <div className="session-header">
        <Link href="/" className="btn-link">
          ← رجوع
        </Link>
        <h1 className="section-title">التذكيرات</h1>
      </div>

      {deviceReminders.length > 0 && (
        <section className="section" data-tour="device-reminders">
          <h2 className="report-section-title">⏰ تذكيراتي ({deviceReminders.length})</h2>
          <ul className="ledger-entry-list">
            {sortReminders(deviceReminders, Date.now()).map((r) => (
              <li key={r.id} className={`ledger-entry-row${r.fired || r.at <= Date.now() ? " device-reminder-due" : ""}`}>
                <div className="ledger-entry-row-top">
                  <span className="store-item-name">
                    {myById.get(r.id)?.kind === "client" ? "👤 " : ""}
                    {r.device || "جهاز"}
                  </span>
                  <span className="settings-hint">{reminderWhenLabel(r, Date.now())}</span>
                </div>
                <div className="ledger-entry-row-bottom">
                  <span>{r.note || "تذكير بهذا الجهاز"}</span>
                  <span className="device-reminder-actions">
                    <Link href={isMyReminder(r.id) ? reminderTargetHref(myById.get(r.id)!.kind, r.device) : homeSearchHref(r.device)} className="text-action">
                      فتح
                    </Link>
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => isMyReminder(r.id) ? void updateMyReminders((list) => doneReminder(list, r.id)) : void doneDeviceReminder(r.id).then(() => setDeviceReminders((list) => list.filter((x) => x.id !== r.id)))}
                    >
                      ✓ تم
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!rep && duePromises.length > 0 && (
        <section className="section">
          <h2 className="report-section-title">🤝 وعود دفع مستحقة ({duePromises.length})</h2>
          <ul className="ledger-entry-list">
            {duePromises.map((p) => (
              <li key={p.id} className="ledger-entry-row">
                <div className="ledger-entry-row-top">
                  <span className="store-item-name">{p.name}</span>
                  <strong dir="ltr">
                    {formatAmount(p.amount)} {currencyLabel(p.currency)}
                  </strong>
                </div>
                <div className="ledger-entry-row-bottom">
                  <span className="settings-hint">{p.dueDate === todayKey ? "اليوم" : `متأخر منذ ${p.dueDate.slice(8)}/${p.dueDate.slice(5, 7)}`}</span>
                </div>
              </li>
            ))}
          </ul>
          <Link href="/tools#promises" className="dialog-primary sl-reminder-link">
            فتح وعود الدفع
          </Link>
        </section>
      )}

      {!rep && suspendedWithDebt.length > 0 && (
        <section className="section sl-alert">
          <h2 className="report-section-title">⚠️ توقفت وعليها D - ادفع لستارلينك ({suspendedWithDebt.length})</h2>
          <ul className="ledger-entry-list">
            {suspendedWithDebt.map(({ account, costUsd }) => (
              <li key={account.id} className="ledger-entry-row">
                <div className="ledger-entry-row-top">
                  <span className="store-item-name">{account.name}</span>
                  <strong dir="ltr">{formatAmount(costUsd)} $</strong>
                </div>
              </li>
            ))}
          </ul>
          {suspendedCardShortfall > 0 && (
            <p className="sl-card-short">
              💳 رصيد البطاقة لا يكفي - ينقصها <bdi dir="ltr">{formatAmount(suspendedCardShortfall)} $</bdi>
            </p>
          )}
          <Link href="/starlink" className="dialog-primary sl-reminder-link">
            فتح ستارلينك والبطاقة للتسديد
          </Link>
        </section>
      )}

      {restrictedReminders.length > 0 && (
        <section className="section">
          <h2 className="report-section-title">أجهزة مقيّدة ({restrictedReminders.length})</h2>
          <ul className="ledger-entry-list">
            {restrictedReminders.map(({ account }) => (
              <li key={account.id} className="ledger-entry-row">
                <div className="ledger-entry-row-top">
                  <span className="store-item-name">{account.name}</span>
                  <span className="badge badge-yellow">🚫 مقيّد</span>
                </div>
                <div className="ledger-entry-row-bottom">
                  <span className="settings-hint">أعد الجهاز إلى البلد المسجل ووصّله بالكهرباء 24 ساعة على الأقل</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!rep && <DebtAgingSection
        debtors={debtors}
        targetOf={(d) => {
          if (d.kind === "device") {
            const account = accounts.find((a) => a.id === d.id);
            return account ? targetOfDevice(account) : { kind: "customer" };
          }
          const client = clientStore[d.id];
          return client ? targetOfClient(client) : { kind: "customer" };
        }}
      />}

      <section className="section">
        <h2 className="report-section-title">تجديدات مستحقة ({renewalReminders.length})</h2>
        {renewalReminders.length === 0 ? (
          <p className="empty-state">لا توجد تجديدات مستحقة قريبًا 👍</p>
        ) : (
          <>
          <BulkWhatsAppSender targets={renewalTargets} label="إرسال تذكير التجديد للكل" />
          <ul className="ledger-entry-list">
            {renewalReminders.map(({ account, daysRemaining }) => {
              const target = targetOfDevice(account);
              const waLink = deviceLink(account, buildExpiryReminderMessage(deviceEmail(account)));
              const label = daysRemainingLabel(account.rechargeDate || account.standbyDate || "");
              return (
                <li key={account.id} className="ledger-entry-row">
                  <div className="ledger-entry-row-top">
                    <span className="store-item-name">{account.name}</span>
                    {label && <span className={`date-status ${urgencyClass(daysRemaining)}`}>{label}</span>}
                  </div>
                  <div className="ledger-entry-row-bottom">
                    {waLink ? (
                      <a className="text-action" href={waLink} target="_blank" rel="noreferrer">
                        {target.kind === "customer" ? "إرسال تذكير عبر واتساب" : `${targetLabel(target, "")} - إرسال تذكير`}
                      </a>
                    ) : (
                      <span className="settings-hint">{noLinkText(target, "لا يوجد رقم واتساب مسجّل لهذا الحساب")}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          </>
        )}
      </section>

      {!rep && (
      <>
      <section className="section">
        <h2 className="report-section-title">ديون الأجهزة (اشتراكات Starlink) ({deviceDebtReminders.length})</h2>
        {deviceDebtReminders.length === 0 ? (
          <p className="empty-state">لا توجد ديون مستحقة على الأجهزة 👍</p>
        ) : (
          <>
          <BulkWhatsAppSender targets={deviceDebtTargets} label="إرسال مطالبة للكل" />
          <ul className="ledger-entry-list">
            {deviceDebtReminders.map(({ account, balances }) => {
              const target = targetOfDevice(account);
              const waLink = deviceLink(account, buildBalanceReminderMessage(account.name, ledgerStore[account.id] ?? []));
              const currencies = Object.keys(balances);
              return (
                <li key={account.id} className="ledger-entry-row">
                  <div className="ledger-entry-row-top">
                    <span className="store-item-name">{account.name}</span>
                    <div className="store-summary-value-stack">
                      {currencies.map((c) => (
                        <span key={c} className="badge badge-red" dir="ltr">
                          {formatAmount(balances[c as LedgerCurrency]!)} {currencyLabel(c)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="ledger-entry-row-bottom">
                    {waLink ? (
                      <a className="text-action" href={waLink} target="_blank" rel="noreferrer">
                        {target.kind === "customer" ? "إرسال مطالبة عبر واتساب" : `${targetLabel(target, "")} - إرسال مطالبة`}
                      </a>
                    ) : (
                      <span className="settings-hint">{noLinkText(target, "لا يوجد رقم واتساب مسجّل لهذا الحساب")}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          </>
        )}
      </section>

      <section className="section">
        <h2 className="report-section-title">ديون المتجر ({storeDebtReminders.length})</h2>
        {storeDebtReminders.length === 0 ? (
          <p className="empty-state">لا توجد ديون مستحقة في المتجر 👍</p>
        ) : (
          <>
          <BulkWhatsAppSender targets={storeDebtTargets} label="إرسال مطالبة للكل" />
          <ul className="ledger-entry-list">
            {storeDebtReminders.map(({ client, balances }) => {
              const target = targetOfClient(client);
              const waLink = routeLink(target, client.phone, buildStoreDebtReminderMessage(client.name, balances));
              const currencies = Object.keys(balances);
              return (
                <li key={client.id} className="ledger-entry-row">
                  <div className="ledger-entry-row-top">
                    <span className="store-item-name">{client.name}</span>
                    <div className="store-summary-value-stack">
                      {currencies.map((c) => (
                        <span key={c} className="badge badge-red" dir="ltr">
                          {formatAmount(balances[c]!)} {currencyLabel(c)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="ledger-entry-row-bottom">
                    {waLink ? (
                      <a className="text-action" href={waLink} target="_blank" rel="noreferrer">
                        {target.kind === "customer" ? "إرسال مطالبة عبر واتساب" : `${targetLabel(target, "")} - إرسال مطالبة`}
                      </a>
                    ) : (
                      <span className="settings-hint">{noLinkText(target, "لا يوجد رقم واتساب مسجّل لهذا الزبون")}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          </>
        )}
      </section>

      <section className="section">
        <h2 className="report-section-title">مواد قاربت على النفاد ({lowStockReminders.length})</h2>
        {lowStockReminders.length === 0 ? (
          <p className="empty-state">لا توجد مواد قاربت على النفاد 👍</p>
        ) : (
          <ul className="report-line-list">
            {lowStockReminders.map(({ item, stock }) => (
              <li key={item.id} className="report-line">
                <span>{item.name}</span>
                <strong dir="ltr" className="report-line-negative">
                  {formatAmount(stock)} {item.unit}
                </strong>
              </li>
            ))}
          </ul>
        )}
        <p className="settings-hint">
          <Link href="/store#stock" className="btn-link">
            إدارة المخزون في المتجر ←
          </Link>
        </p>
      </section>
      </>
      )}

      {backupOverdue && (
        <section className="section">
          <h2 className="report-section-title">النسخة الاحتياطية</h2>
          <div className="account-card-alert">
            {lastBackupAt
              ? `آخر نسخة احتياطية كانت ${formatRelativeTime(lastBackupAt)} - حان وقت نسخة جديدة.`
              : "لم يتم تصدير أي نسخة احتياطية بعد - كل بياناتك محفوظة فقط على هذا الهاتف."}
          </div>
          <p className="settings-hint">
            <Link href="/settings" className="btn-link">
              تصدير نسخة احتياطية الآن ←
            </Link>
          </p>
        </section>
      )}
    </main>
  );
}
