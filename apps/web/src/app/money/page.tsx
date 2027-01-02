"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { routeSavedBotLoans } from "@/lib/repHandover";
import Link from "next/link";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { AccountsManager, IncomeTab, RecurringSection, today, WealthLineDetail, WealthLineList } from "@/components/MyMoney";
import { BankFees } from "@/components/BankFees";
import { bankFees } from "@/lib/bankBooks";
import { CurrenciesBody, MoneyAlertsList, MoneySearchBox, MoneySection, SummaryCards } from "@/components/MoneyDashboard";
import { assembleFinanceDashboard, loadFinanceStores } from "@/lib/financeDashboardData";
import { buildCustomerDebts, FINE_BUCKET_LABELS } from "@/lib/financeDebts";
import { allCategories, categoryOf, deletePersonalExpense, editPersonalExpense } from "@/lib/personalExpenses";
import { categoryPath } from "@/lib/categoryTree";
import { confirmClosedMonthChange } from "@/lib/monthClosing";
import { deleteProof } from "@/lib/paymentProofStore";
import { homeSearchHref } from "@/lib/homeActions";
import {
  buildCurrencyHoldings,
  buildMoneyAlerts,
  buildMoneySearchIndex,
  buildMoneySummary,
  DEFAULT_OPEN_SECTIONS,
  MORE_SECTIONS,
  openSection,
  parseOpenSections,
  searchMoney,
  sectionLines,
  sectionOfLine,
  toggleSection,
  type MoneySearchItem,
  type MoneySectionId,
  type MoneyTarget,
  type SummaryKey,
} from "@/lib/moneyDashboard";
import { BankInboxCard, BankInboxList, SuggestionConfirm, type ConfirmData, type ConfirmInput } from "@/components/BankInbox";
import { decideSuggestion, decidedSuggestions, EMPTY_BANK_INBOX, loadBankInbox, pendingSuggestions, reopenSuggestion, saveBankInbox, type BankInbox, type BankSuggestion } from "@/lib/bankNotices";
import { saveSuggestionChoice } from "@/lib/bankSuggestionSave";
import { askBinance, askMonthlyBinance, exchangeTakes, remittanceTakes } from "@/lib/binanceGuard";
import { canLearn, deleteRule, learnRule, loadBankRules, readySuggestions, ruleFor, saveBankRules, type BankRules } from "@/lib/bankRules";
import { RemittanceSection } from "@/components/RemittanceSection";
import { ExchangeSection } from "@/components/ExchangeSection";
import { TransferSection, type TransferInput } from "@/components/TransferSection";
import { averageCosts, createExchange, deleteExchange, exchangeCashEntries, loadExchanges, saveExchanges, updateExchange, type Exchange, type ExchangeList } from "@/lib/exchanges";
import { PlaceStatement } from "@/components/PlaceStatement";
import { loadPlaceBalances, loadPlaceLedger, pendingForPlace, runBalanceAlerts } from "@/lib/placeLedgerData";
import { PlaceBalancesContext } from "@/components/PlaceBalances";
import { CARD_PLACE, CASH_PLACE } from "@/lib/moneyMovements";
import { alertKey, EMPTY_BALANCE_ALERTS, loadBalanceAlerts, saveBalanceAlerts, setThreshold, type BalanceAlerts } from "@/lib/balanceAlerts";
import { notifyPhone } from "@/lib/appEvents";
import { addRemittancePayment, createRemittance, deleteRemittance, deleteRemittancePayment, loadRemittances, updateRemittance, remittanceCashEntries, remittancePeriod, saveRemittances, type Remittance, type RemittanceList } from "@/lib/remittances";
import { ouguiyaFixMessage, runOuguiyaFixOnce } from "@/lib/bankOuguiyaRun";
import { askDeleteCode } from "@/components/DeleteCodePrompt";
import { loadProfitReset, type ProfitReset } from "@/lib/profitReset";
import { loadWipeUndo, undoWipe, wipeAllTransactions, type WipeUndo } from "@/lib/wipeTransactions";
import { requestDataReload, useKeptState } from "@/lib/dataReload";
import { listClients, loadClientStore } from "@/lib/clientStore";
import { drainBankNotices, notificationReaderStatus, openKastNotificationAccess, restartNotificationReader } from "@/lib/localBrowser";
import { lastSeenText, readerProblem, type ReaderStatus } from "@/lib/notificationReader";
import { listRepresentatives, loadRepresentativeStore } from "@/lib/repStore";
import { listSuppliers, loadSupplierStore } from "@/lib/supplierStore";
import { PartySheet } from "@/components/AccountsSection";
import { MoneyLineSheet } from "@/components/MoneyLineSheet";
import { lineAllowed } from "@/lib/moneyLineRun";
import { ExpenseForm, PersonalExpensesTab } from "@/components/PersonalExpensesTab";
import { ChangeOperation } from "@/components/ChangeOperation";
import type { PlaceLedgerRow } from "@/lib/placeLedger";
import { computeCashBalanceByCurrency, hasCashReset, listStandaloneCashEntries, loadCashEntries, recordCashEntry, removeLinkedCashEntries, resetCashToZero, saveCashEntries, undoCashReset } from "@/lib/cashStore";
import { formatAmount } from "@/lib/formatAmount";
import { dayPeriod, monthPeriod, periodChoices, samePeriod, type MoneyPeriod } from "@/lib/moneyPeriod";
import { DateInput } from "@/components/DateInput";
import {
  addIncome,
  addRecurringRule,
  deleteIncome,
  deleteRecurringRule,
  dueRecurring,
  editIncome,
  loadDebtBook,
  loadIncome,
  loadIncomeCategories,
  loadRecurring,
  periodLeft,
  buildWealth,
  personalFlows,
  saveIncome,
  saveIncomeCategories,
  saveRecurring,
  skipRecurringMonth,
  syncIncomeCash,
  addIncomeCategory,
  removeIncomeCategory,
  incomeCategoryOf,
  type DebtBook,
  type IncomeList,
  type RecurringList,
  type WealthLine,
} from "@/lib/myMoney";
import { businessNetForMonth, businessNetForPeriod, loadAccountFlows, loadMoneyAccounts, loadRates, loadWealthInput } from "@/lib/myMoneyData";
import {
  accountBalance,
  addMoneyAccount,
  cashInHandEntries,
  correctBalance,
  removeAdjustment,
  deleteAccountTransfer,
  addAccountTransfer,
  transferCashEntry,
  deleteMoneyAccount,
  loadAccountsBook,
  myMoneyNumbers,
  OWN_NUMBERS,
  saveAccountsBook,
  seedDefaultAccounts,
  setOpeningBalance,
  hasAccountsReset,
  undoAccountsReset,
  zeroAccountsBalances,
  type AccountsBook,
} from "@/lib/moneyAccounts";
import { currentCardBalanceUsd, deleteCardTopUp, hasCardReset, loadCardTopUps, removeCardTopUpCash, saveCardTopUps, undoCardReset, zeroCardBalance } from "@/lib/starlinkDebt";
import { loadLedgerStore } from "@/lib/ledgerStore";
import { loadExpenseTree } from "@/lib/expenseTreeStore";
import { loadBusinessExpenses, loadBusinessTree, type BusinessExpenseList } from "@/lib/businessExpenses";
import { BusinessExpensesTab } from "@/components/BusinessExpensesTab";
import {
  loadPersonalExpenses,
  savePersonalExpenses,
  syncExpenseCash,
  type ExpenseCategory,
  type PersonalExpenseList,
} from "@/lib/personalExpenses";
import type { RatesFromUsd } from "@/lib/reportsView";
import { ADD_MONEY_ROUTE, parseAddMoney, parsePlaceStatement, SAME_PAGE_ROUTE_EVENT } from "@/lib/shortcuts";

type MoneyTab = "income" | "expense" | "business";
const TABS: { id: MoneyTab; label: string }[] = [
  { id: "income", label: "الدخل" },
  { id: "expense", label: "المصروف" },
  // 📉 his Oct 30 2026 ask: business losses / expenses, carried by me and / or the reps
  { id: "business", label: "📉 خسائر العمل" },
];
const TAB_KEY = "starnet.moneyTab";
/** Which sections of the page are open (a per-phone convenience, not backed up). */
// "2": his Oct 22 2026 layout opens new sections - the old saved choice doesn't carry over.
const SECTIONS_KEY = "starnet.moneySections2";

function mru(value: number): string {
  return `${value < 0 ? "-" : ""}${formatAmount(Math.round(Math.abs(value)))}`;
}

function Line({ icon, label, value, minus }: { icon: string; label: string; value: number; minus?: boolean }) {
  const shown = minus ? -value : value;
  return (
    <li>
      <span>
        {icon} {label}
      </span>
      <bdi dir="ltr" className={shown < 0 ? "money-out" : shown > 0 ? "money-in" : undefined}>
        {`${shown > 0 ? "+" : ""}${mru(shown)}`}
      </bdi>
    </li>
  );
}

/**
 * 💰 «حسابي»: الدخل / المصروف / الديون like a personal finance app, and two final figures - what's
 * left for me this month (the business «الصافي» + my income − my spending) and everything I own
 * (الكاش + البطاقة + what's owed to me − what I owe). Logic: lib/myMoney.ts.
 */
export default function MoneyPage() {
  const [accounts, setAccounts] = useState<StarlinkAccountSummary[]>([]);
  const [rates, setRates] = useState<RatesFromUsd>({});
  // 📅 The top card's period: اليوم / أمس / a picked day / a month (lib/moneyPeriod.ts).
  const [period, setPeriod] = useState<MoneyPeriod>(() => monthPeriod(today().slice(0, 7)));
  const [pickingDay, setPickingDay] = useState(false);
  const month = period.from.slice(0, 7);
  const [tab, setTab] = useKeptState<MoneyTab>("money.tab", "income");
  const [incomes, setIncomes] = useState<IncomeList>([]);
  const [incomeCats, setIncomeCats] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<PersonalExpenseList>([]);
  const [expenseCats, setExpenseCats] = useState<ExpenseCategory[]>([]);
  const [businessList, setBusinessList] = useState<BusinessExpenseList>([]);
  const [businessTree, setBusinessTree] = useState<ExpenseCategory[]>([]);
  const [rules, setRules] = useState<RecurringList>([]);
  const [debts, setDebts] = useState<DebtBook>({ debts: [], payments: [] });
  const [book, setBook] = useState<AccountsBook>({ accounts: [], adjustments: [] });
  const [openLine, setOpenLine] = useState<WealthLine | null>(null);
  /** 📄 The place whose «كشف حساب» is open (an account id, or الكاش). */
  const [statementOf, setStatementOf] = useKeptState<string | null>("money.statementOf", null);
  // Bumped whenever الكاش changes, so «كل ما تملك» is recomputed.
  const [cashVersion, setCashVersion] = useState(0);
  const [newRecord, setNewRecord] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // 🏦 bank / wallet notifications waiting for his confirmation (lib/bankNotices.ts).
  const [inbox, setInbox] = useState<BankInbox>(EMPTY_BANK_INBOX);
  const [remittances, setRemittances] = useState<RemittanceList>([]);
  const [exchanges, setExchanges] = useState<ExchangeList>([]);
  const exchangeCosts = useMemo(() => averageCosts(exchanges, today()), [exchanges]);
  const [lineOpen, setLineOpen] = useState(false);
  // 📌 his own phone only (lib/moneyLineRun.ts)
  const [lineShown, setLineShown] = useState(false);
  useEffect(() => setLineShown(lineAllowed()), []);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [picked, setPicked] = useState<BankSuggestion | null>(null);
  const [reader, setReader] = useState<ReaderStatus | null>(null);
  const [readerNote, setReaderNote] = useState<string | null>(null);
  const ownNumbersRef = useRef<string[]>(OWN_NUMBERS);
  const notifEnabled = reader ? reader.enabled : null;
  // Bumped when a confirmed notification wrote a supplier / rep / customer record.
  const [inboxVersion, setInboxVersion] = useState(0);
  // «🔄 الأرباح والخسائر من 0» (the same reset as the reports') and the last «حذف كل المعاملات».
  const [profitReset, setProfitReset] = useState<ProfitReset | null>(null);
  const [wipeUndo, setWipeUndo] = useState<WipeUndo | null>(null);
  // «↩️ تراجع عن تصفير الكاش» is shown only while reset entries exist.
  const [cashResetOn, setCashResetOn] = useState(false);
  // 💳 KAST brought to 0 by «🔄 البداية من جديد» (its correction movement exists).
  const [cardResetOn, setCardResetOn] = useState(false);
  // 📂 The page's sections (lib/moneyDashboard.ts): his choice - the summary and the alerts open, the rest folded.
  const [openSections, setOpenSections] = useState<MoneySectionId[]>(DEFAULT_OPEN_SECTIONS);
  const [searchText, setSearchText] = useState("");
  // «⋯ المزيد»: the folded sections at the bottom (opened by a card / an alert / a search hit into one).
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    try {
      setOpenSections(parseOpenSections(window.localStorage.getItem(SECTIONS_KEY)));
    } catch {
      // per-phone convenience only
    }
  }, []);
  function storeSections(next: MoneySectionId[]) {
    setOpenSections(next);
    try {
      window.localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
    } catch {
      // ignored
    }
  }
  const isOpen = (id: MoneySectionId) => openSections.includes(id);
  const toggle = (id: MoneySectionId) => storeSections(toggleSection(openSections, id));
  /** Opens a section (and scrolls to it): from a summary card, an alert or a search hit. */
  function reveal(...ids: MoneySectionId[]) {
    storeSections(ids.reduce(openSection, openSections));
    if (ids.some((id) => MORE_SECTIONS.includes(id))) setMoreOpen(true);
    window.setTimeout(() => document.getElementById(`money-${ids[0]}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }


  function chooseTab(next: MoneyTab) {
    setTab(next);
    try {
      window.localStorage.setItem(TAB_KEY, next);
    } catch {
      // per-phone convenience only
    }
  }

  function startNew() {
    setNewRecord(true);
  }
  const consumed = () => setNewRecord(false);

  useEffect(() => {
    // 🏦 Once: the bank amounts read before the «MRU = 10 أوقية» rule ×10 (bankOuguiya.ts) - before
    // anything below reads the stores.
    const ouguiyaFix = runOuguiyaFixOnce();
    if (ouguiyaFix) window.setTimeout(() => window.alert(ouguiyaFixMessage(ouguiyaFix)), 600);
    // 🏦 A rep's loan approved today before it lowered its app (أورانج…) now does.
    routeSavedBotLoans();
    // First, the expense groups (set up once: the old أكل/شرب… expenses go, his choice).
    const expenseCustom = loadExpenseTree();
    setBusinessList(loadBusinessExpenses());
    setBusinessTree(loadBusinessTree());
    const ruleList = loadRecurring();
    let incomeList = loadIncome();
    let expenseList = loadPersonalExpenses();
    const incomeCustom = loadIncomeCategories();
    // 🔁 the salary / the rent: whatever came due since the last visit records itself now.
    const due = dueRecurring(ruleList, incomeList, expenseList, today());
    // 🔶 one that takes from بينانس waits for his yes; without it, it is asked about tomorrow
    due.expenses = due.expenses.filter((e) => askMonthlyBinance(e, e.note || categoryOf(e.categoryId, expenseCustom).name, today()));
    if (due.incomes.length || due.expenses.length) {
      let cash = loadCashEntries();
      for (const income of due.incomes) cash = syncIncomeCash(cash, income, incomeCustom);
      for (const expense of due.expenses) cash = syncExpenseCash(cash, expense, expenseCustom);
      incomeList = [...incomeList, ...due.incomes];
      expenseList = [...expenseList, ...due.expenses];
      saveCashEntries(cash);
      saveIncome(incomeList);
      savePersonalExpenses(expenseList);
    }
    setRules(ruleList);
    setIncomes(incomeList);
    setExpenses(expenseList);
    setIncomeCats(incomeCustom);
    setExpenseCats(expenseCustom);
    setDebts(loadDebtBook());
    // 🏦 the operator's apps and wallets, ready the first time (each waits for its balance).
    const storedBook = loadAccountsBook();
    const readyBook = seedDefaultAccounts(storedBook, today());
    if (readyBook !== storedBook) saveAccountsBook(readyBook);
    setBook(readyBook);
    setRates(loadRates());
    setInbox(loadBankInbox());
    setRemittances(loadRemittances());
    setExchanges(loadExchanges());
    setProfitReset(loadProfitReset());
    setWipeUndo(loadWipeUndo(window.localStorage));
    setCashResetOn(hasCashReset(loadCashEntries()));
    setCardResetOn(hasCardReset(loadCardTopUps()));
    const ownNumbers = myMoneyNumbers(readyBook);
    ownNumbersRef.current = ownNumbers;
    const readNotices = () => {
      void drainBankNotices(ownNumbers).then((result) => {
        if (result) setInbox(result.inbox);
      });
      void notificationReaderStatus().then(setReader);
    };
    readNotices();
    // Back from a bank app / Android's «Notification access»: read again.
    const onVisible = () => {
      if (document.visibilityState === "visible") readNotices();
    };
    document.addEventListener("visibilitychange", onVisible);
    try {
      const saved = window.localStorage.getItem(TAB_KEY);
      if (saved === "income" || saved === "expense" || saved === "business") setTab(saved);
    } catch {
      // ignored
    }
    void loadMoneyAccounts().then((list) => {
      setAccounts(list);
      setLoaded(true);
    });
    // 📌 «إضافة دخل/مصروف» from the home screen.
    if (parseAddMoney(window.location.search)) {
      window.history.replaceState(null, "", window.location.pathname);
      startNew();
    }
    // 📒 a record the phone did not find in the bank's page: that place's statement opens, to change it
    const asked = parsePlaceStatement(window.location.search);
    if (asked) {
      window.history.replaceState(null, "", window.location.pathname);
      setStatementOf(asked);
    }
    const onRoute = (event: Event) => {
      const route = (event as CustomEvent<string>).detail ?? "";
      const place = route.includes("?") ? parsePlaceStatement(route.slice(route.indexOf("?"))) : null;
      if (place) setStatementOf(place);
      if (route.includes("?") && parseAddMoney(route.slice(route.indexOf("?")))) startNew();
    };
    window.addEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
    return () => {
      window.removeEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const choices = useMemo(() => periodChoices(today()), []);

  const business = useMemo(
    () =>
      !loaded
        ? { netMru: 0, missing: [] }
        : period.kind === "month"
          ? businessNetForMonth(month, accounts, rates)
          : businessNetForPeriod(period.from, period.to, accounts, rates),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, period, accounts, rates, cashVersion],
  );
  const remittanceMru = useMemo(() => remittancePeriod(remittances, period.from, period.to, profitReset?.date).profitMru, [remittances, period, profitReset]);
  const left = useMemo(
    () => periodLeft({ from: period.from, to: period.to, businessNetMru: business.netMru, incomes, expenses, rates, since: profitReset?.date, remittanceMru }),
    [period, business, incomes, expenses, rates, profitReset, remittanceMru],
  );
  const wealth = useMemo(
    () => buildWealth(loadWealthInput({ accounts, rates, incomes, expenses, debts, book })),
    // الكاش changes (cashVersion) are read from storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accounts, rates, incomes, expenses, debts, book, cashVersion, loaded, inboxVersion, remittances, exchanges],
  );
  const accountBalances = useMemo(() => {
    const ledger = loadLedgerStore();
    const flows = personalFlows(incomes, expenses, debts);
    return Object.fromEntries(book.accounts.map((a) => [a.id, accountBalance(book, a, loadAccountFlows(ledger, a, flows, book.accounts))]));
    // Supplier / rep payments from a bank notification are read from storage (inboxVersion).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, incomes, expenses, debts, inboxVersion, remittances, exchanges, businessList]);
  const sources = book.accounts.map((a) => ({ id: a.id, name: a.name, icon: a.icon, currencyCode: a.currencyCode, method: a.method }));
  const missing = Array.from(new Set([...business.missing, ...left.missing, ...wealth.missing]));
  const shownLine = openLine ? wealth.lines.find((l) => l.key === openLine.key) ?? openLine : null;
  const statement = useMemo(
    () => (statementOf && loaded ? loadPlaceLedger(statementOf, accounts) : null),
    // Read from storage: recomputed whenever a record here changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [statementOf, loaded, accounts, book, incomes, expenses, debts, cashVersion, inboxVersion, remittances, exchanges],
  );

  // 🔔 Low-balance floors (lib/balanceAlerts.ts): checked whenever a record here changes; the phone is
  // told once per crossing, the line turns red while low.
  const [alerts, setAlerts] = useState<BalanceAlerts>(EMPTY_BALANCE_ALERTS);
  const [lowNow, setLowNow] = useState<string[]>([]);
  const [alertsVersion, setAlertsVersion] = useState(0);
  useEffect(() => {
    if (!loaded) return;
    setLowNow(runBalanceAlerts(accounts, (text) => void notifyPhone(text, "/money")));
    setAlerts(loadBalanceAlerts());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, accounts, book, incomes, expenses, debts, cashVersion, inboxVersion, remittances, alertsVersion, exchanges]);
  // 💰 Every place's balance now, shown under every account choice (components/PlaceBalances.tsx).
  const placeBalances = useMemo(
    () => (loaded ? loadPlaceBalances(accounts) : {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, accounts, book, incomes, expenses, debts, cashVersion, inboxVersion, remittances, exchanges],
  );
  const balanceContext = useMemo(() => ({ balances: placeBalances, accounts: book.accounts }), [placeBalances, book.accounts]);
  const statementPending = useMemo(
    () => (statementOf && loaded ? pendingForPlace(statementOf) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [statementOf, loaded, inboxVersion],
  );
  const statementThresholds = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [key, v] of Object.entries(alerts.thresholds)) if (statementOf && key.startsWith(`${statementOf}|`)) out[key.slice(statementOf.length + 1)] = v;
    return out;
  }, [alerts, statementOf]);
  const lineIsLow = (l: WealthLine) =>
    (l.places ?? []).some((p) => lowNow.some((k) => (p.id === CASH_PLACE ? k === `${CASH_PLACE}|${l.key === "cash" ? "MRU" : l.key.slice(5)}` : k.startsWith(`${p.id}|`))));

  function changeThreshold(placeId: string, currency: string, value: number | undefined) {
    const next = setThreshold(loadBalanceAlerts(), alertKey(placeId, currency), value);
    saveBalanceAlerts(next);
    setAlerts(next);
    setAlertsVersion((v) => v + 1);
  }

  /** 🔍 «سجّل الفرق تسوية»: the place's balance becomes `actual` (an account: a correction entry;
   * الكاش: a cash entry «تسوية»). */
  function correctPlace(placeId: string, currency: string, actual: number): string | null {
    if (placeId === CASH_PLACE) {
      const balance = loadPlaceLedger(CASH_PLACE, accounts)?.currencies.find((c) => c.currency === currency)?.closing ?? 0;
      const diff = Math.round((actual - balance) * 100) / 100;
      if (diff === 0) return null;
      let error: string | null = null;
      updateCash((cash) => {
        const result = recordCashEntry(cash, { kind: diff > 0 ? "in" : "out", amount: Math.abs(diff), currencyCode: currency, date: today(), category: "تسوية", note: "مطابقة الرصيد" });
        if (!result.ok) {
          error = result.message;
          return cash;
        }
        return result.entries;
      });
      return error;
    }
    const account = book.accounts.find((a) => a.id === placeId);
    if (!account) return "الحساب غير موجود";
    if (currency !== account.currencyCode) return "التسوية بعملة الحساب فقط";
    if (account.balanceSet === false) {
      const first = setOpeningBalance(book, account.id, actual, today());
      if (!first.ok) return first.message;
      saveAccountsBook(first.book);
      setBook(first.book);
      return null;
    }
    const flows = loadAccountFlows(loadLedgerStore(), account, personalFlows(incomes, expenses, debts), book.accounts);
    const result = correctBalance(book, account, flows, actual, today());
    if (!result.ok) return result.message;
    saveAccountsBook(result.book);
    setBook(result.book);
    return null;
  }

  function updateCash(change: (cash: ReturnType<typeof loadCashEntries>) => ReturnType<typeof loadCashEntries>) {
    saveCashEntries(change(loadCashEntries()));
    setCashVersion((v) => v + 1);
  }

  // ---- الدخل ----
  function saveIncomeRecord(input: Parameters<typeof addIncome>[1], editingId?: string): string | null {
    const result = editingId ? editIncome(incomes, editingId, input) : addIncome(incomes, input);
    if (!result.ok) return result.message;
    updateCash((cash) => syncIncomeCash(cash, result.income, incomeCats));
    saveIncome(result.list);
    setIncomes(result.list);
    return null;
  }

  function removeIncome(income: IncomeList[number]) {
    const next = deleteIncome(incomes, income.id);
    updateCash((cash) => removeLinkedCashEntries(cash, income.id));
    saveIncome(next);
    setIncomes(next);
    if (income.recurringId) {
      const nextRules = skipRecurringMonth(rules, income.recurringId, income.date.slice(0, 7));
      saveRecurring(nextRules);
      setRules(nextRules);
    }
  }

  // ---- 🔁 ----
  function addRule(input: Parameters<typeof addRecurringRule>[1]): string | null {
    const result = addRecurringRule(rules, input, today());
    if (!result.ok) return result.message;
    saveRecurring(result.list);
    setRules(result.list);
    // Its first month may already be due (the rule's day is today).
    const due = dueRecurring([result.rule], incomes, expenses, today());
    due.expenses = due.expenses.filter((e) => askMonthlyBinance(e, e.note || categoryOf(e.categoryId, expenseCats).name, today()));
    if (due.incomes.length || due.expenses.length) {
      updateCash((cash) => {
        let next = cash;
        for (const income of due.incomes) next = syncIncomeCash(next, income, incomeCats);
        for (const expense of due.expenses) next = syncExpenseCash(next, expense, expenseCats);
        return next;
      });
      const nextIncomes = [...incomes, ...due.incomes];
      const nextExpenses = [...expenses, ...due.expenses];
      saveIncome(nextIncomes);
      savePersonalExpenses(nextExpenses);
      setIncomes(nextIncomes);
      setExpenses(nextExpenses);
    }
    return null;
  }

  function removeRule(id: string) {
    const next = deleteRecurringRule(rules, id);
    saveRecurring(next);
    setRules(next);
  }

  // ---- 🏦 عمليات البنوك ----
  const pending = useMemo(() => pendingSuggestions(inbox), [inbox]);
  const decided = useMemo(() => decidedSuggestions(inbox), [inbox]);
  const confirmData = useMemo<ConfirmData | null>(() => {
    if (!inboxOpen) return null;
    const clients: ConfirmData["clients"] = {};
    for (const c of listClients(loadClientStore())) clients[c.id] = { name: c.name, ...(c.phone ? { phone: c.phone } : {}) };
    return {
      accounts: book.accounts,
      expenseCustom: expenseCats,
      incomeCustom: incomeCats,
      debts,
      suppliers: listSuppliers(loadSupplierStore()).map((x) => ({ id: x.id, name: x.name })),
      reps: listRepresentatives(loadRepresentativeStore()).map((x) => ({ id: x.id, name: x.name })),
      devices: accounts,
      clients,
    };
  }, [inboxOpen, book, expenseCats, incomeCats, debts, accounts]);

  function storeInbox(next: BankInbox) {
    saveBankInbox(next);
    setInbox(next);
  }

  // 🧠 Rules (lib/bankRules.ts): learned on confirm, they prepare the next ones from the same number.
  const [bankRules, setBankRules] = useState<BankRules>([]);
  useEffect(() => setBankRules(loadBankRules()), []);
  const ready = useMemo(() => readySuggestions(pending, bankRules, book.accounts), [pending, bankRules, book.accounts]);
  const readyLabels = useMemo(() => Object.fromEntries(ready.map((r) => [r.suggestion.id, r.rule.label])), [ready]);
  function storeRules(next: BankRules) {
    saveBankRules(next);
    setBankRules(next);
  }

  /** Records every ready one as its rule says (each exactly like a manual confirm). */
  function confirmAllReady() {
    let next = inbox;
    let failed = 0;
    for (const r of ready) {
      const result = saveSuggestionChoice(r.input);
      if (!result.ok) {
        failed += 1;
        continue;
      }
      next = decideSuggestion(next, r.suggestion.id, "done", result.outcome);
    }
    storeInbox(next);
    afterConfirm();
    if (failed) window.alert(`${failed} عملية لم تُسجَّل - افتحها وأكّدها يدوياً.`);
  }

  function afterConfirm() {
    setIncomes(loadIncome());
    setExpenses(loadPersonalExpenses());
    setDebts(loadDebtBook());
    setBook(loadAccountsBook());
    setInboxVersion((v) => v + 1);
    setPicked(null);
  }

  function confirmSuggestion(s: BankSuggestion, input: ConfirmInput, remember = false): string | null {
    const result = saveSuggestionChoice(input);
    if (!result.ok) return result.message;
    storeInbox(decideSuggestion(inbox, s.id, "done", result.outcome));
    if (remember && canLearn(s, input.choice)) storeRules(learnRule(bankRules, s, input, result.outcome));
    // The record went to its own store - read them again.
    setIncomes(loadIncome());
    setExpenses(loadPersonalExpenses());
    setDebts(loadDebtBook());
    setBook(loadAccountsBook());
    setInboxVersion((v) => v + 1);
    setPicked(null);
    return null;
  }

  // ---- ✏️ «غيّر» on a statement's operation (his Dec 31 2026 «يمكن أن نغيّر العملية») ----
  const [changing, setChanging] = useState<{ row: PlaceLedgerRow; amount: string } | null>(null);
  const changingExpense = changing?.row.ref.kind === "personal-expense" ? expenses.find((e) => e.id === changing.row.ref.id) : undefined;

  function storeExpenses(list: PersonalExpenseList, expense: PersonalExpenseList[number] | null, removedId?: string) {
    updateCash((cash) => {
      const kept = removedId ? removeLinkedCashEntries(cash, removedId) : cash;
      return expense ? syncExpenseCash(kept, expense, expenseCats) : kept;
    });
    savePersonalExpenses(list);
    setExpenses(list);
  }

  /** The record goes, and its money is back where it was. */
  function deleteChanged(row: PlaceLedgerRow) {
    const { kind, id } = row.ref;
    if (!confirmClosedMonthChange([row.date])) return;
    if (kind === "card-move") {
      saveCardTopUps(deleteCardTopUp(loadCardTopUps(), id));
      updateCash((cash) => removeCardTopUpCash(cash, id));
      void deleteProof(id);
      setInboxVersion((v) => v + 1);
    } else if (kind === "personal-expense") {
      // a 🔁 expense deleted: that month stays without it
      const old = expenses.find((e) => e.id === id);
      if (old?.recurringId) {
        const nextRules = skipRecurringMonth(rules, old.recurringId, old.date.slice(0, 7));
        saveRecurring(nextRules);
        setRules(nextRules);
      }
      storeExpenses(deletePersonalExpense(expenses, id), null, id);
    }
    else if (kind === "transfer") removeTransfer(id);
    else if (kind === "exchange") storeExchanges(deleteExchange(exchanges, id), null, id);
    else if (kind === "personal-income") {
      const income = incomes.find((i) => i.id === id);
      if (income) removeIncome(income);
    }
    else if (kind === "account-adjustment") {
      const next = removeAdjustment(loadAccountsBook(), id);
      saveAccountsBook(next);
      setBook(next);
    }
    setChanging(null);
  }

  // ---- 💸 تحويل الأموال (remittances.ts) ----
  // Its الكاش legs are cash entries carrying the transfer's id: rewritten whole on every change.
  function storeRemittances(next: RemittanceList, changed: Remittance | null, removedId?: string) {
    let cash = loadCashEntries();
    const id = changed?.id ?? removedId;
    if (id) cash = removeLinkedCashEntries(cash, id);
    if (changed) {
      for (const entry of remittanceCashEntries(changed)) {
        const posted = recordCashEntry(cash, entry);
        if (posted.ok) cash = posted.entries;
      }
    }
    saveCashEntries(cash);
    saveRemittances(next);
    setRemittances(next);
    setCashVersion((v) => v + 1);
  }

  // ---- 🔁 تحويل بين حساباتي والكاش: a الكاش side is a cash entry carrying the transfer's id ----
  function saveTransfer(input: TransferInput): string | null {
    const result = addAccountTransfer(book, input);
    if (!result.ok) return result.message;
    const refused = askBinance({ ...input, accountId: input.fromAccountId }, "🔁 تحويل بين حساباتك");
    if (refused) return refused;
    const other = book.accounts.find((a) => a.id === (input.toAccountId === CASH_PLACE ? input.fromAccountId : input.toAccountId));
    const cashInput = transferCashEntry(result.transfer, other?.name ?? "");
    if (cashInput) {
      let error: string | null = null;
      updateCash((cash) => {
        const posted = recordCashEntry(cash, cashInput);
        if (!posted.ok) {
          error = posted.message;
          return cash;
        }
        return posted.entries;
      });
      if (error) return error;
    }
    saveAccountsBook(result.book);
    setBook(result.book);
    return null;
  }

  function removeTransfer(id: string) {
    updateCash((cash) => removeLinkedCashEntries(cash, id));
    const next = deleteAccountTransfer(book, id);
    saveAccountsBook(next);
    setBook(next);
  }

  // ---- 💱 شراء عملة (lib/exchanges.ts): its الكاش sides are cash entries carrying its id ----
  function storeExchanges(next: ExchangeList, changed: Exchange | null, removedId?: string) {
    let cash = loadCashEntries();
    const id = changed?.id ?? removedId;
    if (id) cash = removeLinkedCashEntries(cash, id);
    if (changed) {
      for (const entry of exchangeCashEntries(changed)) {
        const posted = recordCashEntry(cash, entry);
        if (posted.ok) cash = posted.entries;
      }
    }
    saveCashEntries(cash);
    saveExchanges(next);
    setExchanges(next);
    setCashVersion((v) => v + 1);
  }

  function addRemittance(input: Parameters<typeof createRemittance>[1]): string | null {
    const result = createRemittance(remittances, input);
    if (!result.ok) return result.message;
    const refused = askBinance(remittanceTakes(result.remittance), "💸 حوالة لزبون");
    if (refused) return refused;
    storeRemittances(result.list, result.remittance);
    return null;
  }

  function payRemittance(id: string, input: { amount: number; date: string; accountId: string }): string | null {
    const result = addRemittancePayment(remittances, id, input);
    if (!result.ok) return result.message;
    storeRemittances(result.list, result.list.find((r) => r.id === id) ?? null);
    return null;
  }

  function editRemittance(id: string, input: Parameters<typeof createRemittance>[1]): string | null {
    const result = updateRemittance(remittances, id, input);
    if (!result.ok) return result.message;
    const refused = askBinance(remittanceTakes(result.remittance), "💸 حوالة لزبون", remittanceTakes(remittances.find((r) => r.id === id)));
    if (refused) return refused;
    storeRemittances(result.list, result.remittance);
    return null;
  }

  function removeRemittancePayment(id: string, paymentId: string) {
    const next = deleteRemittancePayment(remittances, id, paymentId);
    storeRemittances(next, next.find((r) => r.id === id) ?? null);
  }

  function removeRemittance(id: string) {
    storeRemittances(deleteRemittance(remittances, id), null, id);
  }

  // ---- 🔄 البداية من جديد / 🗑️ حذف الكل ----
  // One permanent button (Oct 2026), one correction per place - nothing is deleted; «↩️» undoes every
  // press at once. 🔄 his Oct 12 2026 rule: this button zeroes الكاش, the banks / wallets and KAST - nothing else.
  // Profits, the representatives, the devices and their D's are never touched by it.
  async function resetProfits() {
    const ok = await askDeleteCode(
      "تصفير الكاش والبنوك والمحافظ إلى 0 اليوم؟\n\n• الكاش وكل البنوك والمحافظ وبطاقة KAST تصير 0 (قيد تصحيح، ليس مصروفًا).\n• لا يمس المندوبين ولا الأجهزة ولا D ولا الديون ولا الأرباح.\n• «↩️ إرجاع كل شيء كما كان» يعيده.",
    );
    if (!ok) return;
    const day = today();
    // الكاش → 0
    const ledger = loadLedgerStore();
    const cashBalance = computeCashBalanceByCurrency(cashInHandEntries(loadCashEntries(), ledger, book));
    saveCashEntries(resetCashToZero(loadCashEntries(), cashBalance, day));
    setCashResetOn(hasCashReset(loadCashEntries()));
    // every bank / wallet → 0
    const zeroedBook = zeroAccountsBalances(book, accountBalances, day);
    saveAccountsBook(zeroedBook);
    setBook(zeroedBook);
    // 💳 KAST → 0
    const cardList = zeroCardBalance(loadCardTopUps(), currentCardBalanceUsd(ledger), day);
    saveCardTopUps(cardList);
    setCardResetOn(hasCardReset(cardList));
    setCashVersion((v) => v + 1);
  }

  // ↩️ Undoes the cash / banks / wallets / KAST corrections only - never the representatives (his Oct 12
  // 2026 rule); the profits' start day is managed in الإعدادات / التقارير.
  async function undoResetProfits() {
    if (!(await askDeleteCode("إرجاع الكاش والبنوك والمحافظ كما كانت قبل التصفير؟\n\nلا يمس المندوبين ولا الأجهزة ولا D."))) return;
    saveCashEntries(undoCashReset(loadCashEntries()));
    setCashResetOn(false);
    const restoredBook = undoAccountsReset(book);
    saveAccountsBook(restoredBook);
    setBook(restoredBook);
    saveCardTopUps(undoCardReset(loadCardTopUps()));
    setCardResetOn(false);
    setCashVersion((v) => v + 1);
  }

  // ↩️ ارجاع الكاش إلى 0: a correction entry per currency offsets الكاش to 0 (undoable, nothing deleted).
  async function resetCash() {
    const ledger = loadLedgerStore();
    const balance = computeCashBalanceByCurrency(cashInHandEntries(loadCashEntries(), ledger, book));
    if (!Object.values(balance).some((v) => Math.abs(v) >= 0.005)) {
      window.alert("الكاش 0 بالفعل.");
      return;
    }
    if (!(await askDeleteCode("إرجاع الكاش إلى 0؟\n\n• يُسجَّل قيد تصحيح يجعل رصيد الكاش 0 اليوم.\n• لا يُحذف شيء، ولا يُحسب كمصروف.\n• «↩️ تراجع عن تصفير الكاش» يعيده."))) return;
    saveCashEntries(resetCashToZero(loadCashEntries(), balance, today()));
    setCashResetOn(true);
    setCashVersion((v) => v + 1);
  }

  async function wipeEverything() {
    const ok = await askDeleteCode(
      "⚠️ حذف كل المعاملات وتصفير كل الحسابات؟\n\n• تُحذف كل الشحنات والدفعات والكاش والفواتير وحركات المخزون والمصاريف والدخل والديون وتسويات المناديب وشحن البطاقة والديون السابقة.\n• تصير كل الأرصدة 0 (البنوك والمحافظ تبقى برصيد 0).\n• تبقى الأجهزة والزبائن والمناديب والموردون والأصناف والإعدادات.\n• تُحفظ نسخة استرجاع على الهاتف: «↩️ استرجاع ما حُذف» يعيد كل شيء.",
    );
    if (!ok) return;
    const result = wipeAllTransactions(window.localStorage, today());
    if (!result.ok) {
      window.alert(result.message);
      return;
    }
    requestDataReload();
  }

  async function restoreWiped() {
    if (!wipeUndo || !(await askDeleteCode(`استرجاع كل ما حُذف يوم ${wipeUndo.at.slice(0, 10)}؟ ما سجّلته بعده في نفس الأماكن يُستبدل بالقديم.`))) return;
    const result = undoWipe(window.localStorage);
    if (!result.ok) {
      window.alert(result.message);
      return;
    }
    requestDataReload();
  }

  // ---- 📊 the dashboard (lib/moneyDashboard.ts + the finance dashboard moved from the reports) ----
  const dashData = useMemo(
    () => (loaded ? assembleFinanceDashboard(loadFinanceStores(), accounts, today()) : null),
    // Read from storage: recomputed whenever a record here changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, accounts, rates, book, incomes, expenses, debts, cashVersion, inboxVersion, remittances, exchanges],
  );
  const summary = useMemo(() => buildMoneySummary(wealth), [wealth]);
  const holdings = useMemo(() => buildCurrencyHoldings(wealth, rates), [wealth, rates]);
  const customerDebts = useMemo(() => (dashData ? buildCustomerDebts(dashData.books.debtors, dashData.books.promises, rates, today()) : null), [dashData, rates]);
  const placeName = (id: string) => (id === CASH_PLACE ? "💵 الكاش" : id === CARD_PLACE ? "💳 KAST" : (() => {
    const a = book.accounts.find((x) => x.id === id);
    return a ? `${a.icon} ${a.name}` : id;
  })());
  const moneyAlerts = useMemo(() => {
    const day = today();
    const soon = new Date(Date.parse(`${day}T00:00:00Z`) + 3 * 86_400_000).toISOString().slice(0, 10);
    return buildMoneyAlerts({
      wealth,
      lowLines: wealth.lines.filter(lineIsLow).map((l) => l.key),
      placeBalances,
      placeName,
      unsetPlaces: book.accounts.filter((a) => a.balanceSet === false).map((a) => ({ id: a.id, name: `${a.icon} ${a.name}` })),
      pendingNotices: pending.length,
      missingRates: summary.missing,
      dueSoon: (customerDebts?.rows ?? []).filter((r) => r.upcoming > 0 && r.nextDue && r.nextDue >= day && r.nextDue <= soon).map((r) => ({ name: r.name, amount: r.upcoming, currency: r.currency, date: r.nextDue! })),
      today: day,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wealth, lowNow, placeBalances, book, pending, summary, customerDebts]);
  const searchIndex = useMemo(() => {
    if (!searchText.trim()) return [];
    const placeLabel = (id: string) => (id === CASH_PLACE ? "الكاش" : book.accounts.find((a) => a.id === id)?.name ?? "حساب");
    return buildMoneySearchIndex({
      wealth,
      holdings,
      accounts: book.accounts,
      incomes: incomes.map((r) => ({ ...r, category: incomeCategoryOf(r.categoryId, incomeCats).name })),
      expenses: expenses.map((r) => ({ id: r.id, amount: r.amount, currencyCode: r.currencyCode, date: r.date, note: r.note, category: categoryOf(r.categoryId, expenseCats).name })),
      transfers: (book.transfers ?? []).map((t) => ({ ...t, from: placeLabel(t.fromAccountId), to: placeLabel(t.toAccountId) })),
      cash: listStandaloneCashEntries(loadCashEntries()).filter((c) => c.kind === "in" || c.kind === "out").map((c) => ({ id: c.id, kind: c.kind as "in" | "out", amount: c.amount, currencyCode: c.currencyCode, date: c.date, category: c.category, note: c.note })),
      exchanges,
      remittances: remittances.map((r) => ({ id: r.id, client: r.client, beneficiary: r.beneficiary, amount: r.amount, currency: r.inCurrency, date: r.date, note: r.note })),
      clients: listClients(loadClientStore()),
      suppliers: listSuppliers(loadSupplierStore()),
      reps: listRepresentatives(loadRepresentativeStore()),
      homeHref: homeSearchHref,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText === "", wealth, holdings, book, incomes, expenses, exchanges, remittances, incomeCats, expenseCats, cashVersion]);
  const searchHits = useMemo(() => searchMoney(searchIndex, searchText), [searchIndex, searchText]);

  /** Opens what an alert / a search hit / a card is about. */
  function openTarget(target: MoneyTarget | { kind: "inbox" }) {
    if (target.kind === "line") {
      const line = wealth.lines.find((l) => l.key === target.key);
      if (line) setOpenLine(line);
      else reveal(sectionOfLine(target.key));
    } else if (target.kind === "place") setStatementOf(target.id);
    else if (target.kind === "section") reveal(target.id);
    else if (target.kind === "tab") {
      chooseTab(target.tab);
      reveal("records");
    } else if (target.kind === "href") window.location.assign(target.href);
    else setInboxOpen(true);
  }
  function pickHit(hit: MoneySearchItem) {
    setSearchText("");
    openTarget(hit.target);
  }
  function openSummary(key: SummaryKey) {
    if (key === "available") reveal("wallets");
    else if (key === "receivables") reveal("receivables", "customers", "reps");
    else if (key === "obligations") reveal("starlink", "customers", "suppliers", "reps");
    else reveal("currencies");
  }
  const openLineSheet = (line: WealthLine) => setOpenLine(line);
  const manageAccounts = () => setOpenLine({ key: "banks", icon: "🏦", label: "البنوك والمحافظ", kind: "have", mru: 0, items: [], byCurrency: {} });
  const sectionTotal = (id: MoneySectionId) => {
    const lines = sectionLines(wealth, id);
    if (lines.length === 0) return undefined;
    const total = lines.reduce((sum, l) => sum + (l.kind === "owe" ? -l.mru : l.mru), 0);
    return Math.abs(total) < 0.5 ? undefined : `${total < 0 ? "-" : ""}≈ ${formatAmount(Math.round(Math.abs(total)))}`;
  };
  const alertCount = moneyAlerts.length;

  const hero = (
    <>
      <div className="report-period-row money-period-row">
        {choices.slice(0, 2).map((p) => (
          <button key={p.from + p.to} type="button" className={`report-period-btn${samePeriod(p, period) ? " report-period-btn-active" : ""}`} onClick={() => (setPeriod(p), setPickingDay(false))}>
            {p.label}
          </button>
        ))}
        <button
          type="button"
          className={`report-period-btn${period.kind === "day" && !choices.some((p) => samePeriod(p, period)) ? " report-period-btn-active" : ""}`}
          onClick={() => setPickingDay(!pickingDay)}
        >
          📅 {period.kind === "day" && !choices.some((p) => samePeriod(p, period)) ? period.label : "تاريخ"}
        </button>
        {choices.slice(2).map((p) => (
          <button key={p.from + p.to} type="button" className={`report-period-btn${samePeriod(p, period) ? " report-period-btn-active" : ""}`} onClick={() => (setPeriod(p), setPickingDay(false))}>
            {p.label}
          </button>
        ))}
      </div>
      {pickingDay && (
        <div className="money-day-pick">
          <span>اختر اليوم:</span>
          <DateInput
            className="search-input"
            value={period.kind === "day" ? period.from : today()}
            onChange={(e) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                setPeriod(dayPeriod(e.target.value, today()));
                setPickingDay(false);
              }
            }}
          />
        </div>
      )}

      <div className={`net-hero money-hero${left.leftMru < 0 ? " is-loss" : ""}`}>
        <span className="net-hero-label">يبقى لك {period.phrase}</span>
        <strong className="net-hero-value">
          <bdi dir="ltr">{mru(left.leftMru)}</bdi> <small>أوقية</small>
        </strong>
        <ul className="money-lines">
          <Line icon="📈" label="أرباح عملك (الصافي)" value={left.businessMru} />
          {left.remittanceMru !== 0 && <Line icon="💸" label="أرباح التحويل" value={left.remittanceMru} />}
          <Line icon="💵" label="دخلك" value={left.incomeMru} />
          <Line icon="🧾" label="مصروفاتك" value={left.expenseMru} minus />
        </ul>
      </div>

    </>
  );

  return (
    <PlaceBalancesContext.Provider value={balanceContext}>
    <main className="home money-page">
      <div className="page-title-row">
        <h1 className="section-title">💰 حسابي</h1>
        <Link href="/reports" className="report-card-note">
          التقارير ←
        </Link>
      </div>

      <MoneySearchBox text={searchText} onText={setSearchText} hits={searchHits} onPick={pickHit} />

      <SummaryCards summary={summary} onOpenSection={openSummary} />
      {lineShown && <button type="button" className="bank-inbox-open money-line-open" data-tour="money-line" onClick={() => setLineOpen(true)}>
        📌 أظهر رصيدي على الشاشة دائمًا
        <strong>‹</strong>
      </button>}
      {lineOpen && <MoneyLineSheet onClose={() => setLineOpen(false)} />}
      {missing.length > 0 && (
        <p className="settings-hint">
          لم تُحتسب مبالغ بعملات بلا سعر: {missing.join("، ")} - <Link href="/currencies">سجّل أسعارها</Link>.
        </p>
      )}

      <MoneySection id="wallets" open={isOpen("wallets")} onToggle={() => toggle("wallets")} badge={sectionTotal("wallets")} tour="money-wealth">
        <WealthLineList lines={sectionLines(wealth, "wallets")} onOpen={openLineSheet} isLow={lineIsLow} />
        <BankFees view={bankFees(expenses, today())} placeName={(id) => { const a = book.accounts.find((x) => x.id === id); return a ? `${a.icon} ${a.name}` : "💵 الكاش"; }} />
        <button type="button" className="text-action money-manage-accounts" onClick={manageAccounts}>
          🏦 إدارة البنوك والمحافظ (إضافة / تصحيح رصيد)
        </button>
      </MoneySection>

      <MoneySection id="transfers" open={isOpen("transfers")} onToggle={() => toggle("transfers")} badge={(book.transfers?.length ?? 0) + exchanges.length + remittances.length || undefined}>
        <p className="settings-hint">التحويل بين حساباتك ينقل المال من مكان إلى آخر - ليس دخلًا ولا مصروفًا، ولا يغيّر «المال المتاح».</p>
        <TransferSection
          accounts={book.accounts}
          transfers={book.transfers ?? []}
          onSave={saveTransfer}
          onDelete={removeTransfer}
        />

        <ExchangeSection
          list={exchanges}
          accounts={book.accounts}
          onSave={(input) => {
            const result = createExchange(exchanges, input);
            if (!result.ok) return result.message;
            const refused = askBinance(exchangeTakes(result.exchange), "💱 شراء عملة");
            if (refused) return refused;
            storeExchanges(result.list, result.exchange);
            return null;
          }}
          onEdit={(id, input) => {
            const result = updateExchange(exchanges, id, input);
            if (!result.ok) return result.message;
            const refused = askBinance(exchangeTakes(result.exchange), "💱 شراء عملة", exchangeTakes(exchanges.find((e) => e.id === id)));
            if (refused) return refused;
            storeExchanges(result.list, result.exchange);
            return null;
          }}
          onDelete={(id) => storeExchanges(deleteExchange(exchanges, id), null, id)}
        />

        <RemittanceSection
          costs={exchangeCosts}
          list={remittances}
          accounts={book.accounts}
          rates={rates}
          month={month}
          since={profitReset?.date}
          onSave={addRemittance}
          onPay={payRemittance}
          onDelete={removeRemittance}
          onEdit={editRemittance}
          onDeletePayment={removeRemittancePayment}
        />
      </MoneySection>

      <MoneySection id="currencies" open={isOpen("currencies")} onToggle={() => toggle("currencies")} badge={holdings.length ? `${holdings.length}` : undefined}>
        <CurrenciesBody holdings={holdings} onRates={() => window.location.assign("/currencies")} />
      </MoneySection>

      <MoneySection id="customers" open={isOpen("customers")} onToggle={() => toggle("customers")} badge={sectionTotal("customers")}>
        <WealthLineList lines={sectionLines(wealth, "customers")} onOpen={openLineSheet} empty="لا ديون مع الزبائن الآن." />
        <Link href="/clients" className="text-action">
          👥 صفحة الزبائن ←
        </Link>
      </MoneySection>


      {shownLine && (
        <PartySheet title={`${shownLine.icon} ${shownLine.label}`} onClose={() => setOpenLine(null)}>
          {shownLine.key === "banks" ? (
            <AccountsManager
              book={book}
              balances={accountBalances}
              onStatement={setStatementOf}
              onAdd={(input) => {
                const result = addMoneyAccount(book, input);
                if (!result.ok) return result.message;
                saveAccountsBook(result.book);
                setBook(result.book);
                return null;
              }}
              onCorrect={(account, actual) => {
                if (account.balanceSet === false) {
                  const first = setOpeningBalance(book, account.id, actual, today());
                  if (!first.ok) return first.message;
                  saveAccountsBook(first.book);
                  setBook(first.book);
                  return null;
                }
                const ledger = loadLedgerStore();
                const flows = loadAccountFlows(ledger, account, personalFlows(incomes, expenses, debts), book.accounts);
                const result = correctBalance(book, account, flows, actual, today());
                if (!result.ok) return result.message;
                saveAccountsBook(result.book);
                setBook(result.book);
                return null;
              }}
              onDelete={(account) => {
                const next = deleteMoneyAccount(book, account.id);
                saveAccountsBook(next);
                setBook(next);
              }}
              onDeleteTransfer={(id) => {
                // A transfer with الكاش takes its cash entry with it.
                updateCash((cash) => removeLinkedCashEntries(cash, id));
                const next = deleteAccountTransfer(book, id);
                saveAccountsBook(next);
                setBook(next);
              }}
            />
          ) : (
            <WealthLineDetail line={shownLine} />
          )}
          {shownLine.places?.map((place) => (
            <button key={place.id} type="button" className="dialog-primary" onClick={() => setStatementOf(place.id)}>
              📄 كشف حساب {place.id === CASH_PLACE ? "الكاش" : place.name}
            </button>
          ))}
          {shownLine.key.startsWith("cash") && <p className="settings-hint">الكاش كما في صفحة «الكاش»، بدون دفعات الزبائن التي دخلت تطبيقاً بنكياً مربوطاً بطريقتها.</p>}
          {shownLine.key === "starlink" && <p className="settings-hint">شحنات D والديون السابقة التي لم تُدفع لستارلينك بعد (بالدولار).</p>}
        </PartySheet>
      )}

      {statement && (
        <PartySheet title={`📄 كشف حساب ${statement.place.icon} ${statement.place.name}`} onClose={() => setStatementOf(null)}>
          <PlaceStatement
            ledger={statement}
            account={book.accounts.find((a) => a.id === statement.place.id)}
            pending={statementPending}
            thresholds={statementThresholds}
            onThreshold={(currency, value) => changeThreshold(statement.place.id, currency, value)}
            onCorrect={statement.place.id === CARD_PLACE ? undefined : (currency, actual) => correctPlace(statement.place.id, currency, actual)}
            onChange={(row, amount) => setChanging({ row, amount })}
          />
        </PartySheet>
      )}

      {changing && statement && (
        <PartySheet title="✏️ غيّر العملية" onClose={() => setChanging(null)}>
          {changingExpense ? (
            <ExpenseForm
              accounts={book.accounts}
              categoryId={changingExpense.categoryId}
              categories={allCategories(expenseCats).map((c) => ({ ...c, name: categoryPath(expenseCats, c.id) }))}
              editing={changingExpense}
              onSave={(input) => {
                const result = editPersonalExpense(expenses, changingExpense.id, input);
                if (!result.ok) return result.message;
                const refused = askBinance(result.expense, "🧾 مصروف شخصي", changingExpense);
                if (refused) return refused;
                storeExpenses(result.list, result.expense);
                setChanging(null);
                return null;
              }}
              onDelete={() => {
                if (window.confirm("حذف هذا المصروف؟ يرجع المال إلى مكانه.")) deleteChanged(changing.row);
              }}
            />
          ) : (
            <ChangeOperation row={changing.row} amount={changing.amount} place={statement.place.name} onDelete={() => deleteChanged(changing.row)} />
          )}
        </PartySheet>
      )}

      {inboxOpen && (
        <PartySheet
          title={picked ? "📩 أكّد العملية" : "📩 عمليات البنوك"}
          onClose={() => {
            setPicked(null);
            setInboxOpen(false);
          }}
        >
          {picked && confirmData ? (
            <>
              <button type="button" className="btn-icon" onClick={() => setPicked(null)}>
                → القائمة
              </button>
              <SuggestionConfirm
                key={picked.id}
                suggestion={picked}
                data={confirmData}
                onSave={(input, remember) => confirmSuggestion(picked, input, remember)}
                rule={ruleFor(bankRules, picked)}
                onApplyRule={() => {
                  const r = readySuggestions([picked], bankRules, book.accounts)[0];
                  return r ? confirmSuggestion(picked, r.input) : "الحساب في القاعدة لم يعد موجوداً";
                }}
                onReject={() => {
                  storeInbox(decideSuggestion(inbox, picked.id, "rejected", undefined));
                  setPicked(null);
                }}
              />
            </>
          ) : (
            <BankInboxList
              pending={pending}
              decided={decided}
              onPick={setPicked}
              onReopen={(s) => storeInbox(reopenSuggestion(inbox, s.id))}
              ready={readyLabels}
              onConfirmReady={confirmAllReady}
              rules={bankRules}
              onDeleteRule={(r) => storeRules(deleteRule(bankRules, r.number, r.direction))}
            />
          )}
        </PartySheet>
      )}


      {/* ⋯ Everything else, folded (his Oct 22 2026 «اجعلهم تحت مطويين»). */}
      <details className="money-more" open={moreOpen} onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>
          <span>⋯ المزيد</span>
          <small>التنبيهات · يبقى لك · ستارلينك · الموردون · المندوبون · المستحقات · الدخل والمصروف</small>
        </summary>
      <MoneySection id="alerts" open={isOpen("alerts")} onToggle={() => toggle("alerts")} badge={alertCount || undefined} tone={moneyAlerts.some((a) => a.severity === "critical") ? "bad" : alertCount ? "warn" : undefined}>
        <MoneyAlertsList alerts={moneyAlerts} onOpen={(a) => openTarget(a.target)} />
      </MoneySection>

      <MoneySection id="period" open={isOpen("period")} onToggle={() => toggle("period")} badge={`${left.leftMru < 0 ? "-" : ""}${formatAmount(Math.round(Math.abs(left.leftMru)))}`} tone={left.leftMru < 0 ? "bad" : "good"}>
        {hero}
      </MoneySection>

      <MoneySection id="starlink" open={isOpen("starlink")} onToggle={() => toggle("starlink")} badge={sectionTotal("starlink")} tone="warn">
        <WealthLineList lines={sectionLines(wealth, "starlink")} onOpen={openLineSheet} empty="لا ديون لستارلينك الآن." />
        <Link href="/starlink" className="text-action">
          🛰️ ستارلينك والبطاقة (سداد D) ←
        </Link>
      </MoneySection>

      <MoneySection id="suppliers" open={isOpen("suppliers")} onToggle={() => toggle("suppliers")} badge={sectionTotal("suppliers")} tone="warn">
        <WealthLineList lines={sectionLines(wealth, "suppliers")} onOpen={openLineSheet} empty="لا شيء عليك للموردين الآن." />
        <Link href="/clients" className="text-action">
          🏭 صفحة الموردين ←
        </Link>
      </MoneySection>

      <MoneySection id="reps" open={isOpen("reps")} onToggle={() => toggle("reps")} badge={sectionTotal("reps")}>
        <WealthLineList lines={sectionLines(wealth, "reps")} onOpen={openLineSheet} empty="لا أرصدة مع المندوبين الآن." />
        <Link href="/representatives" className="text-action">
          🧑‍💼 صفحة المندوبين ←
        </Link>
      </MoneySection>

      <MoneySection id="receivables" open={isOpen("receivables")} onToggle={() => toggle("receivables")} badge={sectionTotal("receivables")} tone="good">
        <WealthLineList lines={sectionLines(wealth, "receivables")} onOpen={openLineSheet} empty="لا شيء لك عند أحد الآن." />
        {customerDebts && customerDebts.totalMru > 0.5 && (
          <div className="money-aging">
            <strong>ديون الزبائن حسب عمرها</strong>
            <ul className="money-aging-list">
              {FINE_BUCKET_LABELS.map((b) => {
                const value = customerDebts.bucketsMru[b.key];
                const pct = customerDebts.totalMru > 0 ? Math.max(0, (value / customerDebts.totalMru) * 100) : 0;
                return (
                  <li key={b.key} className={`money-aging-${b.key}`}>
                    <span>{b.label}</span>
                    <span className="money-aging-bar" aria-hidden="true">
                      <i style={{ width: `${pct}%` }} />
                    </span>
                    <bdi dir="ltr">≈ {formatAmount(Math.round(value))}</bdi>
                  </li>
                );
              })}
            </ul>
            {(customerDebts.overdueMru > 0.5 || customerDebts.upcomingMru > 0.5) && (
              <p className="settings-hint">
                {customerDebts.overdueMru > 0.5 && (
                  <>
                    ⏰ متأخر عن موعده: <bdi dir="ltr">≈ {formatAmount(Math.round(customerDebts.overdueMru))}</bdi> أوقية.{" "}
                  </>
                )}
                {customerDebts.upcomingMru > 0.5 && (
                  <>
                    📆 بموعد قادم: <bdi dir="ltr">≈ {formatAmount(Math.round(customerDebts.upcomingMru))}</bdi> أوقية.
                  </>
                )}
              </p>
            )}
          </div>
        )}
      </MoneySection>

      <MoneySection id="records" open={isOpen("records")} onToggle={() => toggle("records")}>
        <div className="report-tabs" role="tablist" aria-label="حسابي">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`report-tab${tab === t.id ? " report-tab-active" : ""}`} onClick={() => chooseTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === "income" && (
          <>
            <IncomeTab
              accounts={sources}
              month={month}
              period={period}
              incomes={incomes}
              custom={incomeCats}
              rates={rates}
              openNew={newRecord}
              onOpened={consumed}
              onSave={saveIncomeRecord}
              onDelete={removeIncome}
              onAddCategory={(name, icon, parentId) => {
                const result = addIncomeCategory(incomeCats, name, icon, parentId);
                if (!result.ok) return result.message;
                saveIncomeCategories(result.list);
                setIncomeCats(result.list);
                return null;
              }}
              onRemoveCategory={(id) => {
                const next = removeIncomeCategory(incomeCats, id);
                saveIncomeCategories(next);
                setIncomeCats(next);
              }}
            />
            <RecurringSection accounts={sources} kind="income" rules={rules} incomeCustom={incomeCats} expenseCustom={expenseCats} onAdd={addRule} onDelete={removeRule} />
          </>
        )}

        {tab === "expense" && (
          <>
            <PersonalExpensesTab
              accounts={sources}
              openNew={newRecord}
              onOpened={consumed}
              expenses={expenses}
              custom={expenseCats}
              rates={rates}
              onChange={(list, custom) => {
                // A 🔁 expense deleted: that month stays without it.
                let nextRules = rules;
                for (const old of expenses) {
                  if (old.recurringId && !list.some((e) => e.id === old.id)) nextRules = skipRecurringMonth(nextRules, old.recurringId, old.date.slice(0, 7));
                }
                if (nextRules !== rules) {
                  saveRecurring(nextRules);
                  setRules(nextRules);
                }
                setExpenses(list);
                setExpenseCats(custom);
                setCashVersion((v) => v + 1);
              }}
            />
            <RecurringSection accounts={sources} kind="expense" rules={rules} incomeCustom={incomeCats} expenseCustom={expenseCats} onAdd={addRule} onDelete={removeRule} />
          </>
        )}
        {tab === "business" && (
          <BusinessExpensesTab
            accounts={sources}
            reps={listRepresentatives(loadRepresentativeStore())}
            rates={rates}
            expenses={businessList}
            tree={businessTree}
            onChange={(list, tree) => {
              setBusinessList(list);
              setBusinessTree(tree);
              setCashVersion((v) => v + 1);
            }}
          />
        )}
      </MoneySection>

      <MoneySection id="reset" open={isOpen("reset")} onToggle={() => toggle("reset")} tour="money-fresh-start">
        <div className="money-danger">
          {profitReset && (
            <p className="settings-hint">
              آخر بداية: <bdi dir="ltr">{profitReset.date}</bdi> - الأرباح والخسائر تُحسب منها.
            </p>
          )}
          <button type="button" className="dialog-secondary" onClick={() => void resetProfits()}>
            🔄 تصفير الكاش والبنوك والمحافظ إلى 0 (لا يمس المندوبين ولا الأجهزة ولا D)
          </button>
          <button type="button" className="dialog-secondary" onClick={() => void resetCash()}>
            💵 إرجاع الكاش إلى 0 فقط
          </button>
          {(cashResetOn || cardResetOn || hasAccountsReset(book)) && (
            <button type="button" className="dialog-secondary" onClick={() => void undoResetProfits()}>
              ↩️ إرجاع الكاش والبنوك كما كانت (قبل التصفير)
            </button>
          )}
          <button type="button" className="dialog-danger" onClick={() => void wipeEverything()}>
            🗑️ حذف كل المعاملات وتصفير كل الحسابات
          </button>
          {wipeUndo && (
            <button type="button" className="dialog-secondary" onClick={() => void restoreWiped()}>
              ↩️ استرجاع ما حُذف يوم <bdi dir="ltr">{wipeUndo.at.slice(0, 10)}</bdi>
            </button>
          )}
        </div>
      </MoneySection>
      </details>

      {/* 📩 the bank notices: a small button at the very bottom (his choice). */}
      <div className="money-bank-bottom">
          <Link href="/transfers" className="bank-inbox-open">📥 لقطات التحويل من واتساب</Link>
          <BankInboxCard
          pending={pending.length}
          enabled={notifEnabled}
          onOpen={() => setInboxOpen(true)}
          onEnable={() => {
            void openKastNotificationAccess();
            window.setTimeout(() => void notificationReaderStatus().then(setReader), 4000);
          }}
          down={readerProblem(reader) === "down"}
          lastSeen={reader ? lastSeenText(reader.lastSeenAt) : undefined}
          restartNote={readerNote}
          onRestart={() => {
            setReaderNote("⏳ يعيد التشغيل…");
            void restartNotificationReader().then((status) => {
              setReader(status);
              if (readerProblem(status) !== "down") {
                setReaderNote(null);
                void drainBankNotices(ownNumbersRef.current).then((result) => result && setInbox(result.inbox));
                return;
              }
              setReaderNote("لم يرجع. في الشاشة التي ستفتح: أطفئ STAR NET ثم شغّله من جديد، ثم ارجع هنا.");
              void openKastNotificationAccess();
            });
          }}
        />
      </div>

      {/* ➕ like the home screen's: a new income / expense / debt for the open tab (long-press pins it). */}
      <div className="home-fab">
        <button
          type="button"
          className="home-fab-button money-fab-button"
          aria-label="إضافة"
          title="إضافة"
          data-shortcut-route={ADD_MONEY_ROUTE}
          onClick={startNew}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>
    </main>
    </PlaceBalancesContext.Provider>
  );
}
