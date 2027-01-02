"use client";

import { useKeptState } from "@/lib/dataReload";
import { ReactNode, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ADD_EXPENSE_ROUTE, parseAddExpense, SAME_PAGE_ROUTE_EVENT } from "@/lib/shortcuts";
import { StarlinkAccountSummary } from "@starnet/shared";
import { demoAccounts } from "@/lib/demoData";
import { isDemoMode, isLoggedIn } from "@/lib/settingsStore";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { listAccounts } from "@/lib/apiClient";
import { LEDGER_CURRENCY_LABELS, LedgerByAccount, LedgerCurrency, loadLedgerStore } from "@/lib/ledgerStore";
import { inWindow, previousWindow, rangeLabel, rangeWindow, windowSeries, type RangeSpan, type ReportRange } from "@/lib/reportRange";
import { ReportRangeBar } from "@/components/ReportRangeBar";
import { shipmentProfitDate } from "@/lib/accountingStore";
import { debtFlowsIn } from "@/lib/debtFlows";
import { buildReportsPdf } from "@/lib/reportsPdf";
import { exportPrintablePdf } from "@/lib/pdfExport";
import { computeItemSalesTotals, computeTotalReceivablesByCurrency } from "@/lib/storeReports";
import { invoiceTotal } from "@/lib/invoiceStore";
import { ClientStore, getClient, listClients, loadClientStore } from "@/lib/clientStore";
import { formatAmount } from "@/lib/formatAmount";
import { InvoiceList, loadInvoices } from "@/lib/invoiceStore";
import { getStoreItem, listStoreItems, loadStoreItems, loadStoreTransactions, StoreItemRegistry, StoreTransactionList } from "@/lib/storeStore";
import { CashEntryList, loadCashEntries } from "@/lib/cashStore";
import { computeRepSharesMru, listRepresentatives, loadRepresentativeStore, loadRepSettlements, RepresentativeStore, RepSettlementList, saveRepresentativeStore } from "@/lib/repStore";
import { sumProfitMru } from "@/lib/profitMru";
import { CurrencyStore, loadCurrencyStore } from "@/lib/currencyStore";
import { MonthClosingSection } from "@/components/MonthClosingSection";
import { entriesAfterProfitReset, loadProfitReset, ProfitReset, saveProfitReset, startProfitFresh, undoProfitFresh } from "@/lib/profitReset";
import { loadAllocationStore, AllocationsByAccount } from "@/lib/paymentAllocationStore";
import {
  buildProfitRows,
  groupProfitDays,
  HiddenProfitDays,
  hideProfitDay,
  loadHiddenProfitDays,
  saveHiddenProfitDays,
  showProfitDay,
  withoutHiddenProfitDays,
} from "@/lib/profitStatement";
import { ProfitStatement } from "@/components/ProfitStatement";
import { askDeleteCode } from "@/components/DeleteCodePrompt";
import { loadClientProfitResets, profitResetByAccount } from "@/lib/clientBulk";
import { computeDebtAging } from "@/lib/debtAging";
import { loadPartyAdjustments, PartyAdjustmentList } from "@/lib/partyBalanceStore";
import { buildCardStatement, listCardPayments, listOpenShipmentDebts, loadCardTopUps, totalOpenDebtUsd, CardTopUpList } from "@/lib/starlinkDebt";
import { listOpenPreviousDebts, loadPreviousDebts, PreviousDebtList, totalPreviousDebtUsd } from "@/lib/previousDebt";
import { buildBusinessWorkbook, xlsxFileName } from "@/lib/excelExport";
import { buildPeriodNet, monthChange } from "@/lib/netProfit";
import { loadBusinessExpenses } from "@/lib/businessExpenses";
import { dayKey as localDayKey } from "@/lib/financeDashboard";
import { loadExpenseTree } from "@/lib/expenseTreeStore";
import { loadPersonalExpenses, summarizeExpenses, type ExpenseCategory, type PersonalExpenseList } from "@/lib/personalExpenses";
import { PersonalExpensesTab } from "@/components/PersonalExpensesTab";
import { exportXlsx } from "@/lib/xlsxExport";
import { REPORT_HIT_LABELS, searchReports, type ReportHit } from "@/lib/reportSearch";
import { listSuppliers, loadSupplierStore, type SupplierStore } from "@/lib/supplierStore";
import {
  RatesFromUsd,
  shipmentProfitMru,
  rankClientProfits,
  rankDeviceProfits,
  repBalancesMru,
  SeriesPoint,
  sumToMru,
} from "@/lib/reportsView";
import { loadGoodsBook } from "@/lib/repGoods";

type ReportTab = "net" | "starlink" | "store" | "expenses" | "debts";

// Oct 16 2026 (his «التقارير صارت أسوأ، فيها الكثير ومختلطة»): «ربح الشهر» first and opened by default,
// then ستارلينك · الديون · المصروفات. «المتجر» left (its own report is in the store page) and «اليوم» too
// (it's on the home page / «خطة اليوم»).
// Oct 22 2026 (his «اجعل ربح الشهر الكل… أضف المتجر معهم»): «💰 الإجمالي» (ستارلينك → المتجر → المصروفات →
// الصافي) and «المتجر» back, every tab on the one period bar on top (lib/reportRange.ts).
const TAB_LABELS: Record<ReportTab, string> = { net: "الإجمالي", starlink: "ستارلينك", store: "المتجر", expenses: "المصروفات", debts: "الديون" };
// The bar's length (يوم / أسبوع / شهر) is remembered on the phone; the days always start from today.
const SPAN_KEY = "starnet.reportsSpan";
// The phone remembers his tab. «📊 الملخص» moved into «💰 حسابي» (his Oct 12 2026 choice): a saved
// "dash" is no longer a tab and falls back to «الصافي».
const TAB_KEY = "starnet.reportsTab2";
const TAB_IDS = Object.keys(TAB_LABELS) as ReportTab[];

function shipments(n: number): string {
  return `${n} ${n >= 3 && n <= 10 ? "شحنات" : "شحنة"}`;
}

function mru(value: number | undefined): string {
  if (value === undefined) return "—";
  return `${value < 0 ? "-" : ""}${formatAmount(Math.abs(Math.round(value)))}`;
}

export default function ReportsPage() {
  const [accounts, setAccounts] = useState<StarlinkAccountSummary[]>(demoAccounts);
  const [ledgerStore, setLedgerStore] = useState<LedgerByAccount>({});
  const [clientStore, setClientStore] = useState<ClientStore>({});
  const [invoices, setInvoices] = useState<InvoiceList>([]);
  const [storeItems, setStoreItems] = useState<StoreItemRegistry>({});
  const [storeTransactions, setStoreTransactions] = useState<StoreTransactionList>([]);
  const [cashEntries, setCashEntries] = useState<CashEntryList>([]);
  const [currencyStore, setCurrencyStore] = useState<CurrencyStore>({});
  const [repStore, setRepStore] = useState<RepresentativeStore>({});
  const [settlements, setSettlements] = useState<RepSettlementList>([]);
  const [adjustments, setAdjustments] = useState<PartyAdjustmentList>([]);
  const [topUps, setTopUps] = useState<CardTopUpList>([]);
  const [previousDebts, setPreviousDebts] = useState<PreviousDebtList>([]);
  const [profitReset, setProfitReset] = useState<ProfitReset | null>(null);
  const [hiddenDays, setHiddenDays] = useState<HiddenProfitDays>({});
  const [allocations, setAllocations] = useState<AllocationsByAccount>({});
  const [showExpected, setShowExpected] = useState(false);
  const today = localDayKey(new Date());
  const [range, setRange] = useState<ReportRange>(() => ({ span: "month", end: today }));
  function changeRange(next: ReportRange) {
    setRange(next);
    try {
      window.localStorage.setItem(SPAN_KEY, next.span);
    } catch {
      // A per-phone convenience only.
    }
  }
  const [tab, setTab] = useKeptState<ReportTab>("reports.tab", "net");
  const [supplierStore, setSupplierStore] = useState<SupplierStore>({});
  // 🔎 «ابحث عن أي شيء في STAR NET...»: typed text, and the debounced query actually searched.
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchText), 200);
    return () => window.clearTimeout(timer);
  }, [searchText]);
  const [personal, setPersonal] = useState<PersonalExpenseList>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  // 🧾 bumped by the floating button / the home-screen shortcut: opens a new expense.
  const [newExpense, setNewExpense] = useState(false);

  function startExpense() {
    chooseTab("expenses");
    setNewExpense(true);
  }

  // Opened from the 📌 shortcut ("/reports?add=expense"), or it tapped while the page is open.
  useEffect(() => {
    if (parseAddExpense(window.location.search)) {
      window.history.replaceState(null, "", window.location.pathname);
      startExpense();
    }
    const onRoute = (event: Event) => {
      const route = (event as CustomEvent<string>).detail ?? "";
      if (route.includes("?") && parseAddExpense(route.slice(route.indexOf("?")))) startExpense();
    };
    window.addEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
    return () => window.removeEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setLedgerStore(loadLedgerStore());
    setClientStore(loadClientStore());
    setInvoices(loadInvoices());
    setStoreItems(loadStoreItems());
    setStoreTransactions(loadStoreTransactions());
    setCashEntries(loadCashEntries());
    setCurrencyStore(loadCurrencyStore());
    setRepStore(loadRepresentativeStore());
    setSettlements(loadRepSettlements());
    setAdjustments(loadPartyAdjustments());
    setTopUps(loadCardTopUps());
    setPreviousDebts(loadPreviousDebts());
    setProfitReset(loadProfitReset());
    setHiddenDays(loadHiddenProfitDays());
    setAllocations(loadAllocationStore());
    // The groups first: setting them up once removes the old expenses (his choice).
    setExpenseCategories(loadExpenseTree());
    setPersonal(loadPersonalExpenses());
    setSupplierStore(loadSupplierStore());
    try {
      const saved = window.localStorage.getItem(TAB_KEY);
      if (TAB_IDS.includes(saved as ReportTab)) setTab(saved as ReportTab);
      const span = window.localStorage.getItem(SPAN_KEY);
      if (span === "day" || span === "week" || span === "month") setRange((r) => ({ ...r, span: span as RangeSpan }));
    } catch {
      // A per-phone convenience only.
    }
    if (isDemoMode()) {
      setAccounts(loadDemoAccounts(demoAccounts));
      return;
    }
    if (!isLoggedIn()) return;
    listAccounts().then(setAccounts).catch(() => {});
  }, []);

  function chooseTab(next: ReportTab) {
    setTab(next);
    try {
      window.localStorage.setItem(TAB_KEY, next);
    } catch {
      // Ignored - see above.
    }
  }

  // Display-only conversion to أوقية at today's registered rates (the records keep their currency).
  const rates = useMemo<RatesFromUsd>(() => {
    const result: RatesFromUsd = {};
    for (const [code, currency] of Object.entries(currencyStore)) result[code] = currency.rateFromUsd;
    return result;
  }, [currencyStore]);
  const mruRate = rates.MRU;
  const days = useMemo(() => rangeWindow(range), [range]);
  const periodLabel = rangeLabel(range, today);
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? "جهاز محذوف";

  // ---- ستارلينك: profit counted on the day Starlink was paid, after any "fresh start" ----
  // Each device starts from the later of the global fresh start and its client's (clientBulk.ts).
  const resetByAccount = useMemo(() => profitResetByAccount(accounts, loadClientProfitResets(), profitReset), [accounts, profitReset]);
  // 🙈 Hidden days are left out of every profit figure below (nothing is deleted).
  const visibleLedger = useMemo(() => withoutHiddenProfitDays(ledgerStore, hiddenDays), [ledgerStore, hiddenDays]);
  const profitByAccount = useMemo(() => {
    const result: Record<string, LedgerByAccount[string]> = {};
    for (const [accountId, entries] of Object.entries(visibleLedger)) {
      const reset = accountId in resetByAccount ? resetByAccount[accountId] : profitReset;
      result[accountId] = entriesAfterProfitReset(entries.filter((e) => inWindow(shipmentProfitDate(e), days)), reset ?? null);
    }
    return result;
  }, [visibleLedger, days, profitReset, resetByAccount]);
  const profitEntries = useMemo(() => Object.values(profitByAccount).flat(), [profitByAccount]);
  const openEntries = useMemo(
    () => Object.values(ledgerStore).flat().filter((e) => e.kind === "debit" && e.starlinkCost?.status === "pending"),
    [ledgerStore],
  );
  const profit = useMemo(() => (mruRate ? sumProfitMru(profitEntries, mruRate) : undefined), [profitEntries, mruRate]);
  const expected = useMemo(() => (mruRate ? sumProfitMru(openEntries, mruRate) : undefined), [openEntries, mruRate]);
  const repShares = useMemo(() => (mruRate ? computeRepSharesMru(profitEntries, mruRate).confirmed : undefined), [profitEntries, mruRate]);
  const profitChart = useMemo(() => {
    if (!mruRate) return [];
    const items: { date: string; value: number }[] = [];
    for (const entry of profitEntries) {
      const value = entry.kind === "debit" ? shipmentProfitMru(entry, mruRate) : undefined;
      if (value !== undefined) items.push({ date: shipmentProfitDate(entry), value });
    }
    return windowSeries(items, days);
  }, [profitEntries, days, mruRate]);
  // 📒 The statement: the period's paid shipments day by day, and every open D as expected profit.
  const statementDays = useMemo(() => groupProfitDays(buildProfitRows(profitByAccount, allocations, mruRate, "confirmed")), [profitByAccount, allocations, mruRate]);
  const expectedDays = useMemo(() => groupProfitDays(buildProfitRows(ledgerStore, allocations, mruRate, "expected")), [ledgerStore, allocations, mruRate]);
  // 🧾 «الضريبة» (repPrice.ts): the period's confirmed tax, mine alone - already inside «صافي ربحك».
  const taxMru = useMemo(() => statementDays.flatMap((d) => d.rows).reduce((sum, r) => sum + (r.tax?.mru ?? 0), 0), [statementDays]);
  const hasTax = useMemo(() => statementDays.some((d) => d.rows.some((r) => r.tax)), [statementDays]);
  const statementNames = useMemo(
    () => ({
      device: (id: string) => accounts.find((a) => a.id === id)?.name ?? "جهاز محذوف",
      client: (id: string) => getClient(clientStore, accounts.find((a) => a.id === id)?.clientId)?.name,
      rep: (id: string) => repStore[id]?.name,
    }),
    [accounts, clientStore, repStore],
  );

  async function handleHideDay(date: string) {
    if (!(await askDeleteCode(`إخفاء أرباح يوم ${date} من التقارير؟\nلا يُحذف شيء: الشحنات والأرصدة تبقى، و«إظهار» يعيدها.`))) return;
    const next = hideProfitDay(hiddenDays, date);
    saveHiddenProfitDays(next);
    setHiddenDays(next);
  }

  function handleShowDay(date: string) {
    const next = showProfitDay(hiddenDays, date);
    saveHiddenProfitDays(next);
    setHiddenDays(next);
  }

  async function handleResetAll() {
    const message = "تصفير كل الأرباح من الآن؟\n\n• التقارير تحسب الأرباح من اليوم فقط.\n• لا يمس المندوبين ولا الأجهزة ولا D.\n• لا يُحذف شيء، و«↩️ إرجاع الأرباح» يعيدها.";
    if (!(await askDeleteCode(message))) return;
    const { reset: next, repStore: nextReps } = startProfitFresh(repStore);
    const merged = profitReset ? { ...next, previousRepResets: { ...next.previousRepResets, ...profitReset.previousRepResets } } : next;
    saveRepresentativeStore(nextReps);
    setRepStore(nextReps);
    saveProfitReset(merged);
    setProfitReset(merged);
  }

  async function handleUndoReset() {
    if (!profitReset) return;
    if (!(await askDeleteCode("إرجاع كل الأرباح القديمة وحسابات المندوبين كما كانت؟"))) return;
    const nextReps = undoProfitFresh(profitReset, repStore);
    saveRepresentativeStore(nextReps);
    setRepStore(nextReps);
    saveProfitReset(null);
    setProfitReset(null);
  }

  const deviceRanks = useMemo(() => (mruRate ? rankDeviceProfits(profitByAccount, mruRate) : []), [profitByAccount, mruRate]);
  const clientRanks = useMemo(
    () => rankClientProfits(deviceRanks, (id) => accounts.find((a) => a.id === id)?.clientId),
    [deviceRanks, accounts],
  );

  // ---- الإجمالي: the whole business over the bar's days (the same calculation as «حسابي») ----
  const netInput = { ledgerStore: visibleLedger, invoices, transactions: storeTransactions, cash: cashEntries, rates, profitReset, profitResetByAccount: resetByAccount, cardTopUps: topUps, businessExpenses: loadBusinessExpenses() };
  const net = useMemo(
    () => buildPeriodNet({ ...netInput, from: days.from, to: days.to }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [days, visibleLedger, invoices, storeTransactions, cashEntries, rates, profitReset, resetByAccount, topUps],
  );
  const previous = useMemo(() => previousWindow(range), [range]);
  const previousNet = useMemo(
    () => buildPeriodNet({ ...netInput, from: previous.from, to: previous.to }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [previous, visibleLedger, invoices, storeTransactions, cashEntries, rates, profitReset, resetByAccount, topUps],
  );
  // 🧾 the operator's own spending (تبويب «المصروفات») - not a business expense: only «يبقى لك».
  const personalMru = useMemo(() => sumToMru(summarizeExpenses(personal, days.from, days.to, rates).byCurrency, rates).mru, [personal, days, rates]);
  // 🛒 the store's sale invoices in those days.
  const periodSales = useMemo(() => invoices.filter((inv) => inv.kind === "sale" && inWindow(inv.date, days)), [invoices, days]);
  const itemRanks = useMemo(
    () =>
      computeItemSalesTotals(periodSales)
        .map((t) => ({ ...t, mru: sumToMru(t.totalByCurrency, rates).mru }))
        .filter((t) => Math.abs(t.mru) > 0.5)
        .sort((a, b) => b.mru - a.mru),
    [periodSales, rates],
  );
  const unpaidSales = periodSales.filter((inv) => !inv.returnOfInvoiceId && invoiceTotal(inv) - inv.paidAmount > 0.0001);
  const unpaidSalesMru = sumToMru(
    unpaidSales.reduce<Record<string, number>>((acc, inv) => ({ ...acc, [inv.currencyCode]: (acc[inv.currencyCode] ?? 0) + invoiceTotal(inv) - inv.paidAmount }), {}),
    rates,
  ).mru;
  const storeOwedNowMru = useMemo(() => sumToMru(computeTotalReceivablesByCurrency(invoices), rates).mru, [invoices, rates]);
  // 📒 the debts that changed in those days (the open balances below stay as they are today).
  const debtFlows = useMemo(() => debtFlowsIn(days, { ledgerStore, invoices, adjustments, settlements }), [days, ledgerStore, invoices, adjustments, settlements]);

  // ---- الديون: running balances, whatever the period ----
  const debtors = useMemo(() => {
    const rows = computeDebtAging({
      clients: listClients(clientStore),
      accounts,
      invoices,
      adjustments,
      ledgerStore,
      today: new Date().toISOString().slice(0, 10),
    });
    const byParty = new Map<string, { key: string; name: string; byCurrency: Record<string, number>; oldestDays: number }>();
    for (const row of rows) {
      const key = `${row.kind}-${row.id}`;
      const party = byParty.get(key) ?? { key, name: row.name, byCurrency: {}, oldestDays: 0 };
      party.byCurrency[row.currencyCode] = (party.byCurrency[row.currencyCode] ?? 0) + row.total;
      party.oldestDays = Math.max(party.oldestDays, row.oldestDays);
      byParty.set(key, party);
    }
    return Array.from(byParty.values())
      .map((p) => ({ ...p, mru: sumToMru(p.byCurrency, rates).mru }))
      .sort((a, b) => b.mru - a.mru);
  }, [clientStore, accounts, invoices, adjustments, ledgerStore, rates]);
  const debtorsTotal = debtors.reduce((sum, d) => sum + d.mru, 0);
  const ownDUsd = useMemo(() => totalOpenDebtUsd(listOpenShipmentDebts(ledgerStore)), [ledgerStore]);
  const ownDCount = useMemo(() => new Set(listOpenShipmentDebts(ledgerStore).map((d) => d.accountId)).size, [ledgerStore]);
  const openPrevious = useMemo(() => listOpenPreviousDebts(previousDebts, ledgerStore), [previousDebts, ledgerStore]);
  const previousUsd = totalPreviousDebtUsd(openPrevious);
  const cardUsd = useMemo(() => buildCardStatement(topUps, listCardPayments(ledgerStore)).balanceUsd, [topUps, ledgerStore]);
  const repBalances = useMemo(
    () => repBalancesMru(listRepresentatives(repStore), ledgerStore, invoices, settlements, rates, loadGoodsBook()),
    [repStore, ledgerStore, invoices, settlements, rates],
  );
  const repsNet = repBalances.reduce((sum, r) => sum + r.balanceMru, 0);

  // "تصدير Excel": everything above for the chosen period, in one workbook.
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  async function handleExportExcel() {
    setExporting(true);
    setExportError(null);
    const openD: Record<string, number> = {};
    for (const d of listOpenShipmentDebts(ledgerStore)) openD[d.accountId] = (openD[d.accountId] ?? 0) + d.costUsd;
    const previous: Record<string, number> = {};
    for (const d of openPrevious) previous[d.accountId] = (previous[d.accountId] ?? 0) + d.amountUsd;
    const now = new Date();
    const sheets = buildBusinessWorkbook({
      periodLabel: periodLabel,
      exportedAt: now,
      accounts,
      clientName: (id) => getClient(clientStore, id)?.name,
      clientPhone: (id) => getClient(clientStore, id)?.phone,
      repName: (id) => (id ? repStore[id]?.name : undefined),
      ledgerStore,
      profitByAccount,
      mruRate,
      openDUsdByAccount: openD,
      previousDebtUsdByAccount: previous,
      debtors,
      repBalances,
      totals: {
        profitMru: profit?.confirmedMru,
        repSharesMru: repShares,
        expectedMru: expected?.expectedMru,
        debtorsMru: debtorsTotal,
        starlinkUsd: ownDUsd + previousUsd,
        cardUsd,
      },
    });
    const result = await exportXlsx(sheets, xlsxFileName(now), "تقرير STAR NET");
    setExporting(false);
    if (!result.ok) setExportError(result.message);
  }
  const usdToMru = (usd: number) => (mruRate ? usd * mruRate : undefined);

  // 📄 «كشف حساب PDF» of the bar's days (his choice: PDF to share + the Excel in ⋯).
  const [pdfBusy, setPdfBusy] = useState(false);
  async function handleExportPdf() {
    setPdfBusy(true);
    setExportError(null);
    const doc = buildReportsPdf({
      label: periodLabel === "اليوم" || periodLabel === "أمس" ? `${periodLabel} ${days.to}` : periodLabel,
      window: days,
      net,
      personalMru,
      shipments: statementDays.flatMap((d) => d.rows),
      invoices: periodSales,
      debts: debtFlows,
      names: {
        device: statementNames.device,
        client: statementNames.client,
        clientById: (id) => getClient(clientStore, id)?.name,
        item: (id) => getStoreItem(storeItems, id)?.name,
      },
    });
    const result = await exportPrintablePdf(doc);
    setPdfBusy(false);
    if (!result.ok) setExportError(result.message);
  }

  const searchHits = useMemo(
    () =>
      searchReports(searchQuery, {
        sections: [
          ...TAB_IDS.map((t) => ({ id: `tab-${t}`, title: TAB_LABELS[t], tab: t })),
        ],
        accounts,
        clients: listClients(clientStore),
        reps: listRepresentatives(repStore),
        suppliers: listSuppliers(supplierStore),
        items: listStoreItems(storeItems),
        ledger: ledgerStore,
        cash: cashEntries,
      }),
    [searchQuery, accounts, clientStore, repStore, supplierStore, storeItems, ledgerStore, cashEntries],
  );
  function openHit(hit: ReportHit) {
    setSearchText("");
    setSearchQuery("");
    if (hit.tab) chooseTab(hit.tab as ReportTab);
    // «📊 التحليل المالي» left «حسابي» (his Oct 22 2026 choice): a section hit opens «حسابي».
    else if (hit.section) window.location.assign("/money/");
  }

  // ⏳ D shipments: their expected profit, listed with the same details (both tabs).
  const expectedBlock = expectedDays.length > 0 && (
            <div className="profit-expected">
              <button type="button" className="profit-expected-toggle" aria-expanded={showExpected} onClick={() => setShowExpected((v) => !v)}>
                <span>⏳ ربح متوقع (D) · {shipments(expected?.expectedCount ?? 0)}</span>
                <strong className={expected && expected.expectedMru < 0 ? "report-bad" : "report-warn"}>
                  <bdi dir="ltr">{expected ? `≈ ${mru(expected.expectedMru)}` : "—"}</bdi>
                </strong>
                <span aria-hidden="true">{showExpected ? "▲" : "▼"}</span>
              </button>
              {showExpected && (
                <ProfitStatement days={expectedDays} names={statementNames} emptyText="لا توجد شحنات D." />
              )}
            </div>
          );

  return (
    <main className="home">
      <div className="reports-topbar">
        <div className="reports-topbar-row">
          <h1 className="section-title">📊 التقارير</h1>
          <details className="reports-more">
            <summary aria-label="المزيد">⋯</summary>
            <div className="reports-more-menu">
              <button type="button" onClick={handleExportExcel} disabled={exporting}>
                {exporting ? "⏳ جارِ التجهيز…" : `📊 تصدير Excel (${periodLabel})`}
              </button>
              <button type="button" onClick={handleExportPdf} disabled={pdfBusy}>
                {pdfBusy ? "⏳ جارِ التجهيز…" : `📄 كشف حساب PDF (${periodLabel})`}
              </button>
              <button type="button" onClick={() => window.location.reload()}>
                ↻ تحديث البيانات
              </button>
              <Link href="/currencies">💱 أسعار العملات</Link>
            </div>
          </details>
        </div>
        <div className="reports-search">
          <input
            className="search-input"
            type="search"
            dir="rtl"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="ابحث عن أي شيء في STAR NET..."
            aria-label="ابحث عن أي شيء في STAR NET"
          />
          {searchText && (
            <button type="button" className="reports-search-clear" aria-label="مسح البحث" onClick={() => { setSearchText(""); setSearchQuery(""); }}>
              ×
            </button>
          )}
        </div>
        <ReportRangeBar range={range} today={today} onChange={changeRange} />
        {searchQuery.trim() && (
          <div className="reports-search-results" role="listbox" aria-label="نتائج البحث">
            {searchHits.length === 0 ? (
              <p className="party-empty">لا نتائج لـ«{searchQuery.trim()}».</p>
            ) : (
              searchHits.map((hit) => {
                const meta = REPORT_HIT_LABELS[hit.kind];
                const body = (
                  <>
                    <span className="global-search-icon" aria-hidden="true">{meta.icon}</span>
                    <span className="global-search-text">
                      <strong>{hit.title}</strong>
                      {hit.subtitle && <small dir="auto">{hit.subtitle}</small>}
                    </span>
                    <span className="global-search-kind">{meta.label}</span>
                  </>
                );
                return hit.href ? (
                  <Link key={`${hit.kind}-${hit.id}`} href={hit.href} className="global-search-row">
                    {body}
                  </Link>
                ) : (
                  <button key={`${hit.kind}-${hit.id}`} type="button" className="global-search-row" onClick={() => openHit(hit)}>
                    {body}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>


      <div className="report-tabs report-tabs-5" role="tablist" aria-label="أقسام التقارير">
        {(Object.keys(TAB_LABELS) as ReportTab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`report-tab${tab === t ? " report-tab-active" : ""}`} onClick={() => chooseTab(t)}>
            {TAB_LABELS[t]}
          </button>
        ))}
      </div>

      {exportError && <p className="account-card-alert ledger-form-error">{exportError}</p>}

      {!mruRate && (
        <p className="account-card-alert">
          سجّل سعر الأوقية في <Link href="/currencies" className="btn-link">صفحة العملات</Link> لتظهر الأرقام بالأوقية.
        </p>
      )}

      {tab === "starlink" && (
        <section className="section report-tab-panel">
          {profitReset && (
            <p className="settings-hint report-fresh-note">
              🔄 من بداية جديدة يوم <bdi dir="ltr">{profitReset.date}</bdi>
            </p>
          )}
          <div className={`profit-hero${profit && profit.confirmedMru < 0 ? " is-loss" : ""}`}>
            <span className="profit-hero-label">صافي ربحك · {periodLabel}</span>
            <strong className="profit-hero-value">
              <bdi dir="ltr">{profit && repShares !== undefined ? `${profit.confirmedExact ? "" : "≈ "}${mru(profit.confirmedMru - repShares)}` : "—"}</bdi>
              <small>أوقية</small>
            </strong>
            <div className="profit-hero-parts">
              <span>
                ربح الشحنات <bdi dir="ltr">{profit ? mru(profit.confirmedMru) : "—"}</bdi>
              </span>
              <span>
                حصص المندوبين <bdi dir="ltr">{mru(repShares)}</bdi>
              </span>
              {hasTax && (
                <span data-tour="profit-tax-total">
                  🧾 الضريبة <bdi dir="ltr">{mru(taxMru)}</bdi>
                </span>
              )}
              <span>{shipments(profit?.confirmedCount ?? 0)}</span>
            </div>
            <small className="profit-hero-hint">الربح يُحسب يوم دفع تكلفة Starlink. اضغط أي شحنة لترى تفاصيلها.</small>
          </div>

          <ProfitStatement
            days={statementDays}
            names={statementNames}
            emptyText="لا يوجد ربح مؤكد في هذه الفترة."
            onHideDay={handleHideDay}
          />

          {expectedBlock}

          {Object.keys(hiddenDays).length > 0 && (
            <div className="profit-hidden-days">
              <span>🙈 أيام مخفية من التقارير:</span>
              {Object.keys(hiddenDays)
                .sort()
                .reverse()
                .map((date) => (
                  <button key={date} type="button" className="profit-hidden-chip" onClick={() => handleShowDay(date)}>
                    <bdi dir="ltr">{date}</bdi> · إظهار
                  </button>
                ))}
            </div>
          )}

          <div className="profit-reset-row">
            <button type="button" className="profit-reset-btn" onClick={handleResetAll}>
              🔄 تصفير كل الأرباح
            </button>
            {profitReset && (
              <button type="button" className="profit-reset-btn profit-reset-undo" onClick={handleUndoReset}>
                ↩️ إرجاع الأرباح
              </button>
            )}
          </div>

          {range.span !== "day" && <ChartCard title="الربح يومًا بيوم" note={periodLabel} points={profitChart} />}

          <RankCard
            title="أكثر الأجهزة ربحًا"
            empty="لا يوجد ربح محقق في هذه الفترة."
            rows={deviceRanks
              .filter((d) => d.profitMru > 0)
              .slice(0, 5)
              .map((d) => ({
                key: d.accountId,
                title: accountName(d.accountId),
                subtitle: getClient(clientStore, accounts.find((a) => a.id === d.accountId)?.clientId)?.name ?? "بدون زبون",
                value: d.profitMru,
              }))}
          />
          <RankCard
            title="أكثر الزبائن ربحًا"
            empty="لا يوجد ربح محقق في هذه الفترة."
            rows={clientRanks
              .filter((c) => c.profitMru > 0)
              .slice(0, 5)
              .map((c) => ({
                key: c.clientId ?? "none",
                title: getClient(clientStore, c.clientId)?.name ?? "بدون زبون",
                subtitle: `${c.devices} ${c.devices === 1 ? "جهاز" : "أجهزة"}`,
                value: c.profitMru,
              }))}
          />
          {deviceRanks.some((d) => d.profitMru < 0) && (
            <RankCard
              title="أجهزة خاسرة"
              tone="bad"
              rows={deviceRanks
                .filter((d) => d.profitMru < 0)
                .map((d) => ({ key: d.accountId, title: accountName(d.accountId), subtitle: "بيع أقل من تكلفة Starlink", value: d.profitMru }))}
            />
          )}

          <MonthClosingSection ledgerStore={ledgerStore} accounts={accounts} clientStore={clientStore} mruRate={mruRate} />
        </section>
      )}

      {tab === "net" && (
        <section className="section report-tab-panel">
          <div className={`net-hero${net.netMru < 0 ? " is-loss" : ""}`}>
            <span className="net-hero-label">الصافي · {periodLabel}</span>
            <strong className="net-hero-value">
              <bdi dir="ltr">{`${net.exact ? "" : "≈ "}${mru(net.netMru)}`}</bdi> <small>أوقية</small>
            </strong>
            <NetChange current={net.netMru} previous={previousNet.netMru} previousLabel="الفترة السابقة" />
          </div>

          <div className="report-card">
            <div className="report-card-head">
              <h3>من أين جاء الصافي</h3>
              <span className="report-card-note">أوقية</span>
            </div>
            <ul className="net-lines">
              <NetLine label="ربح ستارلينك" hint={`${shipments(net.starlinkShipments)} · يوم الدفع لستارلينك`} value={net.starlinkProfitMru} onOpen={() => chooseTab("starlink")} />
              {net.starlinkRepSharesMru !== 0 && <NetLine label="حصص المندوبين" value={-net.starlinkRepSharesMru} />}
              <NetLine
                label="ربح المتجر"
                hint={net.storeSalesMru === 0 && net.storeCogsMru === 0 ? "لا مبيعات في هذه الفترة" : `مبيعات ${mru(net.storeSalesMru)} − تكلفة ${mru(net.storeCogsMru + net.storeShippingMru + net.storeRepCommissionMru)}`}
                value={net.storeNetMru}
                onOpen={() => chooseTab("store")}
              />
              <NetLine label="المصروفات" hint={net.expenses.length ? `${net.expenses.length} نوع · قيود «خارج» في الكاش` : "لا مصروفات"} value={-net.expensesMru} />
              <NetLine label="الصافي" value={net.netMru} total />
              {personalMru > 0 && (
                <>
                  <NetLine label="مصروفاتك الشخصية" value={-personalMru} onOpen={() => chooseTab("expenses")} />
                  <NetLine label="يبقى لك" value={net.netMru - personalMru} total />
                </>
              )}
            </ul>
          </div>

          {net.expenses.length > 0 && (
            <details className="report-card report-fold">
              <summary>🧾 المصروفات حسب النوع ({net.expenses.length})</summary>
              <RankCard
                title="المصروفات حسب النوع"
                tone="bad"
                barTone="bad"
                rows={net.expenses.map((e) => ({ key: e.category, title: e.category, subtitle: `${e.count} ${e.count === 1 ? "قيد" : "قيود"}`, value: -e.mru }))}
              />
            </details>
          )}

          <button type="button" className="report-pdf-btn" onClick={handleExportPdf} disabled={pdfBusy} data-tour="report-pdf">
            {pdfBusy ? "⏳ جارِ التجهيز…" : `📄 كشف حساب PDF · ${periodLabel}`}
          </button>

          {net.missingCurrencies.length > 0 && (
            <p className="settings-hint">لم تُحتسب مبالغ بعملات بلا سعر مسجّل: {net.missingCurrencies.join("، ")} - سجّل أسعارها في صفحة العملات.</p>
          )}
          <p className="settings-hint">
            المتجر والمصروفات بغير الأوقية محوّلة بسعر اليوم (للعرض فقط). الإيداعات وشحن البطاقة ودفعات المندوبين ليست مصروفات.
          </p>
        </section>
      )}

      {tab === "store" && (
        <section className="section report-tab-panel">
          <div className={`net-hero${net.storeNetMru < 0 ? " is-loss" : ""}`}>
            <span className="net-hero-label">ربح المتجر · {periodLabel}</span>
            <strong className="net-hero-value">
              <bdi dir="ltr">{mru(net.storeNetMru)}</bdi> <small>أوقية</small>
            </strong>
            <NetChange current={net.storeNetMru} previous={previousNet.storeNetMru} previousLabel="الفترة السابقة" />
          </div>
          <div className="report-card">
            <div className="report-card-head">
              <h3>حساب الربح</h3>
              <span className="report-card-note">أوقية</span>
            </div>
            <ul className="net-lines">
              <NetLine label="المبيعات" hint={`${periodSales.filter((i) => !i.returnOfInvoiceId).length} فاتورة${periodSales.some((i) => i.returnOfInvoiceId) ? " (بعد المرتجعات)" : ""} · مع رسوم الشحن`} value={net.storeSalesMru} />
              <NetLine label="تكلفة البضاعة" hint="متوسط سعر الشراء لكل صنف" value={-net.storeCogsMru} />
              {net.storeShippingMru !== 0 && <NetLine label="تكلفة الشحن" value={-net.storeShippingMru} />}
              {net.storeRepCommissionMru !== 0 && <NetLine label="عمولات المندوبين" value={-net.storeRepCommissionMru} />}
              <NetLine label="ربح المتجر" value={net.storeNetMru} total />
            </ul>
            {net.storeUnknownCostLines > 0 && (
              <p className="settings-hint report-warn-note">
                ⚠️ {net.storeUnknownCostLines} صنف مبيع بلا سعر شراء مسجّل - تكلفته غير محسوبة، فالربح أعلى من الحقيقي. سجّل شراءه في المتجر.
              </p>
            )}
          </div>
          <RankCard
            title="أكثر الأصناف مبيعًا"
            empty="لا مبيعات في هذه الفترة."
            barTone="good"
            rows={itemRanks.slice(0, 5).map((t) => ({ key: t.itemId, title: getStoreItem(storeItems, t.itemId)?.name ?? "صنف محذوف", subtitle: `${formatAmount(t.quantity)} قطعة`, value: t.mru }))}
          />
          <div className="report-card">
            <div className="report-card-head">
              <h3>الديون على الزبائن</h3>
              <Link href="/store#accounts" className="btn-link">المتجر ←</Link>
            </div>
            <ul className="net-lines">
              <NetLine label="غير مدفوع من فواتير الفترة" hint={`${unpaidSales.length} فاتورة`} value={unpaidSalesMru} />
              <NetLine label="كل ما على الزبائن للمتجر الآن" value={storeOwedNowMru} total />
            </ul>
          </div>
        </section>
      )}

      {tab === "expenses" && (
        <PersonalExpensesTab
          openNew={newExpense}
          onOpened={() => setNewExpense(false)}
          expenses={personal}
          custom={expenseCategories}
          rates={rates}
          onChange={(list, custom) => {
            setPersonal(list);
            setExpenseCategories(custom);
            setCashEntries(loadCashEntries());
          }}
        />
      )}

      {tab === "debts" && (
        <section className="section report-tab-panel">
          <div className="report-card">
            <div className="report-card-head">
              <h3>ما تغيّر · {periodLabel}</h3>
            </div>
            <ul className="report-rank debt-flow-list">
              <DebtFlowRow label="زاد على الزبائن" hint="تجديدات وفواتير وعليه" value={moneyText(debtFlows.customers.added)} tone="warn" />
              <DebtFlowRow label="دفع الزبائن" value={moneyText(debtFlows.customers.paid)} tone="good" />
              <DebtFlowRow label="D جديد لستارلينك" hint={`${debtFlows.starlink.addedCount} شحنة`} value={`${formatAmount(debtFlows.starlink.addedUsd)}$`} tone="bad" />
              <DebtFlowRow label="سدّدت لستارلينك" hint={`${debtFlows.starlink.paidCount} شحنة`} value={`${formatAmount(debtFlows.starlink.paidUsd)}$`} tone="good" />
              <DebtFlowRow label="سلّمه المندوبون" value={moneyText(debtFlows.reps.handedOver)} tone="good" />
            </ul>
          </div>
          <h3 className="report-subhead">الأرصدة الآن</h3>
          <div className="report-kpis">
            <Kpi label="على الزبائن لي" value={`≈ ${mru(debtorsTotal)}`} sub={`أوقية · ${debtors.length} ${debtors.length === 1 ? "زبون" : "زبائن"}`} tone="good" />
            <Kpi label="عليّ لستارلينك" value={`≈ ${mru(usdToMru(ownDUsd + previousUsd))}`} sub={`أوقية · ${formatAmount(ownDUsd + previousUsd)}$`} tone="bad" />
            <Kpi label="💳 رصيد البطاقة" value={`≈ ${mru(usdToMru(cardUsd))}`} sub={`أوقية · ${formatAmount(cardUsd)}$`} />
            <Kpi
              label={repsNet < 0 ? "على المندوبين (صافي)" : "للمندوبين (صافي)"}
              value={mru(Math.abs(repsNet))}
              sub="أوقية"
              tone="warn"
            />
          </div>

          <RankCard
            title="على الزبائن - الأكبر أولًا"
            empty="لا توجد ديون على الزبائن."
            barTone="good"
            rows={debtors.slice(0, 10).map((d) => ({
              key: d.key,
              title: d.name,
              subtitle: d.oldestDays > 0 ? `أقدم دين منذ ${d.oldestDays} يوم` : "اليوم",
              value: d.mru,
            }))}
          />

          <div className="report-card">
            <div className="report-card-head">
              <h3>عليّ لستارلينك</h3>
              <Link href="/starlink" className="btn-link">فتح ←</Link>
            </div>
            <ul className="report-rank">
              <li className="report-rank-row">
                <span className="report-rank-badge report-rank-badge-red">D</span>
                <div className="report-rank-main">
                  <strong>D منّي</strong>
                  <small>{ownDCount} جهاز</small>
                </div>
                <strong className="report-bad" dir="ltr">{formatAmount(ownDUsd)}$</strong>
              </li>
              <li className="report-rank-row">
                <span className="report-rank-badge report-rank-badge-orange">D</span>
                <div className="report-rank-main">
                  <strong>ديون سابقة</strong>
                  <small>{new Set(openPrevious.map((d) => d.accountId)).size} جهاز</small>
                </div>
                <strong className="report-orange" dir="ltr">{formatAmount(previousUsd)}$</strong>
              </li>
              <li className="report-rank-row">
                <span className="report-rank-badge">💳</span>
                <div className="report-rank-main">
                  <strong>رصيد البطاقة</strong>
                  <small>
                    {cardUsd < ownDUsd + previousUsd ? `ينقصها ${formatAmount(ownDUsd + previousUsd - cardUsd)}$ لتسديد الكل` : "يكفي لتسديد الكل"}
                  </small>
                </div>
                <strong dir="ltr">{formatAmount(cardUsd)}$</strong>
              </li>
            </ul>
          </div>

          <div className="report-card">
            <div className="report-card-head">
              <h3>المندوبون</h3>
              <Link href="/representatives" className="btn-link">فتح ←</Link>
            </div>
            {repBalances.length === 0 ? (
              <p className="party-empty">لا توجد أرصدة مفتوحة مع المندوبين.</p>
            ) : (
              <ul className="report-rank">
                {repBalances.map(({ rep, balanceMru }) => (
                  <li key={rep.id} className="report-rank-row">
                    <span className="report-rank-badge">🤝</span>
                    <div className="report-rank-main">
                      <strong>{rep.name}</strong>
                      <small>{balanceMru >= 0 ? "مستحق له" : "عليه"}</small>
                    </div>
                    <strong className={balanceMru >= 0 ? "report-warn" : "report-bad"}>
                      <bdi dir="ltr">{mru(Math.abs(balanceMru))}</bdi>
                    </strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* 🧾 like the home screen's "+": one tap records an expense (long-press pins it). */}
      <div className="home-fab">
        <button
          type="button"
          className="home-fab-button expense-fab-button"
          aria-label="إضافة مصروف"
          title="إضافة مصروف"
          data-shortcut-route={ADD_EXPENSE_ROUTE}
          onClick={startExpense}
        >
          <span aria-hidden="true">🧾</span>
        </button>
      </div>
    </main>
  );
}

type Tone = "good" | "bad" | "warn" | "orange";

function Kpi({ label, value, sub, tone, info }: { label: string; value: string; sub?: string; tone?: Tone; info?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="report-kpi">
      <span className="report-kpi-label">
        {label}
        {info && (
          <button type="button" className="report-info" aria-label="شرح" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            i
          </button>
        )}
      </span>
      <strong className={`report-kpi-value${tone ? ` report-${tone}` : ""}`}>
        <bdi dir="ltr">{value}</bdi>
      </strong>
      {sub && <small className="report-kpi-sub">{sub}</small>}
      {open && info && <p className="report-kpi-info">{info}</p>}
    </div>
  );
}

function NetLine({ label, hint, value, total, onOpen }: { label: string; hint?: string; value: number; total?: boolean; onOpen?: () => void }) {
  const sign = value < 0 ? "−" : total ? "=" : "+";
  return (
    <li className={`net-line${total ? " net-line-total" : ""}${onOpen ? " net-line-open" : ""}`} onClick={onOpen} role={onOpen ? "button" : undefined} tabIndex={onOpen ? 0 : undefined}>
      <div className="net-line-main">
        <span>
          {label}
          {onOpen && <span className="net-line-go" aria-hidden="true"> ‹</span>}
        </span>
        {hint && <small>{hint}</small>}
      </div>
      <strong className={value < 0 ? "report-bad" : total ? "report-good" : undefined}>
        <bdi dir="ltr">
          {sign} {mru(Math.abs(value))}
        </bdi>
      </strong>
    </li>
  );
}

function moneyText(byCurrency: Record<string, number>): string {
  const parts = Object.entries(byCurrency).filter(([, v]) => Math.abs(v) > 0.005);
  return parts.length ? parts.map(([c, v]) => `${formatAmount(v)} ${LEDGER_CURRENCY_LABELS[c as LedgerCurrency] ?? c}`).join(" + ") : "0";
}

function DebtFlowRow({ label, hint, value, tone }: { label: string; hint?: string; value: string; tone: Tone }) {
  return (
    <li className="report-rank-row">
      <div className="report-rank-main">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </div>
      <strong className={value === "0" || value === "0$" ? undefined : `report-${tone}`}>
        <bdi dir="ltr">{value}</bdi>
      </strong>
    </li>
  );
}

function NetChange({ current, previous, previousLabel }: { current: number; previous: number; previousLabel: string }) {
  const { diffMru, percent } = monthChange(current, previous);
  if (Math.abs(diffMru) < 0.5) return <span className="net-change">مثل {previousLabel}</span>;
  const up = diffMru > 0;
  return (
    <span className={`net-change ${up ? "is-up" : "is-down"}`}>
      {up ? "▲" : "▼"} <bdi dir="ltr">{percent !== null ? `${Math.abs(percent)}%` : mru(Math.abs(diffMru))}</bdi> {up ? "أكثر" : "أقل"} من {previousLabel}
    </span>
  );
}

function ChartCard({ title, note, points }: { title: string; note: string; points: SeriesPoint[] }) {
  const max = Math.max(1, ...points.map((p) => Math.abs(p.value)));
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  const hasData = points.some((p) => Math.abs(p.value) > 0.5);
  return (
    <div className="report-card">
      <div className="report-card-head">
        <h3>{title}</h3>
        <span className="report-card-note">{note}</span>
      </div>
      {!hasData ? (
        <p className="party-empty">لا توجد أرقام في هذه الفترة.</p>
      ) : (
        <>
          <div className="report-chart" role="img" aria-label={title}>
            {points.map((p) => (
              <div key={p.key} className="report-chart-col" title={`${p.key}: ${mru(p.value)} أوقية`}>
                <div
                  className={`report-chart-bar${p.value < 0 ? " report-chart-bar-neg" : ""}`}
                  style={{ height: `${Math.max(p.value === 0 ? 0 : 3, (Math.abs(p.value) / max) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="report-chart-axis">
            {points.map((p, i) => (
              <span key={p.key}>{i % labelEvery === 0 ? p.label : ""}</span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RankCard({
  title,
  rows,
  empty,
  tone,
  barTone,
}: {
  title: string;
  rows: { key: string; title: string; subtitle?: string; value: number }[];
  empty?: string;
  tone?: Tone;
  barTone?: Tone;
}): ReactNode {
  if (rows.length === 0 && !empty) return null;
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div className="report-card">
      <div className="report-card-head">
        <h3>{title}</h3>
        <span className="report-card-note">أوقية</span>
      </div>
      {rows.length === 0 ? (
        <p className="party-empty">{empty}</p>
      ) : (
        <ul className="report-rank">
          {rows.map((row, index) => (
            <li key={row.key} className="report-rank-row">
              <span className="report-rank-badge">{tone === "bad" ? "!" : index + 1}</span>
              <div className="report-rank-main">
                <strong>{row.title}</strong>
                {row.subtitle && <small>{row.subtitle}</small>}
                <div className={`report-rank-bar${barTone ? ` report-rank-bar-${barTone}` : ""}${row.value < 0 ? " report-rank-bar-bad" : ""}`} style={{ width: `${(Math.abs(row.value) / max) * 100}%` }} />
              </div>
              <strong className={row.value < 0 ? "report-bad" : "report-good"}>
                <bdi dir="ltr">{mru(row.value)}</bdi>
              </strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
