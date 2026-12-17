"use client";

import { awaitingCost } from "@/lib/awaitingBill";
import { FrancHint } from "./FrancHint";
import { DateInput } from "./DateInput";
import { FormEvent, useState } from "react";
import {
  LedgerCurrency,
  LEDGER_CURRENCIES,
  LEDGER_CURRENCY_LABELS,
  LedgerEntry,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  StarlinkCost,
} from "@/lib/ledgerStore";
import { fitPayMethod, PAY_CURRENCIES, PAY_CURRENCY_LABELS, payFormOf, payMethodsFor, toLedgerPayment, type PayCurrency } from "@/lib/payCurrency";
import { Currency, CurrencyStore, getCurrency, UpsertCurrencyInput } from "@/lib/currencyStore";
import { COUNTRY_CURRENCIES, CountryCurrencyOption } from "@/lib/countryCurrencies";
import { formatAmount } from "@/lib/formatAmount";
import type { ExpectedCurrency } from "@/lib/partyCurrency";
import { priceBelowCost } from "@/lib/repPrice";
import { CurrencyBanner, useCurrencyGuard } from "./CurrencyGuard";

interface Props {
  entry: LedgerEntry;
  currencyStore: CurrencyStore;
  /** True once any allocation record already touches this entry (as the shipment for a debit
   * entry, or as the payment for a credit one) - amount/currency then stay locked (everything
   * else remains editable) - now only a hint: since his Nov 3 2026 ask the amount and currency stay
   * editable and the caller redoes the links (paymentAllocationStore.ts `reallocationAfterEdit`). */
  hasAllocations: boolean;
  onUpsertCurrency: (input: UpsertCurrencyInput) => Currency;
  onClose: () => void;
  onSave: (patch: Partial<LedgerEntry>) => void;
  /** 💱 The device's rep / customer currency - another one is stopped by a window. */
  expectedCurrency?: ExpectedCurrency;
}

/**
 * Edits a previously-saved entry's own fields - same validation and field set as the "add
 * حركة" form in LedgerDialog (rate snapshot, Starlink cost with its country-search picker,
 * profit preview), just pre-filled and writing back via updateEntry instead of appending a new
 * entry. `kind` itself is never editable here - converting a shipment into a payment (or back)
 * would silently invalidate its allocations/cost/profit history, so that requires deleting and
 * re-adding instead.
 */
export function EditLedgerEntryDialog({ entry, currencyStore, hasAllocations, onUpsertCurrency, onClose, onSave, expectedCurrency }: Props) {
  const isDebit = entry.kind === "debit";
  const guard = useCurrencyGuard(expectedCurrency);

  // 🟠 A سيفا payment by أورانج / نيتا is edited in فرانك (×5) and saved back as سيفا (payCurrency.ts).
  const initialPay = isDebit ? { currency: entry.currency as PayCurrency, amount: entry.amount } : payFormOf(entry);
  const [currency, setCurrency] = useState<LedgerCurrency>(entry.currency);
  const [francPay, setFrancPay] = useState(initialPay.currency === "FRANC");
  const [amount, setAmount] = useState(String(initialPay.amount));
  const [date, setDate] = useState(entry.date);
  const [note, setNote] = useState(entry.note);
  const [email, setEmail] = useState(entry.email);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(entry.paymentMethod ?? "cash");
  const payCurrency: PayCurrency = !isDebit && francPay ? "FRANC" : currency;
  // An older payment keeps its own method listed (never changed by just opening it) - except a
  // فرانك app, which only belongs to فرانك.
  const keepMethod = initialPay.currency === "FRANC" ? undefined : entry.paymentMethod;
  const method = fitPayMethod(payCurrency, paymentMethod, keepMethod);

  const existingRate = isDebit ? entry.saleRate : entry.paymentRate;
  const [rateInput, setRateInput] = useState(
    existingRate ? String(existingRate.rateFromUsd) : entry.currency !== "USD" ? String(getCurrency(currencyStore, entry.currency)?.rateFromUsd ?? "") : "",
  );

  const [markD, setMarkD] = useState(entry.starlinkCost?.status === "pending");
  const [costCurrencyCode, setCostCurrencyCode] = useState(entry.starlinkCost?.currencyCode ?? "");
  // 💼 «السعر للمندوب» of this shipment - changes only when he edits it here, never by itself.
  const [repPriceInput, setRepPriceInput] = useState(entry.representativePriceUsd !== undefined ? String(entry.representativePriceUsd) : "");
  const [costAmount, setCostAmount] = useState(entry.starlinkCost?.amount !== undefined ? String(entry.starlinkCost.amount) : "");
  const [costRate, setCostRate] = useState(entry.starlinkCost?.rate ? String(entry.starlinkCost.rate.rateFromUsd) : "");
  const [costQuery, setCostQuery] = useState("");
  // Seeded from COUNTRY_CURRENCIES so the pre-selected chip shows a real name ("بيزو أرجنتيني")
  // instead of the bare code, for a cost currency that was picked but never explicitly registered
  // via "حفظ السعر في الإعدادات" (getCurrency below would otherwise find nothing for it either).
  const initialCostOption = entry.starlinkCost?.currencyCode
    ? COUNTRY_CURRENCIES.find((o) => o.code === entry.starlinkCost!.currencyCode)
    : undefined;
  const [costPendingName, setCostPendingName] = useState<string | undefined>(initialCostOption?.name);
  const [costPendingSymbol, setCostPendingSymbol] = useState<string | undefined>(initialCostOption?.symbol);

  const [formError, setFormError] = useState<string | null>(null);

  function selectCurrency(next: LedgerCurrency) {
    setCurrency(next);
    const known = getCurrency(currencyStore, next)?.rateFromUsd;
    setRateInput(known !== undefined ? String(known) : "");
  }

  function selectCostCurrency(option: CountryCurrencyOption) {
    setCostQuery("");
    setCostCurrencyCode(option.code);
    setCostPendingName(option.name);
    setCostPendingSymbol(option.symbol);
    const known = getCurrency(currencyStore, option.code)?.rateFromUsd;
    setCostRate(known !== undefined ? String(known) : "");
  }

  function changeCostCurrency() {
    setCostCurrencyCode("");
    setCostQuery("");
    setCostPendingName(undefined);
    setCostPendingSymbol(undefined);
  }

  const costQueryNormalized = costQuery.trim().toLowerCase();
  const costCountryMatches = COUNTRY_CURRENCIES.filter(
    (o) => o.country.includes(costQuery.trim()) || o.code.toLowerCase().includes(costQueryNormalized),
  );
  const selectedCostCurrency = getCurrency(currencyStore, costCurrencyCode);
  const selectedCostCurrencyName = selectedCostCurrency?.name ?? costPendingName ?? costCurrencyCode;

  const costIsUsd = costCurrencyCode === "USD";
  const parsedCostAmount = Number(costAmount);
  const parsedCostRate = Number(costRate);
  const costUsdValue =
    isDebit && Number.isFinite(parsedCostAmount) && parsedCostAmount > 0
      ? costIsUsd
        ? parsedCostAmount
        : Number.isFinite(parsedCostRate) && parsedCostRate > 0
          ? parsedCostAmount / parsedCostRate
          : undefined
      : undefined;

  const parsedSaleAmount = Number(amount);
  const parsedSaleRate = Number(rateInput);
  const saleUsdValue =
    isDebit && Number.isFinite(parsedSaleAmount) && parsedSaleAmount > 0
      ? currency === "USD"
        ? parsedSaleAmount
        : Number.isFinite(parsedSaleRate) && parsedSaleRate > 0
          ? parsedSaleAmount / parsedSaleRate
          : undefined
      : undefined;

  const mruRateKnown = getCurrency(currencyStore, "MRU")?.rateFromUsd;
  const sifaRateKnown = getCurrency(currencyStore, "SIFA")?.rateFromUsd;
  const costMruPreview = costUsdValue !== undefined && mruRateKnown !== undefined ? costUsdValue * mruRateKnown : undefined;
  const costSifaPreview = costUsdValue !== undefined && sifaRateKnown !== undefined ? costUsdValue * sifaRateKnown : undefined;

  const previewProfitUsd = costUsdValue !== undefined && saleUsdValue !== undefined ? saleUsdValue - costUsdValue : undefined;
  const previewProfitMru = previewProfitUsd !== undefined && mruRateKnown !== undefined ? previewProfitUsd * mruRateKnown : undefined;
  const previewProfitSifa = previewProfitUsd !== undefined && sifaRateKnown !== undefined ? previewProfitUsd * sifaRateKnown : undefined;

  function saveCostRateToSettings() {
    const rate = Number(costRate);
    if (!Number.isFinite(rate) || rate <= 0 || !costCurrencyCode) return;
    const existing = getCurrency(currencyStore, costCurrencyCode);
    onUpsertCurrency({
      code: costCurrencyCode,
      name: existing?.name ?? costPendingName ?? costCurrencyCode,
      symbol: existing?.symbol ?? costPendingSymbol ?? costCurrencyCode,
      rateFromUsd: rate,
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError("أدخل مبلغًا صحيحًا أكبر من صفر");
      return;
    }

    const stored = isDebit ? { currency, amount: parsedAmount } : toLedgerPayment(payCurrency, parsedAmount);
    const needsRate = currency !== "USD";
    const parsedRate = Number(rateInput);
    if (needsRate && (!Number.isFinite(parsedRate) || parsedRate <= 0)) {
      setFormError("أدخل سعر صرف صحيح أكبر من صفر لهذه العملة");
      return;
    }

    let starlinkCostPatch: StarlinkCost | undefined = entry.starlinkCost;
    // Recomputed fresh from the CURRENT registry rates, same as a deliberate settlement - this is
    // an explicit correction the operator is making now, never a silent background recompute.
    let profitCurrencyRates: { MRU?: number; SIFA?: number } | undefined = entry.profitCurrencyRates;
    if (isDebit && !costAmount.trim()) {
      // ⏭️ no cost typed (his Oct 30 2026 «تخطي بدون إضافة مبلغ»): waiting for Starlink's invoice, filled by a read.
      starlinkCostPatch = entry.starlinkCost?.awaitingBill ? entry.starlinkCost : awaitingCost(costCurrencyCode || undefined);
      profitCurrencyRates = undefined;
    } else if (isDebit) {
      if (!costCurrencyCode) {
        setFormError("اختر عملة دفع Starlink");
        return;
      }
      if (!Number.isFinite(parsedCostAmount) || parsedCostAmount <= 0) {
        setFormError("أدخل مبلغ تكلفة Starlink أكبر من صفر");
        return;
      }
      if (!costIsUsd && (!Number.isFinite(parsedCostRate) || parsedCostRate <= 0)) {
        setFormError("أدخل سعر صرف صحيح لعملة الدفع لـ Starlink");
        return;
      }
      if (!markD) {
        if (mruRateKnown === undefined) {
          setFormError("سعر الأوقية مقابل الدولار غير موجود في الإعدادات");
          return;
        }
        if (sifaRateKnown === undefined) {
          setFormError("سعر السيفا مقابل الدولار غير موجود في الإعدادات");
          return;
        }
      }

      const costRateSnapshot = costIsUsd ? undefined : { rateFromUsd: parsedCostRate, usdValue: costUsdValue! };
      starlinkCostPatch = markD
        ? { status: "pending", currencyCode: costCurrencyCode, amount: parsedCostAmount, rate: costRateSnapshot }
        : {
            status: "settled",
            currencyCode: costCurrencyCode,
            amount: parsedCostAmount,
            rate: costRateSnapshot,
            paidAt: entry.starlinkCost?.paidAt ?? date,
            note: entry.starlinkCost?.note,
          };
      profitCurrencyRates = markD ? undefined : { MRU: mruRateKnown, SIFA: sifaRateKnown };
    }
    setFormError(null);

    if (needsRate) {
      const existing = getCurrency(currencyStore, currency);
      onUpsertCurrency({
        code: currency,
        name: existing?.name ?? LEDGER_CURRENCY_LABELS[currency],
        symbol: existing?.symbol ?? currency,
        rateFromUsd: parsedRate,
      });
    }

    const rateSnapshot = needsRate ? { rateFromUsd: parsedRate, usdValue: stored.amount / parsedRate } : undefined;

    const changedCurrency = stored.currency !== entry.currency;
    const newRepPrice = entry.representativeId && isDebit && Number(repPriceInput) > 0 && Number.isFinite(Number(repPriceInput)) ? Number(repPriceInput) : undefined;
    if (priceBelowCost(newRepPrice, costUsdValue)) {
      if (!window.confirm(`⚠️ «السعر للمندوب» (${formatAmount(newRepPrice!)}$) أقل من التكلفة الحقيقية (${formatAmount(costUsdValue!)}$). ستكون «الضريبة» بالسالب. هل تريد الحفظ؟`)) return;
    }
    guard.ask(
      stored.currency,
      stored.amount,
      (confirmed) =>
        onSave({
          amount: stored.amount,
          currency: stored.currency,
          note,
          email,
          paymentMethod: entry.kind === "credit" ? method : undefined,
          date,
          saleRate: isDebit ? rateSnapshot : entry.saleRate,
          paymentRate: !isDebit ? rateSnapshot : entry.paymentRate,
          starlinkCost: starlinkCostPatch,
          representativePriceUsd: newRepPrice,
          profitCurrencyRates,
          currencyConfirmed: confirmed || (!changedCurrency && entry.currencyConfirmed) || undefined,
        }),
      (next) => {
        setFrancPay(false);
        selectCurrency(next);
      },
    );
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="account-dialog ledger-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-entry-title">
        <header className="dialog-header">
          <div>
            <h2 id="edit-entry-title">تعديل الحركة</h2>
            <p>{entry.kind === "debit" ? "عليه" : "له"} - {formatAmount(entry.amount)} {LEDGER_CURRENCY_LABELS[entry.currency]}</p>
          </div>
          <button className="dialog-close" type="button" onClick={onClose} aria-label="إغلاق">×</button>
        </header>

        <form className="ledger-entry-form" onSubmit={submit}>
          {hasAllocations && (
            <p className="ledger-cost-rate-hint form-wide" style={{ gridColumn: "1 / -1", margin: 0 }}>🔗 هذه الحركة مربوطة بدفعة/شحنة - إن غيّرت المبلغ أو العملة يُعاد ربطها تلقائيًا (الأقدم أولًا).</p>
          )}
          <>
              {isDebit ? (
                <select className="search-input" value={currency} onChange={(e) => selectCurrency(e.target.value as LedgerCurrency)}>
                  {LEDGER_CURRENCIES.map((c) => (
                    <option key={c} value={c}>{LEDGER_CURRENCY_LABELS[c]}</option>
                  ))}
                </select>
              ) : (
                <select
                  className="search-input"
                  value={payCurrency}
                  onChange={(e) => {
                    const next = e.target.value as PayCurrency;
                    setFrancPay(next === "FRANC");
                    selectCurrency(next === "FRANC" ? "SIFA" : next);
                  }}
                >
                  {PAY_CURRENCIES.map((c) => (
                    <option key={c} value={c}>{PAY_CURRENCY_LABELS[c]}</option>
                  ))}
                </select>
              )}
              <input
                className="search-input"
                type="text" inputMode="decimal"
                min="0"
                step="0.01"
                dir="ltr"
                placeholder={payCurrency === "FRANC" ? "المبلغ بالفرانك" : "المبلغ"}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              {payCurrency === "FRANC" && <FrancHint amount={amount} />}
          </>
          <DateInput
            className="search-input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {currency !== "USD" && (
            <label className="form-field">
              <span>سعر عملة {isDebit ? "البيع" : "الدفعة"} (1 USD = ؟ {currency})</span>
              <input
                className="search-input"
                type="text" inputMode="decimal"
                min="0"
                step="0.0001"
                dir="ltr"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
              />
            </label>
          )}
          {isDebit && (
            <div className="ledger-cost-section">
              <div className="ledger-cost-section-title">
                <strong>تكلفة اشتراك Starlink</strong>
                <span>أدخل تكلفة اشتراك Starlink بعملة الدفع للجهاز</span>
              </div>

              <div className="form-field form-wide">
                <span>عملة الدفع للجهاز</span>
                {costCurrencyCode ? (
                  <div className="client-picker-selected">
                    <span className="client-picker-selected-name">{selectedCostCurrencyName} ({costCurrencyCode})</span>
                    <button type="button" className="text-action" onClick={changeCostCurrency}>تغيير</button>
                  </div>
                ) : (
                  <div className="client-picker">
                    <input
                      className="search-input"
                      placeholder="ابحث عن الدولة"
                      value={costQuery}
                      onChange={(e) => setCostQuery(e.target.value)}
                    />
                    <div className="client-picker-list">
                      {costCountryMatches.length === 0 && <p className="client-picker-empty">لا توجد دولة مطابقة</p>}
                      {costCountryMatches.map((o) => (
                        <button key={o.country} type="button" className="client-picker-option" onClick={() => selectCostCurrency(o)}>
                          <span>{o.country}</span>
                          <span dir="ltr">{o.code}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="ledger-cost-row">
                <label className="form-field">
                  <span>المبلغ المدفوع لـ Starlink</span>
                  <input
                    className="search-input"
                    type="text" inputMode="decimal"
                    min="0"
                    step="0.01"
                    dir="ltr"
                    value={costAmount}
                    onChange={(e) => setCostAmount(e.target.value)}
                  />
                </label>
                {!costIsUsd && (
                  <label className="form-field">
                    <span>سعر العملة (1 USD = ؟ {costCurrencyCode || "عملة"})</span>
                    <input
                      className="search-input"
                      type="text" inputMode="decimal"
                      min="0"
                      step="0.0001"
                      dir="ltr"
                      value={costRate}
                      onChange={(e) => setCostRate(e.target.value)}
                    />
                  </label>
                )}
              </div>
              {!costIsUsd && costCurrencyCode && (
                <div className="ledger-cost-rate-hint">
                  <span>مأخوذ من الإعدادات - يمكن تعديله لهذه الحركة فقط</span>
                  <button type="button" className="text-action" onClick={saveCostRateToSettings}>حفظ السعر في الإعدادات</button>
                </div>
              )}

              {costUsdValue !== undefined && (
                <div className="ledger-cost-convert">
                  <div className="ledger-cost-convert-usd">
                    {!costIsUsd && <span dir="ltr">{formatAmount(parsedCostAmount)} {costCurrencyCode} ÷ {formatAmount(parsedCostRate)}</span>}
                    <strong dir="ltr">{formatAmount(costUsdValue)} USD</strong>
                  </div>
                  <div className="ledger-cost-convert-rows">
                    <span dir="ltr">{costMruPreview !== undefined ? `${formatAmount(costMruPreview)} أوقية` : "أوقية: — (سجّل سعر الأوقية في الإعدادات)"}</span>
                    <span dir="ltr">{costSifaPreview !== undefined ? `${formatAmount(costSifaPreview)} سيفا` : "سيفا: — (سجّل سعر السيفا في الإعدادات)"}</span>
                  </div>
                </div>
              )}

              {entry.representativeId && (
                <label className="ledger-rep-price" data-tour="rep-price">
                  <span>💼 السعر للمندوب <bdi dir="ltr">(USD)</bdi></span>
                  <input
                    className="search-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    dir="ltr"
                    value={repPriceInput}
                    onChange={(e) => setRepPriceInput(e.target.value)}
                    placeholder="فارغ = التكلفة الحقيقية"
                    aria-label="السعر للمندوب بالدولار"
                  />
                </label>
              )}

              <label className="ledger-d-toggle">
                <input type="checkbox" checked={markD} onChange={(e) => setMarkD(e.target.checked)} />
                D - تكلفة Starlink غير مسددة بعد
              </label>

              {markD ? (
                <div className="ledger-profit-section ledger-profit-pending">
                  <strong>ربح العملية</strong>
                  <span>الربح معلّق حتى تسديد تكلفة Starlink</span>
                </div>
              ) : previewProfitUsd !== undefined ? (
                <div className={`ledger-profit-section ${previewProfitUsd >= 0 ? "ledger-profit-positive" : "ledger-profit-negative"}`}>
                  <strong>{previewProfitUsd >= 0 ? "ربح العملية" : "خسارة العملية"}</strong>
                  <div className="ledger-cost-convert-rows">
                    <span dir="ltr">{previewProfitMru !== undefined ? `${formatAmount(previewProfitMru)} أوقية` : "أوقية: —"}</span>
                    <span dir="ltr">{previewProfitSifa !== undefined ? `${formatAmount(previewProfitSifa)} سيفا` : "سيفا: —"}</span>
                  </div>
                  <span className="ledger-profit-hint">المبلغ المستلم − تكلفة Starlink</span>
                </div>
              ) : (
                <div className="ledger-profit-section ledger-profit-pending">
                  <strong>ربح العملية</strong>
                  <span>أكمل بيانات المبلغ والتكلفة أعلاه لحساب الربح</span>
                </div>
              )}
            </div>
          )}
          {entry.kind === "credit" && (
            <select
              className="search-input ledger-payment-method-input"
              value={method}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              {payMethodsFor(payCurrency, keepMethod).map((m) => (
                <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
              ))}
            </select>
          )}
          <input
            className="search-input ledger-note-input"
            placeholder="ملاحظة (اختياري)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <input
            className="search-input ledger-email-input"
            dir="ltr"
            placeholder="البريد الإلكتروني (اختياري)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <CurrencyBanner expected={expectedCurrency} chosen={currency} amount={Number(amount) > 0 ? (isDebit ? Number(amount) : toLedgerPayment(payCurrency, Number(amount)).amount) : undefined} />
          {formError && <div className="account-card-alert ledger-form-error">{formError}</div>}
          <div className="dialog-actions form-wide">
            <button className="dialog-secondary" type="button" onClick={onClose}>إلغاء</button>
            <button className="dialog-primary" type="submit">حفظ التعديل</button>
          </div>
        </form>
        {guard.modal}
      </section>
    </div>
  );
}
