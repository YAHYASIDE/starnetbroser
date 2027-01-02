"use client";

import { codeFirst, loadClientNumbers, withNumbers } from "@/lib/clientNumbers";
import { getCurrency, loadCurrencyStore } from "@/lib/currencyStore";
import { customerSifaRateForForm } from "@/lib/customerSifaRate";
import { mruQuoteFor } from "@/lib/partyNet";
import { isUsableSifaRate } from "@/lib/sifaMru";
import { CustomerSifaRateLine } from "../CustomerSifaRateLine";
import { FrancHint } from "../FrancHint";
import { useMemo, useState } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { saveClientDevicePayment } from "@/lib/clientDevicePaymentSave";
import { localDay } from "@/lib/eveningSummary";
import { deviceMatchesQuery } from "@/lib/homeInsights";
import { computeBalanceByCurrency, LEDGER_CURRENCIES, LEDGER_CURRENCY_LABELS, type LedgerCurrency, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/ledgerStore";
import { fitPayMethod, methodLabel, francNote, PAY_CURRENCIES, PAY_CURRENCY_LABELS, payMethodsFor, toLedgerPayment, type PayCurrency } from "@/lib/payCurrency";
import { buildReceiptWhatsAppMessage } from "@/lib/receipt";
import { notifyPaymentTelegram } from "@/lib/telegram";
import { resolveMessageTarget, routeLink } from "@/lib/repMessageTarget";
import type { ToolsData } from "./useToolsData";
import { CurrencyBanner, useCurrencyGuard } from "../CurrencyGuard";
import { expectedCurrencyFor } from "@/lib/partyCurrency";
import { offerStatement } from "@/lib/statementOffer";
import { isRepWorkspace } from "@/lib/repMode";

/** A name handed over (e.g. from a kept payment promise) to start the search with. */
export const QUICK_PAY_QUERY_KEY = "starnet.quickPayQuery";

function takeHandedQuery(): string {
  try {
    const value = window.sessionStorage.getItem(QUICK_PAY_QUERY_KEY) ?? "";
    window.sessionStorage.removeItem(QUICK_PAY_QUERY_KEY);
    return value;
  } catch {
    return "";
  }
}

/** 💵 A customer's payment in three taps: find the device, amount, save - same records as the
 * card's «إضافة دفعة» (ledger, FIFO allocations, the till when it's cash). */
export function QuickPaymentTool({ data }: { data: ToolsData }) {
  const [query, setQuery] = useState(() => (typeof window === "undefined" ? "" : takeHandedQuery()));
  const [device, setDevice] = useState<StarlinkAccountSummary | null>(null);
  const [amount, setAmount] = useState("");
  // أوقية / سيفا (كاش) / دولار / 🟠 فرانك (أورانج / نيتا) - فرانك is saved as سيفا ÷5 (payCurrency.ts).
  const [currency, setCurrency] = useState<PayCurrency>("MRU");
  const [chosenMethod, setMethod] = useState<PaymentMethod>("cash");
  // 💱 «1,000 سيفا = X أوقية» of the customers - locked on the payment (customerSifaRate.ts)
  const [sifaRateInput, setSifaRateInput] = useState(() => {
    const quote = mruQuoteFor("SIFA", getCurrency(loadCurrencyStore(), "SIFA")?.rateFromUsd, getCurrency(loadCurrencyStore(), "MRU")?.rateFromUsd);
    const rate = customerSifaRateForForm(quote?.mru);
    return rate !== undefined ? String(rate) : "";
  });
  const method = fitPayMethod(currency, chosenMethod);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; receipt?: string; receiptLabel?: string; receiptNote?: string } | null>(null);
  const [ledger, setLedger] = useState(data.ledger);
  // 💱 His rep's / customer's currency - another one is stopped by a window before saving.
  const expected = useMemo(
    () => (device ? expectedCurrencyFor(device, { accounts: data.accounts, clients: data.clients, reps: data.reps, ledger, repWorkspace: isRepWorkspace() }) : undefined),
    [device, data.accounts, data.clients, data.reps, ledger],
  );
  const guard = useCurrencyGuard(expected);
  /** 💱 His account is in سيفا: سيفا is added to سيفا, no أوقية rate asked or locked (his Dec 31 2026 ask). */
  const sifaAccount = expected?.currency === "SIFA";

  const matches = useMemo(() => {
    if (query.trim().length < 2) return [];
    const numbers = loadClientNumbers();
    const named = withNumbers(data.clients, numbers);
    const found = data.accounts
      .filter((a) => !a.deletedAt && !a.archivedAt && deviceMatchesQuery(query, a, a.clientId ? named[a.clientId] : undefined));
    return codeFirst(found, query, (a) => a.clientId, numbers).slice(0, 8);
  }, [query, data.accounts, data.clients]);

  function pick(a: StarlinkAccountSummary) {
    setDevice(a);
    setDone(null);
    setError(null);
    const owed = computeBalanceByCurrency(ledger[a.id] ?? []);
    const firstOwed = (Object.entries(owed).find(([, v]) => (v ?? 0) > 0.005)?.[0] ?? a.renewalPlan?.saleCurrency ?? "MRU") as LedgerCurrency;
    if (LEDGER_CURRENCIES.includes(firstOwed)) setCurrency(firstOwed);
  }

  function save() {
    if (!device) return;
    const value = Number(amount);
    if (!(value > 0)) return setError("المبلغ غير صحيح");
    const date = localDay(new Date());
    const stored = toLedgerPayment(currency, value);
    guard.ask(stored.currency, stored.amount, (confirmed) => record(device, value, date, stored, confirmed), (next) => setCurrency(next));
  }

  function record(device: StarlinkAccountSummary, value: number, date: string, stored: { currency: LedgerCurrency; amount: number }, currencyConfirmed: boolean) {
    const result = saveClientDevicePayment(
      ledger,
      { id: device.id, name: device.name, email: device.expectedEmail || device.starlinkAccountEmail || undefined },
      { amount: stored.amount, currencyCode: stored.currency, date, paymentMethod: method, cashMoved: method === "cash", currencyConfirmed, ...(stored.currency === "SIFA" && !sifaAccount && isUsableSifaRate(Number(sifaRateInput.replace(/[\s,]/g, ""))) ? { sifaMruPer1000: Number(sifaRateInput.replace(/[\s,]/g, "")) } : {}) },
    );
    if (!result.ok) return setError(result.message);
    setLedger(result.ledgerStore);
    const entries = result.ledgerStore[device.id] ?? [];
    const payment = entries[entries.length - 1]!;
    const client = device.clientId ? data.clients[device.clientId] : undefined;
    const balanceAfter = computeBalanceByCurrency(entries)[stored.currency] ?? 0;
    notifyPaymentTelegram({
      deviceName: device.name,
      clientName: client?.name,
      amount: stored.amount,
      currency: stored.currency,
      method: methodLabel(method, stored.currency, stored.amount),
      balanceAfter,
      date,
      representativeId: device.representativeId,
    });
    // 🤝 A rep's customer: the receipt asks «المندوب أم الزبون» (his Dec 19 2026 change).
    const target = isRepWorkspace() ? ({ kind: "customer" } as const) : resolveMessageTarget(device, client, data.reps);
    const receipt = routeLink(target, device.phone || client?.phone, buildReceiptWhatsAppMessage({ payment, entries, deviceName: device.name, clientName: client?.name }));
    setDone({
      text: `✓ سُجّلت ${stored.amount.toLocaleString("en-US")} ${LEDGER_CURRENCY_LABELS[stored.currency]}${currency === "FRANC" ? ` (${francNote(currency, value)})` : ""} على ${device.name}${balanceAfter > 0.005 ? ` - المتبقي ${Math.round(balanceAfter).toLocaleString("en-US")}` : " - لا شيء متبقٍّ ✓"}`,
      receipt: receipt ?? undefined,
      receiptLabel: target.kind === "customer" ? undefined : "- المندوب أو الزبون",
    });
    setAmount("");
    offerStatement({ deviceId: device.id });
  }

  const owed = device ? computeBalanceByCurrency(ledger[device.id] ?? []) : {};
  const owedText = Object.entries(owed)
    .filter(([, v]) => (v ?? 0) > 0.005)
    .map(([code, v]) => `${Math.round(v!).toLocaleString("en-US")} ${LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code}`)
    .join(" + ");

  return (
    <div className="tool-body">
      {!device ? (
        <>
          <input className="search-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="اسم الزبون أو الجهاز أو الهاتف أو KIT" autoFocus />
          <ul className="tool-list">
            {matches.map((a) => {
              const client = a.clientId ? data.clients[a.clientId] : undefined;
              return (
                <li key={a.id}>
                  <button type="button" className="tool-pick" onClick={() => pick(a)}>
                    <strong>📡 {a.name}</strong>
                    {client && <small>{client.name}</small>}
                  </button>
                </li>
              );
            })}
          </ul>
          {query.trim().length >= 2 && matches.length === 0 && <p className="settings-hint">لا نتائج.</p>}
        </>
      ) : (
        <div className="tool-form">
          <div className="tool-row">
            <div>
              <strong>📡 {device.name}</strong>
              <small>{owedText ? `عليه ${owedText}` : "لا شيء عليه ✓"}</small>
            </div>
            <button type="button" className="text-action" onClick={() => setDevice(null)}>
              تغيير
            </button>
          </div>
          <div className="tool-form-row">
            <input className="search-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={currency === "FRANC" ? "المبلغ بالفرانك" : "المبلغ"} autoFocus />
            <select value={currency} onChange={(e) => setCurrency(e.target.value as PayCurrency)} aria-label="العملة">
              {PAY_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {PAY_CURRENCY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          {currency === "FRANC" && <FrancHint amount={amount} />}
          {(currency === "SIFA" || currency === "FRANC") && !sifaAccount && <CustomerSifaRateLine value={sifaRateInput} onChange={setSifaRateInput} />}
          <CurrencyBanner expected={expected} chosen={currency === "FRANC" ? "SIFA" : currency} amount={Number(amount) > 0 ? toLedgerPayment(currency, Number(amount)).amount : undefined} />
          <div className="tool-chips">
            {payMethodsFor(currency).map((m) => (
              <button key={m} type="button" className={`tool-chip${method === m ? " tool-chip-on" : ""}`} onClick={() => setMethod(m)}>
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
          {error && <p className="settings-hint telegram-stopped">{error}</p>}
          <button type="button" className="dialog-primary" onClick={save}>
            💵 تسجيل الدفعة
          </button>
          {method === "cash" && <p className="settings-hint">النقد يُضاف إلى الكاش تلقائياً.</p>}
        </div>
      )}
      {guard.modal}
      {done && (
        <div className="tool-goal">
          <strong className="telegram-running">{done.text}</strong>
          {done.receipt && (
            <a className="tool-wa" href={done.receipt} target="_blank" rel="noreferrer">
              {done.receiptLabel ? `🧾 سند القبض ${done.receiptLabel}` : "🧾 إرسال سند القبض واتساب"}
            </a>
          )}
          {done.receiptNote && <span className="settings-hint">{done.receiptNote}</span>}
        </div>
      )}
    </div>
  );
}
