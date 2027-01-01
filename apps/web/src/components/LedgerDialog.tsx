"use client";

import { loadRepresentativeStore } from "@/lib/repStore";
import { ClientPicker } from "./ClientPicker";
import type { Client, CreateClientInput } from "@/lib/clientStore";
import { browserLinkStorage, loadOrigins } from "@/lib/deviceLink";
import { entryOrigin, type Origin } from "@/lib/teamActivity";
import { FrancHint } from "./FrancHint";
import { DateInput } from "./DateInput";
import type { RenewalPlan } from "@starnet/shared";
import { PdfButton } from "./PdfButton";
import { formatProfitMru } from "@/lib/profitMru";
import { useMruRate } from "@/lib/useMruRate";
import { balanceAfterPayment, buildPaymentReceipt, buildReceiptWhatsAppMessage } from "@/lib/receipt";
import { notifyPaymentTelegram } from "@/lib/telegram";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { resizeImageToDataUrl } from "@/lib/imageUtils";
import { deleteProof, getProof, listProofIds, putProof } from "@/lib/paymentProofStore";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { goesToRep, openRepChat, type MessageTarget } from "@/lib/repMessageTarget";
import {
  computeBalanceByCurrency,
  createLedgerEntry,
  isIncompletePaymentRateEntry,
  isLegacyShipmentEntry,
  isTravelFeeEntry,
  lastUsedCostCurrency,
  LEDGER_CURRENCIES,
  LEDGER_CURRENCY_LABELS,
  LedgerCurrency,
  LedgerEntry,
  LedgerEntryKind,
  loadLedgerStore,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  removeEntry,
  sortEntriesNewestFirst,
  StarlinkCost,
  updateEntry,
} from "@/lib/ledgerStore";
import { isMasrviMark } from "@/lib/masrviPage";
import { computeDeviceAccountingSummary, computeExpectedShipmentProfit, computeShipmentProfit, starlinkCostUsd } from "@/lib/accountingStore";
import { openDsNow } from "@/lib/renewals";
import { currentCardBalanceUsd } from "@/lib/starlinkDebt";
import { Currency, CurrencyStore, getCurrency, toUsd, UpsertCurrencyInput } from "@/lib/currencyStore";
import { parseSifaMruRate } from "@/lib/sifaMru";
import { mruQuoteFor } from "@/lib/partyNet";
import { dealsInFranc, francBeside, opMoney, opMoneyLine } from "@/lib/opMoney";
import { customerSifaRateForForm } from "@/lib/customerSifaRate";
import { CustomerSifaRateLine } from "./CustomerSifaRateLine";
import { moneyWritesConfirmed } from "@/lib/bigStorage";
import { COUNTRY_CURRENCIES, CountryCurrencyOption, countryFlag, COUNTRY_BY_ISO2 } from "@/lib/countryCurrencies";
import { starlinkCostDefaults } from "@/lib/starlinkCostDefaults";
import { priceBelowCost, shipmentTax } from "@/lib/repPrice";
import { formatAmount } from "@/lib/formatAmount";
import {
  allocatedFromPayment,
  AllocationPlanItem,
  computeShipmentPaymentStatus,
  createAllocation,
  paidTowardShipment,
  PaymentAllocation,
  planFifoAllocation,
  reallocationAfterEdit,
} from "@/lib/paymentAllocationStore";
import { StarlinkSettlementDialog } from "./StarlinkSettlementDialog";
import { AllocationDeviceOption, AllocationShipmentRow, PaymentAllocationDialog } from "./PaymentAllocationDialog";
import { LegacyEntryCompletionDialog } from "./LegacyEntryCompletionDialog";
import { PaymentRateCompletionDialog } from "./PaymentRateCompletionDialog";
import { EditLedgerEntryDialog } from "./EditLedgerEntryDialog";
import { confirmClosedMonthChange, ledgerEditMonthDates, ledgerEntryMonthDates } from "@/lib/monthClosing";
import { HelpHint } from "./HelpHint";
import { loadExpectedCurrency } from "@/lib/partyCurrencyData";
import { awaitingCost, parseBillAmount } from "@/lib/awaitingBill";
import { CurrencyBadge, CurrencyBanner, useCurrencyGuard } from "./CurrencyGuard";
import { isPlainAdjustment, ledgerAmountError, LEDGER_MODES, modeKind, noCost, showsCost, type LedgerMode, type LedgerTarget } from "@/lib/ledgerModes";
import { FRANC_PER_SIFA } from "@/lib/moneyAccounts";
import { fitPayMethod, isFrancMethod, methodLabel, PAY_CURRENCIES, PAY_CURRENCY_LABELS, payMethodsFor, toLedgerPayment, type PayCurrency } from "@/lib/payCurrency";
import { AuthorMark } from "./AuthorMark";

/** One other device linked to the same customer - siblings, never the account currently open in
 * this dialog. Lets a payment recorded here be allocated to a shipment on a DIFFERENT device
 * (rule 8: "إمكانية اختيار جهاز آخر يدويًا"), never automatically. */
export interface SiblingDevice {
  accountId: string;
  accountName: string;
  entries: LedgerEntry[];
}

interface Props {
  accountId: string;
  accountName: string;
  /** The device's own already-known email (AccountCard.tsx's identityEmail: expectedEmail ||
   * starlinkAccountEmail), if any - prefills a new entry's own email field so the operator isn't
   * forced to retype it every time; still a plain, freely-editable field, never locked to it. */
  accountEmail?: string;
  entries: LedgerEntry[];
  /** Every OTHER device belonging to the same customer, if any - empty when this account has no
   * client or the client has only this one device. */
  siblingDevices: SiblingDevice[];
  currencyStore: CurrencyStore;
  onUpsertCurrency: (input: UpsertCurrencyInput) => Currency;
  /** Every allocation in the whole store (paymentAllocationStore.ts's allStoredAllocations), not
   * just this device's own - a shipment here may have been paid via an allocation filed under a
   * different device (see SiblingDevice above), so payment status must always be computed against
   * the full picture, never a per-device slice. */
  allocations: PaymentAllocation[];
  /** Appends new allocation records under THIS device's own account key - always where they're
   * filed, regardless of which device's shipments they target (see paymentAllocationStore.ts's
   * allStoredAllocations doc comment). */
  onAddAllocations: (newAllocations: PaymentAllocation[]) => void;
  /** Removes every allocation touching one entry, wherever in the WHOLE store it's filed - used on
   * delete so a cross-device allocation never dangles (see removeAllocationsForEntryFromStore). */
  onRemoveEntryAllocations: (entryId: string) => void;
  onClose: () => void;
  onChange: (entries: LedgerEntry[]) => void;
  /** The device's current representative (account.representativeId) - locked onto every new
   * shipment so their share of its profit is tracked (see LedgerEntry.representativeId). */
  representative?: { id: string; commissionPercent: number; sharesLosses?: boolean; ratePlan?: { since: string; MRU?: number; SIFA?: number; base?: { MRU?: number; SIFA?: number } } };
  /** The device's fixed monthly price, if set - only prefills a new shipment's amounts. */
  renewalPlan?: RenewalPlan;
  /** The linked client, shown on payment receipts (سند قبض). */
  clientName?: string;
  clientPhone?: string;
  /** 🤝 A rep's customer: his receipts go to the rep's WhatsApp (lib/repMessageTarget.ts). */
  messageTarget?: MessageTarget;
  /** "credit" opens the form ready for a payment (له) - the home page's "دفعة من زبون". */
  initialKind?: LedgerEntryKind;
  /** 🎙️ The assistant's «دفعة 5000 من محمد»: the amount (and currency) already typed - still saved only by «حفظ». */
  initialAmount?: number;
  initialCurrency?: LedgerCurrency;
  /** 🧾 From a receipt checked on «كلاص»: how it was paid, and its transaction number (written on the payment). */
  initialMethod?: PaymentMethod;
  initialReceiptRef?: string;
  /** What Starlink sync read about this device - picks the Starlink cost's country/currency/amount. */
  starlinkInfo?: { serviceCountry?: string; currency?: string; balanceDue?: string };
  /** 🚫 This device has no customer (and isn't a rep's who keeps his customers): no «عليه» until one is linked (his
   * Oct 31 2026 rule - lib/ledgerModes.ts debtNeedsClient). */
  needsClient?: boolean;
  /** The customers to link it to, right here. */
  clients?: Client[];
  onLinkClient?: (clientId: string) => void;
  onCreateClient?: (input: CreateClientInput) => Client;
}

/** Builds one device's own allocation-dialog data: its eligible (same-currency, not-yet-fully-
 * paid) shipments plus a FIFO suggestion for `amount` - used for both a brand-new payment and an
 * existing one's "تخصيص الدفعة" (whose `amount` is just its own unallocated remainder). */
function buildDeviceOption(
  accountId: string,
  accountName: string,
  deviceEntries: LedgerEntry[],
  amount: number,
  currency: LedgerCurrency,
  allAllocations: PaymentAllocation[],
): AllocationDeviceOption {
  const shipments: AllocationShipmentRow[] = deviceEntries
    .filter((e) => e.kind === "debit" && e.currency === currency)
    .map((e) => ({ entry: e, remaining: e.amount - paidTowardShipment(allAllocations, e.id) }))
    .filter((row) => row.remaining > 0)
    .sort((a, b) => (a.entry.date !== b.entry.date ? (a.entry.date < b.entry.date ? -1 : 1) : (a.entry.createdAt < b.entry.createdAt ? -1 : 1)));
  const { plan } = planFifoAllocation(deviceEntries, allAllocations, amount, currency);
  return { accountId, accountName, shipments, initialPlan: plan };
}

function todayDateInputValue(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(amount: number, currency: LedgerCurrency): string {
  return `${formatAmount(amount)} ${LEDGER_CURRENCY_LABELS[currency]}`;
}

export function LedgerDialog({
  accountId,
  accountName,
  accountEmail,
  entries,
  siblingDevices,
  currencyStore,
  onUpsertCurrency,
  allocations,
  onAddAllocations,
  onRemoveEntryAllocations,
  onClose,
  onChange,
  representative,
  renewalPlan,
  clientName,
  clientPhone,
  messageTarget,
  initialKind = "debit",
  initialAmount,
  initialCurrency: prefilledCurrency,
  initialMethod,
  initialReceiptRef,
  starlinkInfo,
  needsClient = false,
  clients = [],
  onLinkClient,
  onCreateClient,
}: Props) {
  // 🔗 «سجّله <name>»: an operation another member of the link team added / changed.
  const [linkOrigins] = useState<Record<string, Origin>>(() => (typeof window === "undefined" ? {} : loadOrigins(browserLinkStorage())));
  // 🧾 Three tabs on top (lib/ledgerModes.ts, his Oct 29 2026 ask): 🛂 توثيق · ➕ إضافة · 💵 دفعة.
  const [mode, setMode] = useState<LedgerMode>(initialKind === "credit" ? "pay" : "add");
  const [addKind, setAddKind] = useState<LedgerEntryKind>("debit");
  const kind = modeKind(mode, addKind);
  // ➕ «مع تكلفة Starlink» (a renewal / service, profit counted) - off = a plain balance. 🛂 «له تكلفة».
  const [addWithCost, setAddWithCost] = useState(true);
  const [travelWithCost, setTravelWithCost] = useState(false);
  // His Oct 31 2026 choice: every record here is on the device (its customer's account shows it) - no «على الزبون».
  const effectiveTarget: LedgerTarget = "device";
  const blockedDebt = kind === "debit" && needsClient;
  const withCost = mode === "travel" ? travelWithCost : addWithCost;
  const costShown = showsCost(mode, kind, withCost, effectiveTarget);
  const plain = effectiveTarget === "device" && isPlainAdjustment(mode, kind, addWithCost);
  // أوقية (MRU) is the actual day-to-day currency this business sells in - USD is only the
  // internal reference currency, never what a new entry should default to.
  const planSaleCurrency =
    renewalPlan && LEDGER_CURRENCIES.includes(renewalPlan.saleCurrency as LedgerCurrency)
      ? (renewalPlan.saleCurrency as LedgerCurrency)
      : undefined;
  // 💱 His rep's / customer's currency (partyCurrency.ts): the default for a new entry, and another
  // one is stopped by a window before saving.
  const expectedCurrency = useMemo(() => loadExpectedCurrency({ accountId }), [accountId]);
  const guard = useCurrencyGuard(expectedCurrency);
  /** 💱 His account is in سيفا: سيفا is added to سيفا, no «1,000 سيفا = X أوقية» asked or locked (his Dec 31 2026 ask). */
  const sifaAccount = expectedCurrency?.currency === "SIFA";
  // The form opens in this currency - and its rate field opens with THIS currency's rate (his Oct 2026
  // report: a سيفا customer's form showed سيفا with the أوقية rate 430, so the profit was wrong until
  // he switched currencies back and forth).
  const initialCurrency: LedgerCurrency = prefilledCurrency ?? planSaleCurrency ?? expectedCurrency?.currency ?? "MRU";
  const [currency, setCurrency] = useState<LedgerCurrency>(initialCurrency);
  const startsFranc = initialKind === "credit" && initialCurrency === "SIFA" && isFrancMethod(initialMethod);
  const [receiptRef, setReceiptRef] = useState(initialReceiptRef ?? "");
  const [amount, setAmount] = useState(
    initialAmount && initialAmount > 0
      ? String(startsFranc ? initialAmount * FRANC_PER_SIFA : initialAmount)
      : renewalPlan && planSaleCurrency && initialKind === "debit"
        ? String(renewalPlan.saleAmount)
        : "",
  );
  const [note, setNote] = useState("");
  // Prefilled from the device's own already-known email when available - still a plain field the
  // operator can freely clear or change per entry, never locked to it.
  const [email, setEmail] = useState(accountEmail ?? "");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(initialMethod ?? "cash");
  // 🟠 «له» typed in فرانك (أورانج / نيتا) - stored as سيفا ÷5 (payCurrency.ts).
  const [francPay, setFrancPay] = useState(startsFranc);
  const [date, setDate] = useState(todayDateInputValue());
  const [formError, setFormError] = useState<string | null>(null);
  // 💰 The screen closes only once the money records are written (his Dec 12 2026 «تأكيد الكتابة قبل إغلاق الشاشة»).
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);

  // Only relevant while kind === "debit" - a shipment charge, never a plain payment.
  const [markD, setMarkD] = useState(true);
  // 🤝 «حصة المندوب من هذا الشحن» (his Nov 17 2026 ask): off = this shipment gives the device's rep no share (0 %)
  const [repShare, setRepShare] = useState(true);
  // 💳 Paid now from the KAST card (his Nov 1 2026 ask «أضف مكان دفع هنا… يدفع من هنا تلقائيًا»): the cost is
  // settled at once and the card's balance goes down by it (listCardPayments reads paidVia "card").
  const [payFromCard, setPayFromCard] = useState(false);
  const cardBalanceUsd = useMemo(() => currentCardBalanceUsd(loadLedgerStore()), []);
  // ⏳ «الفاتورة لم تنزل بعد» (lib/awaitingBill.ts): the customer's price now, D filled from the invoice later.
  const billIsZero = starlinkInfo?.balanceDue !== undefined && !(parseBillAmount(starlinkInfo.balanceDue) > 0);
  const [awaitBill, setAwaitBill] = useState(false);
  // The locked rate snapshot input, shared by both directions: a "debit" entry locks it as
  // saleRate, a "credit" entry as paymentRate (rule XIII's "cash actually collected" in USD).
  // Starts empty (not e.g. "1") whenever the currency's rate isn't already known, so a forgotten
  // rate blocks submission instead of silently defaulting to a wrong one - pre-filled here for the
  // default MRU currency above, same as selectCurrency does when switching currencies later.
  const [rateInput, setRateInput] = useState(() => {
    const known = initialCurrency === "USD" ? 1 : getCurrency(currencyStore, initialCurrency)?.rateFromUsd;
    return known !== undefined ? String(known) : "";
  });
  // 💱 «سعر 1000 سيفا بالأوقية» (optional, Dec 2026): locked on this SIFA entry, so the card counts it in أوقية (sifaMru.ts).
  // 💱 «1,000 سيفا = X أوقية» of the customers (customerSifaRate.ts): opens with their own rate (the registry's
  // once, before they have one), free to change, locked on the operation.
  const defaultSifaInput = () => {
    const quote = mruQuoteFor("SIFA", getCurrency(currencyStore, "SIFA")?.rateFromUsd, getCurrency(currencyStore, "MRU")?.rateFromUsd);
    const rate = customerSifaRateForForm(quote?.mru);
    return rate !== undefined ? String(rate) : "";
  };
  const [sifaMruInput, setSifaMruInput] = useState(defaultSifaInput);

  // Starlink's own cost for this shipment, captured right here instead of a later separate step
  // (see StarlinkCost) - defaults to whatever currency this device last used, same convenience as
  // the settlement dialogs below.
  // The device's own country/currency/amount as Starlink reports them come first (see
  // starlinkCostDefaults), then the monthly price, then whatever this device last used.
  const [costDefaults] = useState(() =>
    starlinkCostDefaults({
      serviceCountry: starlinkInfo?.serviceCountry,
      billingCurrency: starlinkInfo?.currency,
      balanceDue: starlinkInfo?.balanceDue,
      renewalPlan,
      lastUsedCurrency: lastUsedCostCurrency(entries),
    }),
  );
  const [costCurrencyCode, setCostCurrencyCode] = useState(costDefaults.currencyCode);
  const [costAmount, setCostAmount] = useState(costDefaults.amount !== undefined ? String(costDefaults.amount) : "");
  // 💼 «السعر للمندوب» - per shipment only, USD. Empty = his cost is the real cost (as before).
  const [repPriceInput, setRepPriceInput] = useState("");
  const [costRate, setCostRate] = useState(() => {
    const known = costDefaults.currencyCode ? getCurrency(currencyStore, costDefaults.currencyCode)?.rateFromUsd : undefined;
    return known !== undefined ? String(known) : "";
  });
  // The country shown next to the cost currency - the device's own one, or the one picked below.
  const [costCountry, setCostCountry] = useState<CountryCurrencyOption | undefined>(costDefaults.country);
  const [costAutoDetected, setCostAutoDetected] = useState(costDefaults.detected);
  const [costQuery, setCostQuery] = useState("");
  // The picked-but-not-yet-registered country's own name/symbol (see selectCostCurrency) - only
  // needed as a fallback for display/for "حفظ السعر في الإعدادات" until that button (or nothing)
  // actually adds this currency to the shared registry.
  const [costPendingName, setCostPendingName] = useState<string | undefined>(costDefaults.country?.name);
  const [costPendingSymbol, setCostPendingSymbol] = useState<string | undefined>(costDefaults.country?.symbol);

  const [settlingEntry, setSettlingEntry] = useState<LedgerEntry | null>(null);
  // 🔄 «هل هذا تجديد؟» before an «عليه» is saved (renewals.ts - his choice «سؤال قبل الحفظ»).
  const [renewalAsk, setRenewalAsk] = useState<((renewal: boolean) => void) | null>(null);
  const [pendingPayment, setPendingPayment] = useState<LedgerEntry | null>(null);
  // صورة إثبات الدفع: picked with the new payment, saved (IndexedDB) once the payment is.
  const [proofDraft, setProofDraft] = useState<string | null>(null);
  const [proofIds, setProofIds] = useState<Set<string>>(new Set());
  const [viewingProof, setViewingProof] = useState<{ entry: LedgerEntry; dataUrl?: string } | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  // The payment just saved - offers its receipt (WhatsApp / PDF) right away.
  const [justPaid, setJustPaid] = useState<LedgerEntry | null>(null);
  useEffect(() => {
    let cancelled = false;
    void listProofIds().then((ids) => {
      if (!cancelled) setProofIds(new Set(ids));
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [completingEntry, setCompletingEntry] = useState<LedgerEntry | null>(null);
  const [completingPayment, setCompletingPayment] = useState<LedgerEntry | null>(null);
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);
  // An already-saved payment being (re)allocated via "تخصيص الدفعة" - only its own unallocated
  // remainder is proposed, existing allocation records for it are never touched here.
  const [allocatingPayment, setAllocatingPayment] = useState<LedgerEntry | null>(null);

  /** Every device this payment could be allocated into - this one first, then any sibling. */
  function devicesForAllocation(amount: number, currency: LedgerCurrency): AllocationDeviceOption[] {
    return [
      buildDeviceOption(accountId, accountName, entries, amount, currency, allocations),
      ...siblingDevices.map((d) => buildDeviceOption(d.accountId, d.accountName, d.entries, amount, currency, allocations)),
    ];
  }

  const balances = computeBalanceByCurrency(entries);
  const sorted = sortEntriesNewestFirst(entries);
  const balanceRows = LEDGER_CURRENCIES.map((c) => ({ currency: c, balance: balances[c] })).filter(
    (row) => row.balance !== undefined,
  );

  // Extra informational total (rule 4's "الإجمالي بالدولار") using currencyStore's CURRENT rates -
  // never shown when any currency present has no known rate, so it's never silently partial. This
  // never replaces the per-currency rows above, which stay the authoritative balance display.
  const usdTotal = balanceRows.reduce((sum, { currency: c, balance }) => {
    const rate = c === "USD" ? 1 : getCurrency(currencyStore, c)?.rateFromUsd;
    return rate === undefined ? sum : sum + toUsd(balance!, rate);
  }, 0);
  const usdTotalKnown = balanceRows.every(({ currency: c }) => c === "USD" || getCurrency(currencyStore, c)?.rateFromUsd !== undefined);

  // Separate from balances/usdTotal above and from any shipment's own profit (which stays pending
  // under D until Starlink is settled) - accountingStore.ts's own rule XIII: cash actually
  // collected from this device's customer, minus only what's actually been paid to Starlink.
  const accountingSummary = computeDeviceAccountingSummary(entries);

  const payCurrency: PayCurrency = kind === "credit" && francPay ? "FRANC" : currency;
  const method = fitPayMethod(payCurrency, paymentMethod);

  function selectCurrency(next: LedgerCurrency) {
    setCurrency(next);
    // Empty (not a guessed default like 1) whenever this currency's rate isn't already known -
    // forces an explicit entry instead of silently locking in a wrong rate.
    const known = getCurrency(currencyStore, next)?.rateFromUsd;
    setRateInput(known !== undefined ? String(known) : "");
  }

  // Picking any country registers nothing by itself (same as the /currencies page's own add
  // form) - just fills the code/rate fields. It only actually joins the shared registry via
  // "حفظ السعر في الإعدادات" below, or implicitly once this entry itself is saved.
  function selectCostCurrency(option: CountryCurrencyOption) {
    setCostQuery("");
    setCostCurrencyCode(option.code);
    setCostCountry(option);
    setCostAutoDetected(false);
    setCostPendingName(option.name);
    setCostPendingSymbol(option.symbol);
    const known = getCurrency(currencyStore, option.code)?.rateFromUsd;
    setCostRate(known !== undefined ? String(known) : "");
  }

  function changeCostCurrency() {
    setCostCurrencyCode("");
    setCostCountry(undefined);
    setCostQuery("");
    setCostPendingName(undefined);
    setCostPendingSymbol(undefined);
  }

  // Same source and search behavior as the /currencies page's own "إضافة عملة جديدة" - every
  // country (USD included, since Starlink is a perfectly normal currency to pay it in directly),
  // searchable by country name or currency code.
  const costQueryNormalized = costQuery.trim().toLowerCase();
  const costCountryMatches = COUNTRY_CURRENCIES.filter(
    (o) => o.country.includes(costQuery.trim()) || o.code.toLowerCase().includes(costQueryNormalized),
  );
  const selectedCostCurrency = getCurrency(currencyStore, costCurrencyCode);
  const selectedCostCurrencyName = selectedCostCurrency?.name ?? costPendingName ?? costCurrencyCode;
  const costRateKnown = costCurrencyCode === "USD" || selectedCostCurrency?.rateFromUsd !== undefined;
  const costCountryIso2 = costCountry
    ? Object.keys(COUNTRY_BY_ISO2).find((k) => COUNTRY_BY_ISO2[k] === costCountry.country)
    : undefined;

  // Deliberately NOT run automatically on submit (unlike the sale/payment rate above) - the cost
  // rate typed here is scoped to THIS transaction only, per the operator's own explicit request;
  // only this dedicated action pushes it into the shared registry.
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

  // Live preview, recomputed every render from the raw string inputs above - never stored state,
  // so it can never drift out of sync with what's actually about to be saved. undefined at any
  // stage (unfilled/invalid input, or MRU/SIFA not yet registered) just means "not shown yet",
  // never a guessed placeholder number.
  const isDebitForm = kind === "debit" && costShown;
  const costIsUsd = costCurrencyCode === "USD";
  const parsedCostAmount = Number(costAmount);
  const parsedCostRate = Number(costRate);
  const costUsdValue =
    isDebitForm && Number.isFinite(parsedCostAmount) && parsedCostAmount > 0
      ? costIsUsd
        ? parsedCostAmount
        : Number.isFinite(parsedCostRate) && parsedCostRate > 0
          ? parsedCostAmount / parsedCostRate
          : undefined
      : undefined;

  const parsedSaleAmount = Number(amount);
  const parsedSaleRate = Number(rateInput);
  const saleUsdValue =
    isDebitForm && amount.trim() !== "" && Number.isFinite(parsedSaleAmount) && parsedSaleAmount >= 0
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
  const parsedRepPrice = Number(repPriceInput);
  const repPriceUsd =
    kind === "debit" && representative && repShare && repPriceInput.trim() !== "" && Number.isFinite(parsedRepPrice) && parsedRepPrice > 0 ? parsedRepPrice : undefined;
  // his share is on (sale − his price); the difference with the real cost is my 🧾 tax (100%, mine alone)
  const previewRepProfitUsd =
    repPriceUsd !== undefined && saleUsdValue !== undefined ? saleUsdValue - repPriceUsd : previewProfitUsd;
  const previewTaxUsd = repPriceUsd !== undefined && costUsdValue !== undefined ? repPriceUsd - costUsdValue : undefined;
  const previewProfitMru = previewProfitUsd !== undefined && mruRateKnown !== undefined ? previewProfitUsd * mruRateKnown : undefined;
  const previewProfitSifa = previewProfitUsd !== undefined && sifaRateKnown !== undefined ? previewProfitUsd * sifaRateKnown : undefined;

  async function closeConfirmed() {
    if (closing) return;
    setClosing(true);
    setCloseError(null);
    const ok = await moneyWritesConfirmed();
    setClosing(false);
    if (!ok) {
      setCloseError("⚠️ لم يُؤكَّد حفظ العملية بعد. انتظر قليلًا ثم اضغط «تم» مرة أخرى، ولا تغلق التطبيق.");
      return;
    }
    onClose();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedAmount = Number(amount);
    const amountError = ledgerAmountError(amount, kind, costShown);
    if (amountError) {
      setFormError(amountError);
      return;
    }

    const stored = kind === "credit" ? toLedgerPayment(payCurrency, parsedAmount) : { currency, amount: parsedAmount };
    if (blockedDebt) {
      setFormError("هذا الجهاز بلا زبون - اربطه بزبون أولًا (في الأعلى)، ثم سجّل الدين");
      return;
    }
    const needsRate = currency !== "USD";
    const parsedRate = Number(rateInput);
    if (needsRate && (!Number.isFinite(parsedRate) || parsedRate <= 0)) {
      setFormError("أدخل سعر صرف صحيح أكبر من صفر لهذه العملة");
      return;
    }
    const sifaMru = currency === "SIFA" && !sifaAccount ? parseSifaMruRate(sifaMruInput.replace(/,/g, "")) : { ok: true as const, value: undefined };
    if (!sifaMru.ok) {
      setFormError(sifaMru.message);
      return;
    }

    let starlinkCostInput: StarlinkCost | undefined;
    let profitCurrencyRates: { MRU?: number; SIFA?: number } | undefined;
    if (kind === "debit" && mode === "travel" && !costShown) {
      // 🛂 no cost: the whole price is profit, counted today.
      starlinkCostInput = noCost(date);
      profitCurrencyRates = { MRU: mruRateKnown, SIFA: sifaRateKnown };
    } else if (kind === "debit" && !costShown) {
      starlinkCostInput = undefined; // ➕ a plain balance
    } else if (kind === "debit" && (awaitBill || !costAmount.trim())) {
      // ⏭️ His Oct 30 2026 ask «اجعله يمكن تخطي بدون إضافة مبلغ في كل مكان»: no cost typed = «⏳ الفاتورة لم تنزل
      // بعد» - an empty D, filled from Starlink's invoice by the next read.
      starlinkCostInput = awaitingCost(costCurrencyCode || starlinkInfo?.currency);
    } else if (kind === "debit") {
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
      starlinkCostInput = markD
        ? { status: "pending", currencyCode: costCurrencyCode, amount: parsedCostAmount, rate: costRateSnapshot }
        : { status: "settled", currencyCode: costCurrencyCode, amount: parsedCostAmount, rate: costRateSnapshot, paidAt: date, ...(payFromCard ? { paidVia: "card" as const } : {}) };
      profitCurrencyRates = markD ? undefined : { MRU: mruRateKnown, SIFA: sifaRateKnown };
    }
    // 💼 price for the rep lower than the real cost → warn before saving (his point 7)
    if (priceBelowCost(repPriceUsd, costUsdValue)) {
      if (!window.confirm(`⚠️ «السعر للمندوب» (${formatAmount(repPriceUsd!)}$) أقل من التكلفة الحقيقية (${formatAmount(costUsdValue!)}$). ستكون «الضريبة» بالسالب. هل تريد الحفظ؟`)) return;
    }
    // 🔄 «هل هذا تجديد؟» only for a charge with a Starlink cost (➕ إضافة) - a 🛂 توثيق / plain balance is never one.
    const asksRenewal = kind === "debit" && mode === "add" && costShown;
    guard.ask(stored.currency, stored.amount, (confirmed) => (asksRenewal ? setRenewalAsk(() => (renewal: boolean) => finishSubmit(confirmed, renewal)) : finishSubmit(confirmed, kind === "debit" ? false : undefined)), (next) => {
      setFrancPay(false);
      selectCurrency(next);
    });

    function finishSubmit(currencyConfirmed: boolean, renewal?: boolean) {
      if (!confirmClosedMonthChange([date])) return;
      setFormError(null);

      if (needsRate) {
        // Keeps the registry's "last used" rate for this currency current (rule VI) - the entry's
        // own saleRate/paymentRate below is a separate, permanently locked snapshot, never
        // re-derived from this.
        const existing = getCurrency(currencyStore, currency);
        onUpsertCurrency({
          code: currency,
          name: existing?.name ?? LEDGER_CURRENCY_LABELS[currency],
          symbol: existing?.symbol ?? currency,
          rateFromUsd: parsedRate,
        });
      }

      const rateSnapshot = needsRate ? { rateFromUsd: parsedRate, usdValue: stored.amount / parsedRate } : undefined;
      const entry = createLedgerEntry({
        kind,
        amount: stored.amount,
        currency: stored.currency,
        note: mode === "travel" && !note.trim() ? "🛂 توثيق" : note,
        email,
        paymentMethod: kind === "credit" && !plain ? method : undefined,
        date,
        saleRate: kind === "debit" ? rateSnapshot : undefined,
        paymentRate: kind === "credit" && !plain ? rateSnapshot : undefined,
        starlinkCost: starlinkCostInput,
        profitCurrencyRates,
        representative: representative && kind === "debit" && !repShare ? { ...representative, commissionPercent: 0, sharesLosses: false } : representative,
        representativePriceUsd: starlinkCostInput?.status === "pending" || starlinkCostInput?.status === "settled" ? repPriceUsd : undefined,
      });
      if (currencyConfirmed) entry.currencyConfirmed = true;
      if (renewal !== undefined) entry.renewal = renewal;
      if (plain) {
        entry.adjustment = true;
        delete entry.starlinkCost;
      }
      if (mode === "travel") entry.purpose = "travel";
      if (receiptRef && kind === "credit" && !plain) entry.receiptRef = receiptRef;
      if (sifaMru.ok && sifaMru.value !== undefined) entry.sifaMruPer1000 = sifaMru.value;

      setAmount("");
      setNote("");
      setSifaMruInput(defaultSifaInput());
      setEmail(accountEmail ?? "");
      setMarkD(false);
      setRepShare(true);
      setRepPriceInput("");
      setPayFromCard(false);
      setCostAmount("");
      setAwaitBill(false);

      if (kind === "credit" && !plain) {
        // A payment is never added directly - it first goes through the allocation dialog below
        // (rule 3: "يعرض النظام الشحنة التي ستُخصص لها الدفعة قبل الحفظ"), which is what actually
        // adds it (along with whatever allocation records the operator confirms).
        setPendingPayment(entry);
        return;
      }

      onChange([...entries, entry]);
    }
  }

  function deleteEntry(entryId: string) {
    const target = entries.find((e) => e.id === entryId);
    if (target && !confirmClosedMonthChange(ledgerEntryMonthDates(target))) return;
    if (!window.confirm("هل تريد حذف هذه الحركة؟ لا يمكن التراجع عن هذا الإجراء.")) return;
    onChange(removeEntry(entries, entryId));
    onRemoveEntryAllocations(entryId);
    if (proofIds.has(entryId)) {
      void deleteProof(entryId);
      setProofIds((ids) => new Set([...ids].filter((id) => id !== entryId)));
    }
    if (justPaid?.id === entryId) setJustPaid(null);
  }

  /** Photos are shrunk to a readable size (long side 1280px) before saving. */
  async function readProofFile(event: ChangeEvent<HTMLInputElement>): Promise<string | null> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return null;
    try {
      setProofError(null);
      return await resizeImageToDataUrl(file, 1280, 0.72);
    } catch {
      setProofError("تعذرت قراءة الصورة - جرّب صورة أخرى");
      return null;
    }
  }

  async function saveProof(entryId: string, dataUrl: string): Promise<boolean> {
    const ok = await putProof(entryId, dataUrl);
    if (ok) setProofIds((ids) => new Set([...ids, entryId]));
    else setProofError("تعذر حفظ الصورة على الهاتف");
    return ok;
  }

  async function openProof(entry: LedgerEntry) {
    setProofError(null);
    setViewingProof({ entry, dataUrl: proofIds.has(entry.id) ? await getProof(entry.id) : undefined });
  }

  /** 🤝 A rep's customer: asks «إلى المندوب / إلى الزبون نفسه» (his Dec 19 2026 change); nothing is sent before he picks. */
  function sendReceipt(payment: LedgerEntry) {
    const message = buildReceiptWhatsAppMessage({ payment, entries: [...entries.filter((e) => e.id !== payment.id), payment], deviceName: accountName, clientName });
    if (messageTarget && openRepChat(messageTarget, message, { customerPhone: clientPhone })) return;
    window.open(buildWhatsAppLink(clientPhone, message) ?? `https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }
  const toRep = messageTarget && goesToRep(messageTarget) ? messageTarget : null;

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) void closeConfirmed();
    }}>
      <section className="account-dialog ledger-dialog" role="dialog" aria-modal="true" aria-labelledby="ledger-dialog-title">
        <header className="dialog-header">
          <div>
            <h2 id="ledger-dialog-title">حساب الزبون - {accountName}</h2>
            <p>سجل محلي لما يدين به الزبون لك أو له من رصيد - منفصل عن الرصيد المستحق لـ Starlink</p>
          </div>
          <button className="dialog-close" type="button" onClick={() => void closeConfirmed()} aria-label="إغلاق">×</button>
        </header>

        <HelpHint
          title="كشف الحساب"
          steps={[
            "اختر 'عليه' لتسجيل شحنة/مبلغ جديد على الزبون، أو 'له' لتسجيل دفعة استلمتها منه.",
            "عند تسجيل شحنة، أدخل تكلفة Starlink الحقيقية ليُحسب الربح تلقائيًا - أو فعّل 'D' إن لم تُسدَّد بعد.",
            "الدفعة (له) تُخصَّص تلقائيًا لأقدم شحنة غير مدفوعة، ويمكنك تغيير الجهاز أو الشحنة يدويًا قبل الحفظ.",
            "«🛂 توثيق»: مبلغ التوثيق على الزبون، بتكلفة (مثل Starlink) أو بدونها - ويُحسب ربحه. «➕ إضافة»: له أو عليه، مع تكلفة Starlink أو رصيد فقط. «على الزبون» يسجّلها في حساب الزبون نفسه.",
            "«النقد المحصّل فعليًا» رقم منفصل عن الربح - يظهر فور استلام دفعة، حتى لو كانت الشحنة D.",
          ]}
        />

        <div className="ledger-balance-rows">
          {balanceRows.length === 0 ? (
            <div className="ledger-balance-row">
              <span>الرصيد الحالي</span>
              <span className="badge badge-green">لا يوجد مستحق</span>
            </div>
          ) : (
            balanceRows.map(({ currency: c, balance }) => (
              <div className="ledger-balance-row" key={c}>
                <span>الرصيد ({LEDGER_CURRENCY_LABELS[c]})</span>
                {balance! > 0 ? (
                  <span className="badge badge-red">عليه {formatMoney(balance!, c)}{c === "SIFA" && dealsInFranc(entries) ? ` ${francBeside(balance!)}` : ""}</span>
                ) : (
                  <span className="badge badge-green">له {formatMoney(-balance!, c)}{c === "SIFA" && dealsInFranc(entries) ? ` ${francBeside(-balance!)}` : ""}</span>
                )}
              </div>
            ))
          )}
          {balanceRows.length > 1 && usdTotalKnown && (
            <div className="ledger-balance-row ledger-balance-usd-total">
              <span>الإجمالي بالدولار</span>
              <span dir="ltr">{usdTotal >= 0 ? `عليه ${formatAmount(usdTotal)} USD` : `له ${formatAmount(-usdTotal)} USD`}</span>
            </div>
          )}
          {accountingSummary.shipmentCount > 0 && (
            <div className="ledger-balance-row ledger-balance-cash-collected">
              <span>النقد المحصّل فعليًا (بعد خصم المدفوع لـ Starlink)</span>
              <span dir="ltr">{formatAmount(accountingSummary.cashFlowUsd)} USD</span>
            </div>
          )}
        </div>

        <form className="ledger-entry-form" onSubmit={submit}>
          <div className="ledger-modes" role="tablist" aria-label="نوع العملية">
            {LEDGER_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                className={`ledger-mode${mode === m.id ? " is-active" : ""}`}
                onClick={() => {
                  setMode(m.id);
                  setFormError(null);
                }}
              >
                <span aria-hidden="true">{m.icon}</span>
                <strong>{m.label}</strong>
              </button>
            ))}
          </div>
          <p className="ledger-mode-hint">{LEDGER_MODES.find((m) => m.id === mode)?.hint}</p>
          {blockedDebt && (
            <div className="ledger-needs-client" data-tour="ledger-needs-client">
              <p className="account-card-alert">🚫 هذا الجهاز بلا زبون - الدين يُسجَّل على زبون. اختر زبونه أو أضفه:</p>
              {onLinkClient && onCreateClient && <ClientPicker clients={clients} onSelect={(id) => id && onLinkClient(id)} onCreateClient={onCreateClient} />}
            </div>
          )}
          {mode === "add" && (
            <select className="search-input" value={addKind} onChange={(e) => setAddKind(e.target.value as LedgerEntryKind)} aria-label="له أو عليه">
              <option value="debit">عليه</option>
              <option value="credit">له</option>
            </select>
          )}
          {kind === "credit" ? (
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
          ) : (
            <select className="search-input" value={currency} onChange={(e) => selectCurrency(e.target.value as LedgerCurrency)}>
              {LEDGER_CURRENCIES.map((c) => (
                <option key={c} value={c}>{LEDGER_CURRENCY_LABELS[c]}</option>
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
          <CurrencyBanner expected={expectedCurrency} chosen={currency} amount={Number(amount) > 0 ? (kind === "credit" ? toLedgerPayment(payCurrency, Number(amount)).amount : Number(amount)) : undefined} />
          <DateInput
            className="search-input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {currency !== "USD" && effectiveTarget === "device" && (
            <label className="form-field">
              <span>سعر عملة {kind === "debit" ? "البيع" : "الدفعة"} (1 USD = ؟ {currency})</span>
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
          {currency === "SIFA" && !sifaAccount && effectiveTarget === "device" && <CustomerSifaRateLine value={sifaMruInput} onChange={setSifaMruInput} />}
          {kind === "debit" && mode !== "pay" && effectiveTarget === "device" && (
            <label className="ledger-d-toggle ledger-with-cost">
              <input
                type="checkbox"
                checked={withCost}
                onChange={(e) => (mode === "travel" ? setTravelWithCost(e.target.checked) : setAddWithCost(e.target.checked))}
              />
              {mode === "travel" ? "له تكلفة (مثل تكلفة Starlink)" : "مع تكلفة Starlink (شحن / خدمة - يُحسب ربحه)"}
            </label>
          )}
          {kind === "debit" && mode === "travel" && !costShown && effectiveTarget === "device" && <p className="settings-hint">🛂 بلا تكلفة: المبلغ كله ربح.</p>}
          {plain && <p className="settings-hint">➕ رصيد فقط: يدخل في حساب الجهاز - لا تجديد ولا D ولا ربح{kind === "credit" ? "، ولا يدخل الكاش" : ""}.</p>}
          {costShown && (
            <div className="ledger-cost-section">
              <div className="ledger-cost-section-title">
                <strong>تكلفة اشتراك Starlink</strong>
                <span>أدخل تكلفة اشتراك Starlink بعملة الدفع للجهاز</span>
              </div>

              <label className={`ledger-await-bill${awaitBill ? " is-on" : ""}${billIsZero ? " is-suggested" : ""}`}>
                <input type="checkbox" checked={awaitBill} onChange={(e) => setAwaitBill(e.target.checked)} />
                <span>
                  <strong>⏳ الفاتورة لم تنزل بعد</strong>
                  <small>
                    {awaitBill
                      ? "يُسجَّل سعر الزبون الآن، ويُملأ D وحده من فاتورة Starlink حين تنزل - يُفحص الجهاز في الخلفية بعد 30 دقيقة، ثم ساعة، ثم ساعتين، ثم 6 ساعات، ثم 12 ساعة."
                      : billIsZero
                        ? "فاتورة Starlink الآن 0 - إن فعّلت خدمة جديدة للتو، اختر هذا واكتب سعر الزبون فقط."
                        : "لخدمة فُعّلت للتو ولم تظهر فاتورتها في Starlink."}
                  </small>
                </span>
              </label>

              <div className="form-field form-wide">
                <span>عملة الدفع للجهاز</span>
                {costCurrencyCode ? (
                  <>
                    <div className="client-picker-selected">
                      <span className="client-picker-selected-name">
                        {costCountry && (
                          <>
                            {countryFlag(costCountryIso2)} {costCountry.country} ·{" "}
                          </>
                        )}
                        {selectedCostCurrencyName} ({costCurrencyCode})
                      </span>
                      <button type="button" className="text-action" onClick={changeCostCurrency}>تغيير</button>
                    </div>
                    {costAutoDetected && <span className="ledger-cost-auto">✓ تم التعرف عليها تلقائياً من Starlink</span>}
                  </>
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
                          <span dir="ltr">
                            {o.code}
                            {getCurrency(currencyStore, o.code) && o.code !== "USD" ? ` · ${formatAmount(getCurrency(currencyStore, o.code)!.rateFromUsd)}` : ""}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {!awaitBill && (
              <>
              <div className="ledger-cost-row">
                <label className="form-field ledger-cost-field ledger-cost-field-amount">
                  <span>💳 المبلغ {costCurrencyCode ? <bdi dir="ltr">({costCurrencyCode})</bdi> : ""}</span>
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
                  <label className="form-field ledger-cost-field ledger-cost-field-rate">
                    <span>💱 سعر <bdi dir="ltr">1 USD</bdi></span>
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
                <div className={`ledger-cost-rate-hint${costRateKnown ? "" : " is-missing"}`}>
                  <span>
                    {costRateKnown
                      ? "السعر من الإعدادات - تعديله هنا لهذه الحركة فقط"
                      : `⚠️ لم يُحدَّد سعر ${selectedCostCurrencyName} بعد - أدخل السعر ثم احفظه`}
                  </span>
                  <button type="button" className="ledger-cost-save-rate" onClick={saveCostRateToSettings}>
                    💾 {costRateKnown ? "حفظ في الإعدادات" : "حفظ السعر"}
                  </button>
                </div>
              )}

              {!costAmount.trim() && <p className="settings-hint">⏭️ تتركه فارغًا؟ يُحفظ «⏳ بانتظار الفاتورة» ويُملأ D من فاتورة Starlink في المزامنة.</p>}
              {costUsdValue !== undefined && (
                <div className="ledger-cost-convert">
                  <div className="ledger-cost-convert-usd">
                    {!costIsUsd && <span dir="ltr">{formatAmount(parsedCostAmount)} {costCurrencyCode} ÷ {formatAmount(parsedCostRate)}</span>}
                    <strong dir="ltr">{formatAmount(costUsdValue)} USD</strong>
                  </div>
                  <div className="ledger-cost-convert-chips">
                    <span className="ledger-cost-chip ledger-cost-chip-mru">
                      <small>أوقية</small>
                      <bdi dir="ltr">{costMruPreview !== undefined ? formatAmount(costMruPreview) : "—"}</bdi>
                    </span>
                    <span className="ledger-cost-chip ledger-cost-chip-sifa">
                      <small>سيفا</small>
                      <bdi dir="ltr">{costSifaPreview !== undefined ? formatAmount(costSifaPreview) : "—"}</bdi>
                    </span>
                  </div>
                </div>
              )}

              {representative && repShare && (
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
                  {repPriceUsd !== undefined && (
                    <small>
                      حصته من (البيع − السعر)
                      {previewTaxUsd !== undefined && (
                        <> · 🧾 الضريبة لي: <bdi dir="ltr">{formatAmount(Math.round(previewTaxUsd * 100) / 100)} $</bdi></>
                      )}
                    </small>
                  )}
                </label>
              )}

              <div className="ledger-pay-choice" role="radiogroup" aria-label="دفع تكلفة Starlink" data-tour="ledger-pay-choice">
                <button type="button" role="radio" aria-checked={markD} className={markD ? "is-on" : ""} onClick={() => setMarkD(true)}>
                  ⏳ D - لم أدفع بعد
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!markD && payFromCard}
                  className={!markD && payFromCard ? "is-on" : ""}
                  onClick={() => {
                    setMarkD(false);
                    setPayFromCard(true);
                  }}
                >
                  💳 دفعتها الآن من بطاقة KAST
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!markD && !payFromCard}
                  className={!markD && !payFromCard ? "is-on" : ""}
                  onClick={() => {
                    setMarkD(false);
                    setPayFromCard(false);
                  }}
                >
                  ✓ دُفعت من مكان آخر
                </button>
              </div>
              {!markD && payFromCard && (
                <p className={cardBalanceUsd - (costUsdValue ?? 0) < -0.004 ? "account-card-alert" : "settings-hint"}>
                  💳 تُخصم <bdi dir="ltr">{formatAmount(Math.round((costUsdValue ?? 0) * 100) / 100)} $</bdi> من البطاقة الآن · رصيدها بعدها{" "}
                  <bdi dir="ltr">{formatAmount(Math.round((cardBalanceUsd - (costUsdValue ?? 0)) * 100) / 100)} $</bdi>
                  {cardBalanceUsd - (costUsdValue ?? 0) < -0.004 ? " - لا يكفي: سجّل شحن البطاقة، أو تابع ويصبح سالبًا." : ""}
                </p>
              )}

              {markD ? (
                <div className="ledger-profit-section ledger-profit-pending">
                  <strong>{previewProfitUsd !== undefined && previewProfitUsd < 0 ? "خسارة متوقعة" : "ربح العملية المتوقع"}</strong>
                  {previewProfitUsd !== undefined && (
                    <span className="ledger-profit-expected-usd">
                      <bdi dir="ltr">≈ {formatAmount(previewProfitUsd)} USD</bdi>
                    </span>
                  )}
                  {previewProfitUsd !== undefined && (
                    <div className="ledger-cost-convert-chips">
                      <span className="ledger-cost-chip ledger-profit-chip">
                        <small>أوقية</small>
                        <bdi dir="ltr">{previewProfitMru !== undefined ? `≈ ${formatAmount(previewProfitMru)}` : "—"}</bdi>
                      </span>
                      <span className="ledger-cost-chip ledger-profit-chip">
                        <small>سيفا</small>
                        <bdi dir="ltr">{previewProfitSifa !== undefined ? `≈ ${formatAmount(previewProfitSifa)}` : "—"}</bdi>
                      </span>
                    </div>
                  )}
                  <span className="ledger-profit-hint">
                    {previewProfitUsd !== undefined
                      ? "D: يتأكد الربح عند تسديد تكلفة Starlink"
                      : "أكمل بيانات المبلغ والتكلفة لحساب الربح المتوقع"}
                  </span>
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
              {representative && (
                <div className="ledger-rep-share" data-tour="rep-share">
                  <span className="ledger-rep-share-title">
                    🤝 حصة {loadRepresentativeStore()[representative.id]?.name ?? "المندوب"} من ربح هذا الشحن
                    {repShare && previewRepProfitUsd !== undefined && previewRepProfitUsd > 0 && representative.commissionPercent > 0 ? (
                      <> · <bdi dir="ltr">≈ {formatAmount(Math.round(((previewRepProfitUsd * representative.commissionPercent) / 100) * 100) / 100)} $</bdi> ({representative.commissionPercent}%)</>
                    ) : null}
                  </span>
                  <div className="ledger-pay-choice ledger-rep-share-choice" role="radiogroup" aria-label="حصة المندوب">
                    <button type="button" role="radio" aria-checked={repShare} className={repShare ? "is-on" : ""} onClick={() => setRepShare(true)}>
                      ✅ نعم، أضف حصته
                    </button>
                    <button type="button" role="radio" aria-checked={!repShare} className={!repShare ? "is-on" : ""} onClick={() => setRepShare(false)}>
                      ❌ لا حصة له
                    </button>
                  </div>
                </div>
              )}
              </>
              )}
            </div>
          )}
          {kind === "credit" && !plain && (
            <select
              className="search-input ledger-payment-method-input"
              value={method}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              {payMethodsFor(payCurrency).map((m) => (
                <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
              ))}
            </select>
          )}
          {kind === "credit" && !plain && receiptRef && (
            <div className="ledger-proof-field">
              <span>
                🧾 {isMasrviMark(receiptRef) ? "إيصال مصرفي بلا رقم عملية" : <>إيصال رقم <bdi dir="ltr">{receiptRef}</bdi></>}
              </span>
              <button type="button" className="text-action" onClick={() => setReceiptRef("")}>
                إزالة
              </button>
            </div>
          )}
          {kind === "credit" && !plain && (
            <div className="ledger-proof-field">
              {proofDraft ? (
                <>
                  <img src={proofDraft} alt="صورة إثبات الدفع" className="ledger-proof-thumb" />
                  <span>📷 صورة الإثبات جاهزة - تُحفظ مع الدفعة</span>
                  <button type="button" className="text-action" onClick={() => setProofDraft(null)}>
                    إزالة
                  </button>
                </>
              ) : (
                <label className="ledger-proof-pick">
                  📷 إرفاق صورة إثبات الدفع (اختياري)
                  <input type="file" accept="image/*" hidden onChange={async (e) => setProofDraft(await readProofFile(e))} />
                </label>
              )}
            </div>
          )}
          <input
            className="search-input ledger-note-input"
            type="text"
            placeholder="ملاحظة (اختياري)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <input
            className="search-input ledger-email-input"
            type="email"
            dir="ltr"
            placeholder="البريد الإلكتروني (اختياري)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {formError && <div className="account-card-alert ledger-form-error">{formError}</div>}
          <button className="dialog-primary" type="submit">{mode === "travel" ? "🛂 سجّل التوثيق" : mode === "pay" ? "💵 سجّل الدفعة" : "➕ أضف"}</button>
        </form>
        {guard.modal}
        {renewalAsk && <RenewalQuestion openDs={openDsNow(entries)} onAnswer={(renewal) => { const go = renewalAsk; setRenewalAsk(null); go(renewal); }} onBack={() => setRenewalAsk(null)} />}

        {justPaid && (
          <div className="ledger-paid-strip" role="status">
            <div className="ledger-paid-strip-head">
              <strong>
                ✓ سُجّلت دفعة {formatMoney(justPaid.amount, justPaid.currency)}
              </strong>
              <button type="button" className="dialog-close" onClick={() => setJustPaid(null)} aria-label="إغلاق">
                ×
              </button>
            </div>
            <div className="ledger-paid-strip-actions">
              <button type="button" className="dialog-primary ledger-paid-whatsapp" onClick={() => sendReceipt(justPaid)}>
                💬 {toRep ? "أرسل السند - المندوب أو الزبون" : "أرسل السند للزبون"}
              </button>
              <PdfButton
                className="text-action"
                label="🧾 PDF"
                build={() => buildPaymentReceipt({ payment: justPaid, entries, deviceName: accountName, clientName, clientPhone })}
              />
            </div>
            {!toRep && !clientPhone && <span className="ledger-paid-strip-note">لا يوجد رقم للزبون - سيطلب منك واتساب اختيار المحادثة</span>}
          </div>
        )}
        {proofError && <div className="account-card-alert">{proofError}</div>}

        <ul className="ledger-entry-list">
          {sorted.length === 0 && <li className="ledger-entry-empty">لا توجد حركات بعد</li>}
          {sorted.map((entry) => (
            <li key={entry.id} className="ledger-entry-row">
              <div className="ledger-entry-row-top">
                <span className={`badge ${entry.kind === "debit" ? "badge-red" : "badge-green"}`}>
                  {entry.kind === "debit" ? "عليه" : "له"}
                </span>
                <span className="ledger-entry-amount" dir="ltr">{opMoney(entry).franc ? opMoneyLine(entry) : formatMoney(entry.amount, entry.currency)}</span>
                <CurrencyBadge expected={expectedCurrency} entry={entry} />
                <span className="ledger-entry-date" dir="ltr">{entry.date}</span>
                <AuthorMark record={entry} known={entryOrigin(linkOrigins, accountId, entry.id)?.by} />
                <button
                  className="text-action"
                  type="button"
                  onClick={() => setEditingEntry(entry)}
                  aria-label="تعديل الحركة"
                  title="تعديل الحركة"
                >
                  تعديل
                </button>
                <button
                  className="ledger-entry-delete"
                  type="button"
                  onClick={() => deleteEntry(entry.id)}
                  aria-label="حذف الحركة"
                  title="حذف الحركة"
                >
                  ×
                </button>
              </div>
              {(entry.note || entry.email || entry.paymentMethod) && (
                <div className="ledger-entry-row-bottom">
                  {entry.paymentMethod && <span className="ledger-entry-method">{methodLabel(entry.paymentMethod, entry.currency, entry.amount)}</span>}
                  {entry.note && <span className="ledger-entry-note">{entry.note}</span>}
                  {entry.email && <span className="ledger-entry-email" dir="ltr">{entry.email}</span>}
                </div>
              )}
              {entry.kind === "credit" && (
                <div className="ledger-entry-row-actions">
                  <PdfButton
                    className="text-action"
                    label="🧾 سند"
                    build={() => buildPaymentReceipt({ payment: entry, entries, deviceName: accountName, clientName, clientPhone })}
                  />
                  <button type="button" className="text-action ledger-receipt-link" onClick={() => sendReceipt(entry)}>
                    💬 {toRep ? "السند - المندوب أو الزبون" : "السند واتساب"}
                  </button>
                  <button type="button" className="text-action" onClick={() => void openProof(entry)}>
                    {proofIds.has(entry.id) ? "📷 الإثبات ✓" : "📷 إرفاق إثبات"}
                  </button>
                </div>
              )}
              {entry.kind === "debit" && (
                <ShipmentStatusRow
                  entry={entry}
                  allocations={allocations}
                  onSettle={() => setSettlingEntry(entry)}
                  onCompleteLegacy={() => setCompletingEntry(entry)}
                />
              )}
              {entry.kind === "credit" && (() => {
                const unallocated = entry.amount - allocatedFromPayment(allocations, entry.id);
                const showUnallocated = unallocated > 0.0001;
                const showRateIncomplete = isIncompletePaymentRateEntry(entry);
                if (!showUnallocated && !showRateIncomplete) return null;
                return (
                  <div className="ledger-entry-row-bottom">
                    {showRateIncomplete && (
                      <>
                        <span className="badge badge-yellow">سعر الصرف غير مكتمل</span>
                        <button className="text-action" type="button" onClick={() => setCompletingPayment(entry)}>
                          استكمال سعر الصرف
                        </button>
                      </>
                    )}
                    {showUnallocated && (
                      <>
                        <span className="badge badge-yellow" dir="ltr">
                          رصيد غير مخصص للزبون: {formatAmount(unallocated)} {LEDGER_CURRENCY_LABELS[entry.currency]}
                        </span>
                        <button className="text-action" type="button" onClick={() => setAllocatingPayment(entry)}>
                          تخصيص الدفعة
                        </button>
                      </>
                    )}
                  </div>
                );
              })()}
            </li>
          ))}
        </ul>

        <div className="dialog-actions form-wide">
          {closeError && <div className="account-card-alert ledger-form-error" role="alert">{closeError}</div>}
          <button className="dialog-primary dialog-done" type="button" disabled={closing} onClick={() => void closeConfirmed()}>{closing ? "⏳ يحفظ…" : "تم"}</button>
        </div>
      </section>

      {settlingEntry && (
        <StarlinkSettlementDialog
          entry={settlingEntry}
          currencyStore={currencyStore}
          defaultCurrencyCode={settlingEntry.starlinkCost?.currencyCode ?? lastUsedCostCurrency(entries)}
          onUpsertCurrency={onUpsertCurrency}
          onClose={() => {
            setSettlingEntry(null);
          }}
          onSettle={(cost) => {
            // Locked now, at the moment this shipment's profit first becomes computable - never
            // re-derived later even if MRU/SIFA's registry rate changes afterward (rule VI).
            const profitCurrencyRates = {
              MRU: getCurrency(currencyStore, "MRU")?.rateFromUsd,
              SIFA: getCurrency(currencyStore, "SIFA")?.rateFromUsd,
            };
            onChange(
              updateEntry(entries, settlingEntry.id, { starlinkCost: { ...cost, settledAt: new Date().toISOString() }, profitCurrencyRates }),
            );
            setSettlingEntry(null);
          }}
        />
      )}

      {viewingProof && (
        <div className="proof-viewer-backdrop" role="presentation" onClick={() => setViewingProof(null)}>
          <div className="proof-viewer" role="dialog" aria-modal="true" aria-label="صورة إثبات الدفع" onClick={(e) => e.stopPropagation()}>
            <div className="proof-viewer-head">
              <strong>
                📷 إثبات دفعة {formatMoney(viewingProof.entry.amount, viewingProof.entry.currency)} ·{" "}
                <bdi dir="ltr">{viewingProof.entry.date}</bdi>
              </strong>
              <button type="button" className="dialog-close" onClick={() => setViewingProof(null)} aria-label="إغلاق">
                ×
              </button>
            </div>
            {viewingProof.dataUrl ? (
              <img src={viewingProof.dataUrl} alt="صورة إثبات الدفع" className="proof-viewer-image" />
            ) : (
              <p className="party-empty">لا توجد صورة لهذه الدفعة بعد</p>
            )}
            {proofError && <div className="account-card-alert">{proofError}</div>}
            <div className="proof-viewer-actions">
              <label className="dialog-primary proof-viewer-pick">
                {viewingProof.dataUrl ? "🔄 تغيير الصورة" : "📷 اختر صورة"}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async (e) => {
                    const target = viewingProof.entry;
                    const dataUrl = await readProofFile(e);
                    if (dataUrl && (await saveProof(target.id, dataUrl))) setViewingProof({ entry: target, dataUrl });
                  }}
                />
              </label>
              {viewingProof.dataUrl && (
                <button
                  type="button"
                  className="dialog-danger"
                  onClick={() => {
                    if (!window.confirm("حذف صورة الإثبات؟ الدفعة نفسها تبقى.")) return;
                    const id = viewingProof.entry.id;
                    void deleteProof(id);
                    setProofIds((ids) => new Set([...ids].filter((x) => x !== id)));
                    setViewingProof({ entry: viewingProof.entry });
                  }}
                >
                  🗑 حذف الصورة
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {pendingPayment && (
        <PaymentAllocationDialog
          amount={pendingPayment.amount}
          currency={pendingPayment.currency}
          devices={devicesForAllocation(pendingPayment.amount, pendingPayment.currency)}
          initialDeviceId={accountId}
          onCancel={() => {
            // 🧾 the receipt's amount comes back beside its number
            if (pendingPayment.receiptRef) setAmount(String(pendingPayment.amount * (francPay ? FRANC_PER_SIFA : 1)));
            setPendingPayment(null);
          }}
          onConfirm={(plan: AllocationPlanItem[]) => {
            const newAllocations = plan.map((item) =>
              createAllocation(pendingPayment.id, item.shipmentEntryId, item.amount, pendingPayment.currency),
            );
            onChange([...entries, pendingPayment]);
            setReceiptRef("");
            onAddAllocations(newAllocations);
            if (proofDraft) void saveProof(pendingPayment.id, proofDraft);
            setProofDraft(null);
            setJustPaid(pendingPayment);
            notifyPaymentTelegram({
              deviceName: accountName,
              clientName,
              amount: pendingPayment.amount,
              currency: pendingPayment.currency,
              method: pendingPayment.paymentMethod ? methodLabel(pendingPayment.paymentMethod, pendingPayment.currency, pendingPayment.amount) : undefined,
              balanceAfter: balanceAfterPayment([...entries, pendingPayment], pendingPayment),
              date: pendingPayment.date,
              representativeId: representative?.id,
            });
            setPendingPayment(null);
          }}
        />
      )}

      {allocatingPayment && (() => {
        const unallocated = allocatingPayment.amount - allocatedFromPayment(allocations, allocatingPayment.id);
        return (
          <PaymentAllocationDialog
            amount={unallocated}
            currency={allocatingPayment.currency}
            devices={devicesForAllocation(unallocated, allocatingPayment.currency)}
            initialDeviceId={accountId}
            onCancel={() => setAllocatingPayment(null)}
            onConfirm={(plan: AllocationPlanItem[]) => {
              const newAllocations = plan.map((item) =>
                createAllocation(allocatingPayment.id, item.shipmentEntryId, item.amount, allocatingPayment.currency),
              );
              onAddAllocations(newAllocations);
              setAllocatingPayment(null);
            }}
          />
        );
      })()}

      {completingEntry && (
        <LegacyEntryCompletionDialog
          entry={completingEntry}
          currencyStore={currencyStore}
          defaultCostCurrencyCode={lastUsedCostCurrency(entries)}
          onUpsertCurrency={onUpsertCurrency}
          onClose={() => setCompletingEntry(null)}
          onComplete={(patch) => {
            onChange(updateEntry(entries, completingEntry.id, patch));
            setCompletingEntry(null);
          }}
        />
      )}

      {completingPayment && (
        <PaymentRateCompletionDialog
          entry={completingPayment}
          currencyStore={currencyStore}
          onUpsertCurrency={onUpsertCurrency}
          onClose={() => setCompletingPayment(null)}
          onComplete={(paymentRate) => {
            onChange(updateEntry(entries, completingPayment.id, { paymentRate }));
            setCompletingPayment(null);
          }}
        />
      )}

      {editingEntry && (
        <EditLedgerEntryDialog
          entry={editingEntry}
          currencyStore={currencyStore}
          hasAllocations={
            editingEntry.kind === "debit"
              ? paidTowardShipment(allocations, editingEntry.id) > 0
              : allocatedFromPayment(allocations, editingEntry.id) > 0
          }
          onUpsertCurrency={onUpsertCurrency}
          onClose={() => setEditingEntry(null)}
          onSave={(patch) => {
            if (!confirmClosedMonthChange(ledgerEditMonthDates(editingEntry, patch))) return;
            const nextEntries = updateEntry(entries, editingEntry.id, patch);
            onChange(nextEntries);
            // 🔗 amount / currency changed on a linked entry: its links are placed again (oldest first)
            const edited = nextEntries.find((e) => e.id === editingEntry.id);
            if (edited && (edited.amount !== editingEntry.amount || edited.currency !== editingEntry.currency)) {
              const added = reallocationAfterEdit(nextEntries, allocations, edited);
              if (added) {
                onRemoveEntryAllocations(edited.id);
                if (added.length) onAddAllocations(added);
              }
            }
            setEditingEntry(null);
          }}
        />
      )}
    </div>
  );
}

/** The shipment/payment-status/D/profit line under one debit entry - never rendered for a
 * "credit" entry, which isn't a shipment and has nothing here to show. */
function ShipmentStatusRow({
  entry,
  allocations,
  onSettle,
  onCompleteLegacy,
}: {
  entry: LedgerEntry;
  allocations: PaymentAllocation[];
  onSettle: () => void;
  onCompleteLegacy: () => void;
}) {
  const mruRate = useMruRate();
  const paymentStatus = computeShipmentPaymentStatus(entry, allocations);
  const paymentBadge = (
    <span className={`badge ${paymentStatus === "paid" ? "badge-green" : paymentStatus === "partial" ? "badge-yellow" : "badge-red"}`}>
      {paymentStatus === "paid" ? "مدفوعة بالكامل" : paymentStatus === "partial" ? "مدفوعة جزئيًا" : "غير مدفوعة"}
    </span>
  );

  if (isTravelFeeEntry(entry)) {
    return (
      <div className="ledger-shipment-row">
        {paymentBadge}
        <span className="badge badge-gray">🛂 توثيق السفر - ليس تجديدًا</span>
      </div>
    );
  }

  if (isLegacyShipmentEntry(entry)) {
    return (
      <div className="ledger-shipment-row">
        {paymentBadge}
        <span className="badge badge-gray">عملية قديمة - بيانات الربح غير مكتملة</span>
        <button type="button" className="text-action" onClick={onCompleteLegacy}>
          استكمال البيانات
        </button>
      </div>
    );
  }

  if (entry.starlinkCost?.status === "pending") {
    return (
      <div className="ledger-shipment-row">
        {paymentBadge}
        <button type="button" className="badge badge-yellow ledger-d-badge" onClick={onSettle}>
          D - تكلفة Starlink غير مسددة
        </button>
        {(() => {
          const expected = computeExpectedShipmentProfit(entry);
          return expected.status === "expected" ? (
            <span className="ledger-profit-pending-hint">
              ربح متوقع {expected.profitUsd! >= 0 ? "+" : "-"}
              {formatProfitMru(expected.profitUsd!, mruRate)} - يتأكد عند التسديد
            </span>
          ) : (
            <span className="ledger-profit-pending-hint">الربح معلّق حتى تسديد تكلفة Starlink</span>
          );
        })()}
        <TaxBadge entry={entry} />
      </div>
    );
  }

  const profit = computeShipmentProfit(entry);
  if (profit.status !== "computed") {
    return (
      <div className="ledger-shipment-row">
        {paymentBadge}
        <span className="badge badge-gray">تم السداد لـ Starlink - تعذر حساب الربح</span>
      </div>
    );
  }

  const isProfit = profit.profitUsd! >= 0;
  return (
    <div className="ledger-shipment-row">
      {paymentBadge}
      <span className="badge badge-green">مسدد لـ Starlink</span>
      <span className={`ledger-shipment-profit ${isProfit ? "profit-positive" : "profit-negative"}`}>
        {isProfit ? "ربح +" : "خسارة -"}
        {formatProfitMru(profit.profitUsd!, profit.profitMru === undefined ? undefined : mruRate, profit.profitMru)}
      </span>
      <span className="ledger-profit-pending-hint" dir="ltr">
        {formatAmount(profit.profitUsd!)} USD
        {profit.profitSifa !== undefined && ` / ${formatAmount(profit.profitSifa)} سيفا`}
      </span>
      <TaxBadge entry={entry} />
    </div>
  );
}

/** 🧾 «الضريبة» of a priced shipment (repPrice.ts) - mine alone; shown only on the operator's phone. */
function TaxBadge({ entry }: { entry: LedgerEntry }) {
  const tax = shipmentTax(entry);
  if (tax.status === "none" || tax.usd === undefined) return null;
  return (
    <span className="badge badge-yellow ledger-shipment-tax" data-tour="entry-tax">
      🧾 الضريبة{tax.status === "pending" ? " (متوقعة)" : ""} <bdi dir="ltr">{formatAmount(Math.round(tax.usd * 100) / 100)} USD</bdi>
    </span>
  );
}

/** 🔄 Asked before an «عليه» is saved: is it the month's renewal? The suggested answer follows his
 * rule (renewals.ts): no unpaid D on the device → a renewal; an unpaid D → more on the same month. */
function RenewalQuestion({ openDs, onAnswer, onBack }: { openDs: LedgerEntry[]; onAnswer: (renewal: boolean) => void; onBack: () => void }) {
  const usd = openDs.reduce((sum, e) => sum + (starlinkCostUsd(e) ?? 0), 0);
  const suggestRenewal = openDs.length === 0;
  const yes = (
    <button key="yes" type="button" className={suggestRenewal ? "dialog-primary" : "dialog-secondary"} onClick={() => onAnswer(true)}>
      🔄 نعم، تجديد شهري{suggestRenewal ? " (مقترح)" : ""}
    </button>
  );
  const no = (
    <button key="no" type="button" className={suggestRenewal ? "dialog-secondary" : "dialog-primary"} onClick={() => onAnswer(false)}>
      ➕ لا، دين آخر (إضافة أو تصحيح){suggestRenewal ? "" : " (مقترح)"}
    </button>
  );
  return (
    <div className="dialog-backdrop renewal-ask-backdrop" role="presentation">
      <section className="renewal-ask" role="alertdialog" aria-modal="true" aria-labelledby="renewal-ask-title" data-tour="renewal-ask">
        <div className="renewal-ask-icon" aria-hidden="true">🔄</div>
        <h2 id="renewal-ask-title">هل هذا تجديد اشتراك؟</h2>
        <p className="renewal-ask-main">
          {suggestRenewal ? (
            "لا يوجد D غير مسدد على هذا الجهاز - هذا يبدو تجديد الشهر (D جديد بعد تسديد السابق)."
          ) : (
            <>
              على هذا الجهاز {openDs.length === 1 ? "فاتورة D" : <><bdi dir="ltr">{openDs.length}</bdi> فواتير D</>} لم تُسدَّد بعد بمبلغ <bdi dir="ltr">{formatAmount(Math.round(usd * 100) / 100)} $</bdi> - فهذا غالبًا إضافة على نفس الشهر، لا تجديد جديد.
            </>
          )}
        </p>
        <p className="renewal-ask-note">التجديد يُعدّ في «عدد التجديدات» والأهداف والتقارير. المبلغ والربح يُحسبان في الحالتين.</p>
        <div className="renewal-ask-actions">
          {suggestRenewal ? [yes, no] : [no, yes]}
          <button type="button" className="dialog-secondary" onClick={onBack}>
            رجوع
          </button>
        </div>
      </section>
    </div>
  );
}
