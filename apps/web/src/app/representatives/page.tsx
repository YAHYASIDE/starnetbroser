"use client";

import { RepShareView } from "@/components/RepInboxViews";

import { repPriceOf, shipmentTax } from "@/lib/repPrice";
import { useKeptState } from "@/lib/dataReload";
import { rowDeviceEmail, rowDeviceId, rowHasPhoto, rowProofPlan } from "@/lib/repRowExtras";
import { loadOpLog, type OpLogStore } from "@/lib/repOpLog";
import { RepEarningsAuditSheet } from "@/components/RepEarningsAuditSheet";
import { RepProfitAuditSheet } from "@/components/RepProfitAuditSheet";
import { CompareAddEntry, type CompareAddDraft } from "@/components/CompareAddEntry";
import { recordStatementSent } from "@/lib/repCompareResolve";
import { RepStatementCompareSheet, type CompareActions } from "@/components/RepStatementCompareSheet";
import { accountEmail as deviceEmail } from "@/lib/dayActions";
import { getProof, listProofIds } from "@/lib/paymentProofStore";
import { downloadRepImage } from "@/lib/telegram";

import { DateInput } from "@/components/DateInput";
import { LIVE_SYNC_EVENT } from "@/lib/liveSync";
import { createContext, CSSProperties, FormEvent, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { confirmAndDeleteLedgerEntry, LedgerEntryEditor } from "@/components/LedgerEntryEditor";
import { methodLabel } from "@/lib/payCurrency";
import { getCurrency, loadCurrencyStore } from "@/lib/currencyStore";
import { PdfButton } from "@/components/PdfButton";
import { RepAppCodePanel } from "@/components/RepAppCodePanel";
import { copyGaps, copyGapsText, loadRepCopySentDevices } from "@/lib/repCopy";
import { setRepAutoStatement, setRepCustomersHidden, setRepCustomersStay, setRepRates } from "@/lib/repStore";
import { repDeletedRows } from "@/lib/repStore";
import { doubleShareGroups, hideDoubles, isDoubleHidden, loadDoubleCutoffs, loadDoublesSeen, saveDoublesSeen, showDoubles, type DoublesSeen } from "@/lib/repDoubleShares";
import { deletedNow, restoreDeletedOp } from "@/lib/deletedOpsStore";
import type { DeletedOp } from "@/lib/deletedOps";
import { requestDataReload } from "@/lib/dataReload";
import { shipmentProfitMoment } from "@/lib/accountingStore";
import { loadProfitReset } from "@/lib/profitReset";
import { applyRepReset, inRepVersion, pickRepReset, repResetPoints, repVersions, seedRepResetHistory, undoRepReset, type RepVersion } from "@/lib/repResets";
import { applyRepRatePlans, repProfitUsd, stampRepRates, withBaseRates, type RepRatePlan } from "@/lib/repRates";
import { RepRequestsSection } from "@/components/RepRequestsSection";
import { DuplicatesButton } from "@/components/DuplicatesButton";
import { RepDuplicateOpsButton } from "@/components/RepDuplicateOpsButton";
import { RepDRemovalsCard, RepRemoveDButton } from "@/components/RepDRemovals";
import { findDuplicateOps, opDuplicateMarks } from "@/lib/repDuplicateOps";
import { duplicateMark, duplicatesByDevice, findDuplicates } from "@/lib/duplicateDevices";
import { SendRatesToReps } from "@/components/SendRatesToReps";
import { PrintableDocument } from "@/lib/pdfDocument";
import { loadCashEntries, postRepSettlementToCash, removeLinkedCashEntries, saveCashEntries } from "@/lib/cashStore";
import { routeSavedBotLoans } from "@/lib/repHandover";
import { StarlinkAccountSummary } from "@starnet/shared";
import {
  buildRepDailyStatement,
  createRepresentative,
  CreateRepresentativeInput,
  deleteRepresentative,
  deleteRepSettlement,
  linkedSettlementIds,
  listRepDeviceCommissions,
  listRepresentatives,
  loadRepresentativeStore,
  loadRepSettlements,
  recordRepSettlement,
  RepDeviceCommissionRow,
  Representative,
  RepresentativeStore,
  RepSettlement,
  RepSettlementList,
  RepStatementRow,
  type RepCustomerOp,
  saveRepresentativeStore,
  saveRepSettlements,
  setRepresentativeResets,
  totalRepDeviceCommissions,
  updateRepresentative,
  updateRepSettlement,
  REP_COLORS,
  UpdateRepSettlementInput,
} from "@/lib/repStore";
import {
  buildRepPeriodStatement,
  keepCurrency,
  makeRepConverter,
  makeRepResetPoint,
  planRepDeletion,
  repPeriod,
  RepPeriod,
  RepPeriodKind,
  RepPeriodStatement,
  repRowAccount,
  setShipmentRepShare,
  ShipmentRepPatch,
  splitRepRecords, repNetPosition, ledgerAfterRepReset, bookAfterRepReset, repProfitBreakdown, type RepProfitBreakdown, type RepProfitItem } from "@/lib/repAccount";
import { isRepLinkedToBot, sendRepPdf } from "@/lib/telegram";
import { STATUS_KEY as AUTO_STATEMENT_STATUS_KEY } from "@/components/RepAutoStatementRunner";
import { InvoiceList, loadInvoices, saveInvoices } from "@/lib/invoiceStore";
import {
  LEDGER_CURRENCIES,
  LEDGER_CURRENCY_LABELS,
  LedgerByAccount,
  LedgerCurrency,
  LedgerEntry,
  loadLedgerStore,
  saveLedgerStore,
} from "@/lib/ledgerStore";
import { markDeviceTouched } from "@/lib/recentDevices";
import { DefaultCurrencyField } from "@/components/CurrencyGuard";
import { autoCurrencyOf, mismatchedEntryIds } from "@/lib/partyCurrency";
import { loadPartyCurrencyContext } from "@/lib/partyCurrencyData";
import { ClientStore, commitClientStore, createClient, getClient, loadClientStore } from "@/lib/clientStore";
import { combinePhoneNumber, PHONE_COUNTRY_CODES, splitPhoneNumber } from "@/lib/phoneCountryCodes";
import { formatAmount } from "@/lib/formatAmount";
import { repCurrencyOf, settleFormKind } from "@/lib/repWallets";
import { loadStoreItems, StoreItemRegistry } from "@/lib/storeStore";
import { demoAccounts } from "@/lib/demoData";
import { isDemoMode, isLoggedIn } from "@/lib/settingsStore";
import { commitDemoAccounts, loadDemoAccounts } from "@/lib/demoAccountStore";
import { ACCOUNTS_CHANGED_EVENT } from "@/lib/repMenuRecords";
import { isRepWorkspace } from "@/lib/repMode";
import { RepInboxSection } from "@/components/RepInboxSection";
import { loadPastLedger } from "@/lib/repWorkspace";
import { refreshTelegramReplies } from "@/lib/telegramCommands";
import { listAccounts } from "@/lib/apiClient";
import { partyHue, partyInitials } from "@/lib/partyColor";
import { buildRepSummaryMessage, buildWhatsAppLink } from "@/lib/whatsapp";
import { PartySheet } from "@/components/AccountsSection";
import { openRepSync, RepSyncChip } from "@/components/RepSyncChip";
import { RepAttentionList } from "@/components/RepAttentionList";
import { REP_TABS, repHeadline, repPageHref, repPageOf, type RepTab } from "@/lib/repCards";
import { auditRep } from "@/lib/repAudit";
import { devicesWord } from "@/lib/repLinkSheet";
import { loadRepLedgerBook } from "@/lib/repLedgers";
import { loadRepRequests } from "@/lib/repRequests";
import { dropRepLink } from "@/lib/repSyncRun";
import { repOnLink } from "@/lib/repSyncStore";
import { RenewRequestsSection } from "@/components/RenewRequestsSection";
import { RepAuditSheet } from "@/components/RepAuditSheet";
import { repDevicesDebt } from "@/lib/repDebts";
import {
  listRepClients,
  loadRepBook,
  replayRepClients,
  planRepUntangle,
  repOperations,
  operationsBalance,
  operationsByDevice,
  type RepUntanglePlan,
  sumBalances,
  transferClientsToRep,
  currentRepOfClient,
  moveClientToOwner,
  type BookLine,
  type ClientReplay,
  type RepBookEntry,
} from "@/lib/repClients";
import { recordRepMoneyHandover } from "@/lib/repClientsSave";
import { RepAccountsPage } from "@/components/RepAccountsPage";
import { repRowText, settlementText } from "@/lib/repRowText";
import { loadGoodsBook, NO_GOODS, repGoodsRows, withoutGoods, type GoodsBook } from "@/lib/repGoods";
import { deviceDays, deviceSettlements, inTheStore, isStoreRow, repStoreAccount, storeLines, storeRowText } from "@/lib/repStoreAccount";
import { RepStoreSheet, StoreBalance } from "@/components/RepStoreSheet";
import { confirmClosedMonthChange, ledgerEntryMonthDates, monthLabel, monthRange, recentMonths } from "@/lib/monthClosing";
import { moveRep, orderReps, REP_SORTS, loadRepSort, saveRepSort, type RepSort } from "@/lib/repOrder";
import { repPosition } from "@/lib/repPosition";
import { splitTableByCurrency } from "@/lib/repStatementDoc";
import { handoverGroupOf } from "@/lib/repHandoverGroups";
import { RepOpLogSheet } from "@/components/RepOpLogSheet";
import { balanceParts, balanceText, buildRepStatementPdf, handoverPartOf, last24h, makeFx, nonZero, repRowCells, repStatementTable, rowBalance, type Fx, type RepTableLine } from "@/lib/repStatementDoc";
import { AuthorMark } from "@/components/AuthorMark";
import { authorLine, type Authored } from "@/lib/authorMark";
import { syncInvoiceCash } from "@/lib/invoiceEdit";
import { loadWarehouses, saveWarehouses } from "@/lib/warehouseStore";

const EPSILON = 0.0001;

function currencyLabel(code: string): string {
  return LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code;
}

function todayDateInputValue(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Keeps a date's own order inside Arabic text (Unicode isolate). */
function ltrText(value: string): string {
  return `\u2066${value}\u2069`;
}



/** Everything on this page is shown in the currency the operator picked (أوقية, سيفا or both),
 * converted at each record's own locked rates (repAccount.ts's makeRepConverter). */
type RepDisplay = "MRU" | "SIFA" | "both";

const DISPLAY_KEY = "starnet.repDisplayCurrency";
const DISPLAY_LABELS: Record<RepDisplay, string> = { MRU: "أوقية", SIFA: "سيفا", both: "الاثنين" };


const FxContext = createContext<Fx>(makeFx(keepCurrency));

function useFx(): Fx {
  return useContext(FxContext);
}

const PERIOD_LABELS: Record<RepPeriodKind, string> = {
  day: "اليوم",
  yesterday: "الأمس",
  month: "الشهر",
  custom: "من - إلى",
  all: "الكل",
};

function RepresentativesPageInner() {
  const [representativeStore, setRepresentativeStore] = useState<RepresentativeStore>({});
  const [invoices, setInvoices] = useState<InvoiceList>([]);
  const [settlements, setSettlements] = useState<RepSettlementList>([]);
  /** 🏬 The store's goods: what is in a rep's warehouse is on him (lib/repGoods.ts). */
  const [goods, setGoods] = useState<GoodsBook>(NO_GOODS);
  const [storeItems, setStoreItems] = useState<StoreItemRegistry>({});
  const [ledgerStore, setLedgerStore] = useState<LedgerByAccount>({});
  const [clientStore, setClientStore] = useState<ClientStore>({});
  const [repBook, setRepBook] = useState<RepBookEntry[]>([]);
  const [accounts, setAccounts] = useState<StarlinkAccountSummary[]>(demoAccounts);
  const [showAddForm, setShowAddForm] = useState(false);
  // 📊 On a rep's phone this page is «تقاريري»: his own account only, nothing to change.
  const [repView, setRepView] = useKeptState("reps.view", false);
  const [editingRepId, setEditingRepId] = useState<string | null>(null);
  // 📄 A rep's own page is in the address: ?rep=<id>&tab=devices - so the phone's back button closes it, and "إقفال الشهر" (reports)
  // opens ?rep=<id>&month=yyyy-mm on that month, ready for its PDF.
  const params = useSearchParams();
  const page = useMemo(() => repPageOf(params), [params]);
  const listScroll = useRef<number | null>(null);
  const openedHere = useRef(false);
  function openRepPage(repId: string, tab: RepTab = "account") {
    if (page?.repId === repId) {
      // another tab of the same page: back still leaves the page, not tab by tab
      window.history.replaceState(null, "", repPageHref(repId, tab));
      return;
    }
    listScroll.current = window.scrollY;
    openedHere.current = true;
    window.history.pushState(null, "", repPageHref(repId, tab));
  }
  function closeRepPage() {
    if (openedHere.current) window.history.back();
    else window.history.replaceState(null, "", window.location.pathname);
  }
  // 📥 The requests under «🔔 يحتاج انتباهك»: closed until asked for, or when a notification / the home page brought him to them.
  const [requestsOpen, setRequestsOpen] = useKeptState("reps.requests", false);
  const requestsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const follow = () => {
      if (window.location.hash !== "#rep-inbox") return;
      setRequestsOpen(true);
      window.setTimeout(() => requestsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 400);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [setRequestsOpen]);
  // ☁️ The live link brought a rep's customer / device link (lib/liveSync.ts).
  useEffect(() => {
    const reload = () => {
      setClientStore(loadClientStore());
      if (isDemoMode()) setAccounts(loadDemoAccounts(demoAccounts));
    };
    window.addEventListener(LIVE_SYNC_EVENT, reload);
    return () => window.removeEventListener(LIVE_SYNC_EVENT, reload);
  }, []);

  /** Everything this page shows, read again from the phone - after a request is approved, a
   * record from the bot, coming back to the app, or 🔄 تحديث. */
  const reloadAll = useCallback(() => {
    let reps = loadRepresentativeStore();
    if (!isRepWorkspace()) {
      // 💱 A «سعر المندوب» saved before it kept the real rates: today's become its base (once).
      const currencies = loadCurrencyStore();
      const real = { MRU: getCurrency(currencies, "MRU")?.rateFromUsd, SIFA: getCurrency(currencies, "SIFA")?.rateFromUsd };
      let changed = false;
      for (const rep of Object.values(reps)) {
        if (!rep.usdRates) continue;
        const plan = withBaseRates(rep.usdRates, real);
        if (plan !== rep.usdRates) {
          reps = setRepRates(reps, rep.id, plan);
          changed = true;
        }
      }
      // 🗄 The resets older versions overwrote come back as saved versions (once).
      const seeded = seedRepResetHistory(reps, loadProfitReset());
      if (seeded !== reps) {
        reps = seeded;
        changed = true;
      }
      if (changed) saveRepresentativeStore(reps);
      // 🏦 A loan approved today before it lowered its app (أورانج…) now does.
      routeSavedBotLoans();
    }
    setRepresentativeStore(reps);
    setInvoices(loadInvoices());
    setSettlements(loadRepSettlements());
    setGoods(loadGoodsBook());
    setStoreItems(loadStoreItems());
    // 💱 «سعر المندوب» onto his shipments that don't carry it yet (recorded on his phone…).
    const planned = isRepWorkspace() ? { ledger: loadLedgerStore(), count: 0 } : applyRepRatePlans(loadLedgerStore(), Object.values(reps));
    if (planned.count) saveLedgerStore(planned.ledger);
    setLedgerStore(planned.ledger);
    setClientStore(loadClientStore());
    setRepBook(loadRepBook());
    const rep = isRepWorkspace();
    setRepView(rep);
    if (rep) {
      // His share on devices no longer his: their operations and names, read-only.
      const past = loadPastLedger();
      const ledger = loadLedgerStore();
      setLedgerStore(past ? { ...(past.ledger as unknown as LedgerByAccount), ...ledger } : ledger);
      const stubs = Object.entries(past?.names ?? {}).map(([id, name]) => ({ id, name, archivedAt: "past" }) as unknown as StarlinkAccountSummary);
      setAccounts([...loadDemoAccounts(demoAccounts), ...stubs]);
      return;
    }
    if (isDemoMode()) {
      setAccounts(loadDemoAccounts(demoAccounts));
      return;
    }
    if (!isLoggedIn()) return;
    listAccounts().then(setAccounts).catch(() => {});
  }, []);

  useEffect(() => {
    reloadAll();
    // A rep's ✏️ / 📝 / 💵 from the bot changed something meanwhile, or the app came back.
    const onVisible = () => {
      if (document.visibilityState === "visible") reloadAll();
    };
    window.addEventListener(ACCOUNTS_CHANGED_EVENT, reloadAll);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(ACCOUNTS_CHANGED_EVENT, reloadAll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reloadAll]);

  const [refreshing, setRefreshing] = useState(false);
  async function refreshNow() {
    setRefreshing(true);
    reloadAll();
    // The reps' bots answer from a prepared copy - hand them the new figures now too.
    await refreshTelegramReplies().catch(() => {});
    setRefreshing(false);
  }

  const representatives = useMemo(() => listRepresentatives(representativeStore), [representativeStore]);
  const openRep = page ? representativeStore[page.repId] : undefined;
  // in: the top of his page; back out: the list where it was left
  const openRepId = openRep?.id;
  useEffect(() => {
    if (openRepId) window.scrollTo(0, 0);
    else if (listScroll.current !== null) {
      window.scrollTo(0, listScroll.current);
      listScroll.current = null;
      openedHere.current = false;
    }
  }, [openRepId]);
  // His own customers (repClients.ts): what they owe him, and what he owes us for them.
  const replays = useMemo(() => replayRepClients(clientStore, accounts, ledgerStore, repBook), [clientStore, accounts, ledgerStore, repBook]);
  const deletedOps = useMemo(() => (typeof window === "undefined" ? [] : deletedNow()), [clientStore, ledgerStore, settlements, repBook, representativeStore]); // eslint-disable-line react-hooks/exhaustive-deps -- read again after any change of the records

  // ↕️ the cards' order (his Nov 1 2026 choice): his own / by name / most devices / most owed - this phone's view setting
  const [repSort, setRepSort] = useState<{ sort: RepSort; order: string[] }>({ sort: "manual", order: [] });
  const [orderSheet, setOrderSheet] = useState(false);
  useEffect(() => setRepSort(loadRepSort()), []);
  function chooseRepSort(sort: RepSort, order: string[]) {
    setRepSort({ sort, order });
    saveRepSort(sort, order);
  }

  // Display currency (أوقية / سيفا / both) - a per-phone view setting, not business data.
  const [display, setDisplay] = useState<RepDisplay>("MRU");
  const [rates, setRates] = useState<Record<string, number | undefined>>({});
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DISPLAY_KEY);
      if (saved === "MRU" || saved === "SIFA" || saved === "both") setDisplay(saved);
    } catch {
      // storage unavailable - keep أوقية
    }
    const store = loadCurrencyStore();
    const next: Record<string, number | undefined> = {};
    for (const c of Object.values(store)) next[c.code] = c.rateFromUsd;
    next.MRU = getCurrency(store, "MRU")?.rateFromUsd;
    next.SIFA = getCurrency(store, "SIFA")?.rateFromUsd;
    setRates(next);
  }, []);
  function chooseDisplay(next: RepDisplay) {
    setDisplay(next);
    try {
      window.localStorage.setItem(DISPLAY_KEY, next);
    } catch {
      // ignore
    }
  }
  const fx = useMemo(() => makeFx(makeRepConverter(display === "both" ? ["MRU", "SIFA"] : [display], rates)), [display, rates]);
  const orderedReps = useMemo(() => {
    const devices: Record<string, number> = {};
    for (const a of accounts) if (a.representativeId && !a.deletedAt) devices[a.representativeId] = (devices[a.representativeId] ?? 0) + 1;
    const owed: Record<string, number> = {};
    if (repSort.sort === "owed") {
      const toMru = makeRepConverter(["MRU"], rates);
      for (const rep of representatives) {
        owed[rep.id] = repPosition({ rep, clients: clientStore, accounts, ledgerStore, book: repBook, invoices: [], settlements: deviceSettlements(settlements), convert: toMru }).net.MRU ?? 0;
      }
    }
    return orderReps(representatives, repSort.sort, { order: repSort.order, devices, owed });
  }, [representatives, repSort, accounts, rates, clientStore, ledgerStore, repBook, settlements]);
  // 💱 each rep in his own one currency (his Oct 31 2026 rule) - the toggle above only for a rep with none known
  const currencyCtx = useMemo(() => (typeof window === "undefined" ? null : loadPartyCurrencyContext()), [ledgerStore, settlements]);
  const repCurrency = (rep: Representative) => repCurrencyOf(rep, currencyCtx ? autoCurrencyOf("rep", rep.id, currencyCtx) : undefined);
  const repFxOf = (rep: Representative) => {
    const c = repCurrency(rep);
    return c ? makeFx(makeRepConverter([c], rates)) : fx;
  };

  /** Today's rates, locked onto a new settlement so it always converts the same way. */
  function lockedRates(currencyCode: string): Record<string, number> {
    const result: Record<string, number> = {};
    for (const code of ["MRU", "SIFA", currencyCode]) {
      const rate = code === "USD" ? 1 : rates[code];
      if (rate) result[code] = rate;
    }
    return result;
  }

  const overview = useMemo(() => {
    const owed: Record<string, number> = {};
    const repShare: Record<string, number> = {};
    const ourShare: Record<string, number> = {};
    for (const rep of representatives) {
      const active = splitRepRecords(rep, { deviceRows: listRepDeviceCommissions(rep.id, ledgerStore), invoices, settlements }, "active");
      const days = buildRepDailyStatement(rep.id, active.deviceRows, active.invoices, active.settlements);
      const st = buildRepPeriodStatement(days, {}, fx.convert);
      for (const [c, v] of Object.entries(st.totals.repShare)) repShare[c] = (repShare[c] ?? 0) + v;
      for (const [c, v] of Object.entries(st.totals.ourShare)) ourShare[c] = (ourShare[c] ?? 0) + v;
      // his two accounts are never added together: what is his in one is his, whatever he owes in the other
      const store: Record<string, number> = {};
      for (const [code, v] of Object.entries(repStoreAccount(rep, { invoices, settlements, goods }).balance)) for (const [c, x] of Object.entries(fx.convert(v, code))) store[c] = (store[c] ?? 0) + x;
      for (const part of [buildRepPeriodStatement(deviceDays(days), {}, fx.convert).closing, store]) for (const [c, v] of Object.entries(part)) if (v > EPSILON) owed[c] = (owed[c] ?? 0) + v;
    }
    return { owed, repShare, ourShare };
  }, [representatives, ledgerStore, invoices, settlements, goods, fx]);

  function saveReps(next: RepresentativeStore) {
    setRepresentativeStore(next);
    saveRepresentativeStore(next);
  }

  function saveSettlementList(next: RepSettlementList) {
    setSettlements(next);
    saveRepSettlements(next);
  }

  function handleCreate(input: CreateRepresentativeInput) {
    saveReps(createRepresentative(representativeStore, input).store);
    setShowAddForm(false);
  }

  function handleUpdate(id: string, input: CreateRepresentativeInput) {
    saveReps(updateRepresentative(representativeStore, id, input));
    setEditingRepId(null);
  }

  function handleSettlement(representativeId: string, input: UpdateRepSettlementInput): string | null {
    if (!confirmClosedMonthChange([input.date])) return "لم تُحفظ العملية (الشهر مُقفل)";
    if (input.kind === "cashHandover" && !input.store) {
      // First what he owes us for his own customers' devices, then (the rest) a cash handover.
      const handover = recordRepMoneyHandover(representativeId, { ...input, rates: lockedRates(input.currencyCode) }, accounts);
      if (!handover.ok) return handover.message;
      reloadAll();
      return null;
    }
    const result = recordRepSettlement(settlements, { representativeId, ...input, rates: lockedRates(input.currencyCode) });
    if (!result.ok) return result.message;
    saveSettlementList(result.settlements);
    saveCashEntries(postRepSettlementToCash(loadCashEntries(), result.settlement, representativeStore[representativeId]?.name ?? ""));
    return null;
  }

  // An edited settlement re-posts its own cash entry (removed + posted again from the new values).
  function handleUpdateSettlement(settlementId: string, input: UpdateRepSettlementInput): string | null {
    const current = settlements.find((s) => s.id === settlementId);
    if (!confirmClosedMonthChange([current?.date, input.date])) return "لم يُحفظ التعديل (الشهر مُقفل)";
    const result = updateRepSettlement(settlements, settlementId, { ...input, rates: lockedRates(input.currencyCode) });
    if (!result.ok) return result.message;
    saveSettlementList(result.settlements);
    const repName = representativeStore[result.settlement.representativeId]?.name ?? "";
    saveCashEntries(postRepSettlementToCash(removeLinkedCashEntries(loadCashEntries(), settlementId), result.settlement, repName));
    return null;
  }

  function handleDeleteSettlement(settlementId: string) {
    if (!confirmClosedMonthChange([settlements.find((s) => s.id === settlementId)?.date])) return;
    const ids = linkedSettlementIds(settlements, settlementId);
    saveSettlementList(ids.reduce((list, id) => deleteRepSettlement(list, id), settlements));
    saveCashEntries(ids.reduce((cash, id) => removeLinkedCashEntries(cash, id), loadCashEntries()));
  }

  function handleShipmentShare(accountId: string, entryId: string, patch: ShipmentRepPatch): string | null {
    const entry = ledgerStore[accountId]?.find((e) => e.id === entryId);
    if (entry && !confirmClosedMonthChange(ledgerEntryMonthDates(entry))) return "لم يُحفظ التعديل (الشهر مُقفل)";
    const result = setShipmentRepShare(ledgerStore, accountId, entryId, patch);
    if (!result.ok) return result.message;
    setLedgerStore(result.ledgerStore);
    saveLedgerStore(result.ledgerStore);
    markDeviceTouched(accountId); // 🕘
    return null;
  }

  // 👥 «زبائنه يبقون عندي» turned on (his Oct 29 2026 report «سحبت زبائن المندوب حافظ لا يظهرون عندي»): the
  // customers already his come back to his own customers - their debt so far on them (carry) or left on the rep.
  const [returnAsk, setReturnAsk] = useState<{ repId: string; ids: string[] } | null>(null);
  function handleReturnClients(ids: string[], carry: boolean) {
    const at = new Date().toISOString();
    const next = { ...clientStore };
    for (const id of ids) if (next[id]) next[id] = moveClientToOwner(next[id]!, undefined, carry, at);
    setClientStore(commitClientStore(clientStore, next));
    setReturnAsk(null);
    void refreshTelegramReplies().catch(() => {});
  }

  // "نقل ديون زبائنه عليه": each customer (with all his devices) becomes the rep's, his balance too.
  function handleTransferClients(repId: string, clientIds: string[]) {
    setClientStore(commitClientStore(clientStore, transferClientsToRep(clientStore, repId, clientIds, new Date().toISOString())));
    const ids = new Set(clientIds);
    const nextAccounts = accounts.map((a) => (a.clientId && ids.has(a.clientId) && !a.deletedAt ? { ...a, representativeId: repId } : a));
    setAccounts(isDemoMode() ? commitDemoAccounts(accounts, nextAccounts, "rep-transfer") : nextAccounts);
    void refreshTelegramReplies().catch(() => {});
  }

  /** «كله للمندوب»: every live device of a mixed customer becomes the rep's, then the customer. */
  function handleMixedToRep(repId: string, clientId: string) {
    // The transfer itself gives every live device of the customer to the rep.
    handleTransferClients(repId, [clientId]);
  }

  /** «👤 زبون باسم الجهاز»: a device of the rep with no customer gets one (named after it) - his. */
  function handleLooseDevice(repId: string, accountId: string) {
    const device = accounts.find((a) => a.id === accountId);
    if (!device) return;
    const created = createClient(clientStore, { name: device.name || "زبون" });
    const nextAccounts = accounts.map((a) => (a.id === accountId ? { ...a, clientId: created.client.id } : a));
    setAccounts(isDemoMode() ? commitDemoAccounts(accounts, nextAccounts, "rep-loose") : nextAccounts);
    const moved = transferClientsToRep(created.store, repId, [created.client.id], new Date().toISOString());
    setClientStore(commitClientStore(clientStore, moved));
    void refreshTelegramReplies().catch(() => {});
  }

  function handleReset(repId: string, resets: RepResets) {
    saveReps(setRepresentativeResets(representativeStore, repId, resets));
  }

  // Deleting a rep removes his settlements (and their cash entries) and his share of every
  // shipment/sale; his devices stay, without a representative.
  function handleDeleteRep(repId: string) {
    const plan = planRepDeletion(repId, { settlements, ledgerStore, invoices, accounts, warehouses: loadWarehouses() });
    saveSettlementList(plan.settlements);
    let cash = loadCashEntries();
    for (const id of plan.removedSettlementIds) cash = removeLinkedCashEntries(cash, id);
    for (const id of plan.cashInvoiceIds) cash = syncInvoiceCash(cash, plan.invoices.find((i) => i.id === id), id);
    saveWarehouses(plan.warehouses);
    saveCashEntries(cash);
    setLedgerStore(plan.ledgerStore);
    saveLedgerStore(plan.ledgerStore);
    setInvoices(plan.invoices);
    saveInvoices(plan.invoices);
    setAccounts(isDemoMode() ? commitDemoAccounts(accounts, plan.accounts, "rep-delete") : plan.accounts);
    saveReps(deleteRepresentative(representativeStore, repId));
    // 🚫 his phone stops too: no link outlives the rep
    dropRepLink(repId);
  }

  return (
    <FxContext.Provider value={fx}>
    <main className="home">
      {!openRep && (
      <>
      <div className="session-header">
        <Link href="/" className="btn-link">
          ← رجوع
        </Link>
        <h1 className="section-title">{repView ? "📊 تقاريري" : `المندوبون${representatives.length > 0 ? ` (${representatives.length})` : ""}`}</h1>
        <button type="button" className="btn-link rep-refresh" onClick={() => void refreshNow()} disabled={refreshing}>
          {refreshing ? "⏳" : "🔄 تحديث"}
        </button>
      </div>

      {!repView && <RepAttentionList reps={orderedReps} accounts={accounts} requestsOpen={requestsOpen} onRequests={() => setRequestsOpen((v) => !v)} />}

      {!repView && (
        <div ref={requestsRef} hidden={!requestsOpen}>
          <RenewRequestsSection />
          <RepInboxSection />
          <RepRequestsSection
            representatives={representatives}
            accounts={accounts}
            clientStore={clientStore}
            onChanged={() => {
              reloadAll();
              // The rep's bot shows his new balance / debts right away, not a minute later.
              void refreshTelegramReplies().catch(() => {});
            }}
          />
        </div>
      )}
      </>
      )}

      <section className="section">
        <div className="party-section party-section-reps">
          {!openRep && (
          <details className="rep-totals" data-tour="rep-totals">
          <summary>مجموع الأرباح والمستحقات</summary>
          <div className="rep-display" role="radiogroup" aria-label="عرض المبالغ بـ">
            <span>عرض المبالغ بـ</span>
            {(["MRU", "SIFA", "both"] as RepDisplay[]).map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={display === d}
                className={`rep-display-option${display === d ? " rep-display-option-active" : ""}`}
                onClick={() => chooseDisplay(d)}
              >
                {DISPLAY_LABELS[d]}
              </button>
            ))}
          </div>
          {!repView && <div className="rep-overview">
            <div className="rep-overview-item">
              <span>حصة المندوبين من أرباح الأجهزة</span>
              <strong>{fx.list(overview.repShare)}</strong>
            </div>
            <div className="rep-overview-item rep-overview-ours">
              <span>حصتي من أرباح أجهزتهم</span>
              <strong>{fx.list(overview.ourShare)}</strong>
            </div>
            <div className="rep-overview-item rep-overview-owed">
              <span>مستحق للمندوبين الآن</span>
              <strong>{fx.list(nonZero(overview.owed).length ? overview.owed : {})}</strong>
            </div>
          </div>}
          </details>
          )}

          {!repView && !openRep && (
            <div className="agent-actions">
              <SendRatesToReps reps={representatives} accounts={accounts} />
              <DuplicatesButton accounts={accounts} />
            </div>
          )}

          {!repView && !openRep && <div className="party-toolbar">
            {representatives.length > 1 && (
              <select
                className="search-input rep-sort-select"
                aria-label="ترتيب المندوبين"
                data-tour="rep-sort"
                value={repSort.sort}
                onChange={(e) => chooseRepSort(e.target.value as RepSort, repSort.order)}
              >
                {REP_SORTS.map((o) => (
                  <option key={o.id} value={o.id}>
                    ↕️ {o.label}
                  </option>
                ))}
              </select>
            )}
            {representatives.length > 1 && repSort.sort === "manual" && (
              <button type="button" className="btn-icon" onClick={() => setOrderSheet(true)}>
                ✎ رتّب
              </button>
            )}
            <button type="button" className="btn-icon" onClick={() => setShowAddForm((v) => !v)}>
              {showAddForm ? "إلغاء" : "+ إضافة مندوب"}
            </button>
          </div>}

          {showAddForm && !openRep && <RepresentativeForm onSubmit={handleCreate} onCancel={() => setShowAddForm(false)} />}

          {representatives.length === 0 && !showAddForm ? (
            <p className="empty-state">لا يوجد مندوبون بعد.</p>
          ) : (
            <ul className={openRep ? "rep-page-holder" : "party-card-list"}>
              {(openRep ? [openRep] : orderedReps).map((rep) =>
                editingRepId === rep.id ? (
                  <li key={rep.id} className="party-card">
                    <RepresentativeForm
                      initial={rep}
                      onSubmit={(input) => handleUpdate(rep.id, input)}
                      onCancel={() => setEditingRepId(null)}
                    />
                  </li>
                ) : (
                  <FxContext.Provider key={rep.id} value={repFxOf(rep)}>
                  <RepCard
                    representative={rep}
                    currency={repCurrency(rep)}
                    representatives={representatives}
                    invoices={invoices}
                    settlements={settlements}
                    goods={goods}
                    ledgerStore={ledgerStore}
                    accounts={accounts}
                    clientStore={clientStore}
                    replays={replays}
                    deletedOps={deletedOps}
                    repBook={repBook}
                    onTransferClients={(ids) => handleTransferClients(rep.id, ids)}
                    onMixedToRep={(clientId) => handleMixedToRep(rep.id, clientId)}
                    onLooseDevice={(accountId) => handleLooseDevice(rep.id, accountId)}
                    storeItems={storeItems}
                    tab={openRep ? page!.tab : null}
                    onOpen={(tab) => openRepPage(rep.id, tab)}
                    onClose={closeRepPage}
                    onEdit={() => setEditingRepId(rep.id)}
                    onReload={reloadAll}
                    onSettle={(input) => handleSettlement(rep.id, input)}
                    onUpdateSettlement={handleUpdateSettlement}
                    onDeleteSettlement={handleDeleteSettlement}
                    onShipmentShare={handleShipmentShare}
                    onReset={(resets) => handleReset(rep.id, resets)}
                    onSetCustomersHidden={(hidden) => saveReps(setRepCustomersHidden(representativeStore, rep.id, hidden))}
                    onSetCustomersStay={(stay) => {
                      saveReps(setRepCustomersStay(representativeStore, rep.id, stay));
                      // 👥 the customers already his: bring them back too? (who carries their debt - his choice)
                      const ids = stay ? Object.values(clientStore).filter((c) => currentRepOfClient(c) === rep.id).map((c) => c.id) : [];
                      if (ids.length > 0) setReturnAsk({ repId: rep.id, ids });
                    }}
                    onSetAutoStatement={(on) => saveReps(setRepAutoStatement(representativeStore, rep.id, on))}
                    ownClientIds={rep.customersStay ? Object.values(clientStore).filter((c) => currentRepOfClient(c) === rep.id).map((c) => c.id) : []}
                    onAskReturnClients={(ids) => setReturnAsk({ repId: rep.id, ids })}
                    onSetRates={(plan, since) => {
                      saveReps(setRepRates(representativeStore, rep.id, plan));
                      const stamped = stampRepRates(ledgerStore, rep.id, plan, since);
                      if (stamped.count) {
                        saveLedgerStore(stamped.ledger);
                        setLedgerStore(stamped.ledger);
                      }
                      return stamped.count;
                    }}
                    onDelete={() => {
                      handleDeleteRep(rep.id);
                      if (openRep) closeRepPage();
                    }}
                    onLedgerChange={setLedgerStore}
                    focusMonth={openRep ? page!.month : undefined}
                    readOnly={repView}
                  />
                  </FxContext.Provider>
                ),
              )}
            </ul>
          )}
        </div>
      </section>
      {orderSheet && (
        <PartySheet title="✎ رتّب بطاقات المندوبين" onClose={() => setOrderSheet(false)}>
          <ol className="rep-order-list">
            {orderedReps.map((rep, i) => (
              <li key={rep.id}>
                <span>{rep.name}</span>
                <button type="button" className="btn-icon" aria-label={`قدّم ${rep.name}`} disabled={i === 0} onClick={() => chooseRepSort("manual", moveRep(orderedReps.map((r) => r.id), rep.id, -1))}>
                  ▲
                </button>
                <button type="button" className="btn-icon" aria-label={`أخّر ${rep.name}`} disabled={i === orderedReps.length - 1} onClick={() => chooseRepSort("manual", moveRep(orderedReps.map((r) => r.id), rep.id, 1))}>
                  ▼
                </button>
              </li>
            ))}
          </ol>
        </PartySheet>
      )}
      {returnAsk && (() => {
        const repName = representativeStore[returnAsk.repId]?.name ?? "المندوب";
        const names = returnAsk.ids.map((id) => clientStore[id]?.name).filter(Boolean);
        return (
          <PartySheet title={`👥 زبائن ${repName} يرجعون إليك؟`} onClose={() => setReturnAsk(null)}>
            <p className="settings-hint">
              {returnAsk.ids.length} زبون صاروا لـ{repName} من قبل: {names.slice(0, 8).join("، ")}
              {names.length > 8 ? ` و${names.length - 8} آخرين` : ""}. يرجعون إلى زبائنك - ما عليهم حتى الآن؟
            </p>
            <div className="party-sheet-options">
              <button type="button" className="party-sheet-option" onClick={() => handleReturnClients(returnAsk.ids, true)}>
                <span aria-hidden="true">👤</span>
                <span>
                  <strong>على الزبائن (ينتقل معهم)</strong>
                  <small>يرجعون إلى زبائنك، وما عليهم يصير عليهم</small>
                </span>
              </button>
              <button type="button" className="party-sheet-option" onClick={() => handleReturnClients(returnAsk.ids, false)}>
                <span aria-hidden="true">🤝</span>
                <span>
                  <strong>يبقى على {repName}</strong>
                  <small>يرجعون إلى زبائنك من اليوم، وما سبق يبقى دينًا على {repName}</small>
                </span>
              </button>
              <button type="button" className="party-sheet-option" onClick={() => setReturnAsk(null)}>
                <span aria-hidden="true">✋</span>
                <span>
                  <strong>يبقون زبائنه</strong>
                  <small>فقط زبائن أجهزته الجديدة يبقون عندك</small>
                </span>
              </button>
            </div>
          </PartySheet>
        );
      })()}
    </main>
    </FxContext.Provider>
  );
}

interface RepCardProps {
  /** 💱 His one currency (repCurrencyOf) - null = the page toggle. */
  currency?: "MRU" | "SIFA" | null;
  representative: Representative;
  representatives: Representative[];
  invoices: InvoiceList;
  settlements: RepSettlementList;
  goods: GoodsBook;
  ledgerStore: LedgerByAccount;
  accounts: StarlinkAccountSummary[];
  clientStore: ClientStore;
  replays: Map<string, ClientReplay>;
  /** 🗑️ Every deleted operation - read once for all the cards (it goes through the whole ledger). */
  deletedOps: DeletedOp[];
  repBook: RepBookEntry[];
  onTransferClients: (clientIds: string[]) => void;
  onMixedToRep: (clientId: string) => void;
  onLooseDevice: (accountId: string) => void;
  storeItems: StoreItemRegistry;
  onEdit: () => void;
  /** Reads the phone's stores again (his account in the store saves by itself). */
  onReload: () => void;
  onSettle: (input: UpdateRepSettlementInput) => string | null;
  onUpdateSettlement: (settlementId: string, input: UpdateRepSettlementInput) => string | null;
  onDeleteSettlement: (settlementId: string) => void;
  onShipmentShare: (accountId: string, entryId: string, patch: ShipmentRepPatch) => string | null;
  onReset: (resets: RepResets) => void;
  onDelete: () => void;
  onLedgerChange: (next: LedgerByAccount) => void;
  /** 📄 null = his card in the list; else his own page, on this tab. */
  tab: RepTab | null;
  onOpen: (tab: RepTab) => void;
  onClose: () => void;
  /** Open the statement on this month (yyyy-mm). */
  focusMonth?: string;
  /** 📊 The rep's own «تقاريري»: everything to read, nothing to change. */
  readOnly?: boolean;
  /** 🔒 «زبائنه عنده فقط» on/off (repSeparation.ts). */
  onSetCustomersHidden?: (hidden: boolean) => void;
  /** 👥 «زبائنه يبقون عندي» on/off (repStore.customersStay). */
  onSetCustomersStay?: (stay: boolean) => void;
  /** 📄 «كشف بعد كل عملية» on/off (repStore.autoStatement). */
  onSetAutoStatement?: (on: boolean) => void;
  /** 👥 With «زبائنه يبقون عندي» on: the customers still his, to offer them back. */
  ownClientIds?: string[];
  onAskReturnClients?: (ids: string[]) => void;
  /** 💱 «سعر المندوب» (repRates.ts): sets / removes his rates from a day - returns how many of his
   * shipments changed. */
  onSetRates?: (plan: RepRatePlan | null, since: string) => number;
}

type RepSheet =
  | { kind: "settle" | "whatsapp" | "menu" | "send" | "review" | "reset" | "delete" | "appCode" | "rates" }
  | { kind: "settlement"; settlement: RepSettlement }
  | { kind: "shipment"; row: RepDeviceCommissionRow }
  | { kind: "customerOp"; op: RepCustomerOp }
  | { kind: "repClient"; clientId: string }
  | { kind: "transfer" }
  | { kind: "doubles" }
  | { kind: "audit" }
  | { kind: "compare" }
  | { kind: "earnings" }
  | null;

/** ✍️ The record behind a statement row - for «سجّلها» (lib/authorMark.ts). */
function rowAuthor(row: RepStatementRow, ledger: LedgerByAccount): Authored | undefined {
  if (row.type === "device") return row.row.entry;
  if (row.type === "settlement") return row.settlement;
  if (row.type === "invoice") return row.row.invoice;
  if (row.type === "customer") return ledger[row.op.accountId]?.find((e) => e.id === row.op.entryId);
  return undefined;
}

function RepCard({
  currency = null,
  representative: rep,
  representatives,
  invoices,
  settlements,
  goods,
  ledgerStore,
  accounts,
  clientStore,
  replays: allReplays,
  deletedOps,
  repBook,
  onTransferClients,
  onMixedToRep,
  onLooseDevice,
  storeItems,
  tab,
  onOpen,
  onClose,
  onEdit,
  onReload,
  onSettle,
  onUpdateSettlement,
  onDeleteSettlement,
  onShipmentShare,
  onReset,
  onDelete,
  onLedgerChange,
  focusMonth,
  readOnly = false,
  onSetCustomersHidden,
  onSetCustomersStay,
  onSetAutoStatement,
  ownClientIds = [],
  onAskReturnClients,
  onSetRates,
}: RepCardProps) {
  // 🔒 His customers stay with him: no customer list here, only what he owes.
  const customersHidden = Boolean(rep.customersHidden);
  const [sheet, setSheet] = useState<RepSheet>(null);
  // 📂 «حساباته»: the full page of his accounts (his Oct 12 2026 ask).
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [opLogOpen, setOpLogOpen] = useState(false);
  const [periodKind, setPeriodKind] = useKeptState<RepPeriodKind>("reps.periodKind", "all");
  const [customPeriod, setCustomPeriod] = useKeptState<RepPeriod>("reps.customPeriod", { from: "", to: "" });
  const thisMonth = todayDateInputValue().slice(0, 7);
  const [periodMonth, setPeriodMonth] = useState(thisMonth);
  const [olderOpen, setOlderOpen] = useKeptState("reps.olderOpen", false);
  const monthChoices = useMemo(() => {
    const recent = recentMonths(todayDateInputValue(), 12);
    return recent.includes(periodMonth) ? recent : [periodMonth, ...recent];
  }, [periodMonth]);
  useEffect(() => {
    if (!focusMonth) return;
    setPeriodKind("month");
    setPeriodMonth(focusMonth);
    setOlderOpen(true);
  }, [focusMonth]);
  // 🗄 Which version of his account the statement shows: 0 = the current one, then each period
  // between two earlier resets (lib/repResets.ts).
  const [versionIndex, setVersionIndex] = useState(0);
  const versions = useMemo(() => repVersions(rep), [rep]);
  const version = versions[versionIndex] ?? versions[0]!;
  const showArchive = versionIndex > 0 && versionIndex < versions.length;

  const fx = useFx();
  // 💱 His operations in another currency than his (partyCurrency.ts) - «⚠️ عملة مختلفة» on the line.
  const wrongCurrency = useMemo(
    () =>
      mismatchedEntryIds({
        accounts,
        clients: clientStore,
        reps: Object.fromEntries(representatives.map((r) => [r.id, r])),
        ledger: ledgerStore,
        repWorkspace: isRepWorkspace(),
      }),
    [accounts, clientStore, representatives, ledgerStore],
  );
  // A device operation opened for editing - a shipment, or a customer's renewal / payment (✎).
  const [editingShipment, setEditingShipment] = useState<{ accountId: string; entry: LedgerEntry; startAmount?: number } | null>(null);
  // ➕ «أضفه عندي» from «📥 قارن بكشف المندوب»: his line, waiting for the device and the form
  const [compareAdd, setCompareAdd] = useState<CompareAddDraft | null>(null);
  const allDeviceRows = useMemo(() => listRepDeviceCommissions(rep.id, ledgerStore), [rep.id, ledgerStore]);
  // ⚠️ a device with two shares in one month (his Nov 13 2026 report) - told, never changed by itself
  // 🧹 what he hid is not shown again until another share lands on that device; nothing is deleted
  const [doublesSeen, setDoublesSeen] = useState<DoublesSeen>(loadDoublesSeen);
  const allDoubles = useMemo(() => doubleShareGroups(allDeviceRows, loadDoubleCutoffs()[rep.id]), [allDeviceRows, rep.id]);
  const doubleShares = useMemo(() => allDoubles.filter((g) => !isDoubleHidden(doublesSeen, rep.id, g)), [allDoubles, doublesSeen, rep.id]);
  const hiddenDoubles = useMemo(() => allDoubles.filter((g) => isDoubleHidden(doublesSeen, rep.id, g)), [allDoubles, doublesSeen, rep.id]);
  const [doublesNote, setDoublesNote] = useState("");
  const keepDoublesSeen = (change: typeof hideDoubles, groups: typeof allDoubles) => {
    // (read again: another phone of the team may have hidden some meanwhile)
    const next = change(loadDoublesSeen(), rep.id, groups, new Date().toISOString());
    if (!saveDoublesSeen(next)) return setDoublesNote("⚠️ لم يُحفظ - ذاكرة الهاتف ممتلئة");
    setDoublesNote("");
    setDoublesSeen(next);
  };
  const secondShares = useMemo(() => new Set(doubleShares.flatMap((g) => g.rows.slice(1).map((r) => r.entry.id))), [doubleShares]);
  // Only records after his reset (تصفير) count; older ones are the archive.
  const active = useMemo(
    () => splitRepRecords(rep, { deviceRows: allDeviceRows, invoices, settlements }, "active"),
    [rep, allDeviceRows, invoices, settlements],
  );
  const deviceRows = active.deviceRows;
  // 🏬 his account in the store, apart from the one of his devices (lib/repStoreAccount.ts) - never on his own phone
  const store = useMemo(() => repStoreAccount(rep, { invoices, settlements, goods, deleted: deletedOps }), [rep, invoices, settlements, goods, deletedOps]);
  const hasStore = !readOnly && inTheStore(rep, store, goods);
  const [storeOpen, setStoreOpen] = useState(false);
  const deviceTotals = useMemo(() => totalRepDeviceCommissions(deviceRows), [deviceRows]);
  // His live devices - the same ones «📤 إرسال نسخته» sends (deleted / archived ones are not).
  const devices = accounts.filter((a) => a.representativeId === rep.id && !a.deletedAt && !a.archivedAt);
  // 📋 What his phone lacks since the last copy he was sent (his choice: «أرسلها بيدي» + a warning).
  // 🔗 A rep whose phone is on the link gets everything by itself: no file to send, nothing to warn about.
  const gaps = repOnLink(rep.id) ? null : copyGaps(loadRepCopySentDevices()[rep.id], accounts, rep.id);
  const retiredCount = accounts.filter((a) => a.representativeId === rep.id && (a.deletedAt || a.archivedAt)).length;
  // 🔄 After his reset («من 0 إلى 0») his customer lines read only the later operations, like his share.
  const ledgerNow = useMemo(() => ledgerAfterRepReset(rep.resetFrom, ledgerStore), [rep.resetFrom, ledgerStore]);
  const replays = useMemo(
    () => (rep.resetFrom ? replayRepClients(clientStore, accounts, ledgerNow, bookAfterRepReset(rep.resetFrom, repBook)) : allReplays),
    [rep.resetFrom, clientStore, accounts, ledgerNow, repBook, allReplays],
  );
  // His own customers (repClients.ts) - what they owe him, and what he owes us for them.
  const repClients = useMemo(() => listRepClients(rep.id, clientStore, accounts, replays), [rep.id, clientStore, accounts, replays]);
  // 📒 every operation that is his debt to us, newest first - with «🔒 زبائنه عنده فقط» every
  // operation on his devices (his Oct 2026 rule: «كل الديون… مسجّلة على المندوب»).
  const operations = useMemo(
    () => repOperations(rep.id, replays, accounts, ledgerNow, { allHisDevices: customersHidden }),
    [rep.id, replays, accounts, ledgerNow, customersHidden],
  );
  const owedToUsForClients = useMemo(
    () => (customersHidden ? operationsBalance(operations) : sumBalances(repClients.map((r) => r.owedToUs))),
    [customersHidden, operations, repClients],
  );
  const clientsOweHim = useMemo(() => sumBalances(repClients.map((r) => r.book)), [repClients]);
  // 🔁 Everything still owed to us through his devices: what moves onto him, and what to review.
  const untangle = useMemo(() => planRepUntangle(rep.id, clientStore, accounts, ledgerNow), [rep.id, clientStore, accounts, ledgerNow]);
  const transferCandidates = untangle.clean;
  const untangleCount = untangle.clean.length + untangle.mixed.length + untangle.loose.length;
  // 📒 every operation of his customers that is his debt to us, newest first.
  const [showOps, setShowOps] = useState(false);
  // What the customers of his devices still owe US - only those not yet his own customers (none
  // when his customers are his alone: then all of it is his, above).
  const devicesDebt = useMemo(
    () => (customersHidden ? { rows: [], totalByCurrency: {} } : repDevicesDebt(rep.id, accounts.filter((a) => !a.clientId || !replays.has(a.clientId)), ledgerNow)),
    [customersHidden, rep.id, accounts, ledgerNow, replays],
  );
  const owedByDevice = customersHidden ? operationsByDevice(operations) : new Map(devicesDebt.rows.map((row) => [row.accountId, row.owed]));

  /** Everything of his, the store with it: what the statement sent to him is made from. */
  const wholeDays = useMemo(() => {
    const archive = showArchive;
    const source = archive
      ? {
          deviceRows: allDeviceRows.filter((row) => inRepVersion(version, shipmentProfitMoment(row.entry))),
          invoices: invoices.filter((inv) => inv.representativeId !== rep.id || inRepVersion(version, inv)),
          settlements: settlements.filter((s) => s.representativeId !== rep.id || inRepVersion(version, s)),
        }
      : active;
    // 📡 His customers' device operations (his debt to us) run in the same balance (his Oct 2026 choice).
    const customerOps = archive
      ? repOperations(rep.id, allReplays, accounts, ledgerStore, { allHisDevices: customersHidden }).filter((op) => inRepVersion(version, { date: op.date, createdAt: op.at }))
      : operations;
    // 🗑️ his deleted operations, where they were deleted (not in an archived version)
    const deleted = archive ? [] : repDeletedRows(rep.id, deletedOps, new Set(operations.map((o) => o.accountId)), rep.resetFrom?.at);
    return buildRepDailyStatement(rep.id, source.deviceRows, source.invoices, source.settlements, customerOps, deleted, repGoodsRows(rep, goods, version));
  }, [showArchive, version, rep, allDeviceRows, invoices, settlements, goods, active, operations, allReplays, accounts, ledgerStore, customersHidden, deletedOps]);
  /** 📡 The account of his devices: what this page shows, the store's lines apart. */
  const allDays = useMemo(() => (readOnly ? wholeDays : deviceDays(wholeDays)), [readOnly, wholeDays]);
  const period = periodKind === "month" ? monthRange(periodMonth) : repPeriod(periodKind, todayDateInputValue(), customPeriod);
  const statement = useMemo(() => buildRepPeriodStatement(allDays, period, fx.convert), [allDays, period.from, period.to, fx]); // eslint-disable-line react-hooks/exhaustive-deps
  // 🧾 «الآن»: his whole current account, whatever the period below; the last 24 hours under it.
  const nowStatement = useMemo(() => buildRepPeriodStatement(allDays, {}, fx.convert), [allDays, fx]);
  const nowNative = useMemo(() => buildRepPeriodStatement(allDays, {}, keepCurrency), [allDays]);
  const since = useMemo(() => last24h(), [allDays]); // eslint-disable-line react-hooks/exhaustive-deps
  const [rowSheet, setRowSheet] = useState<RepTableLine | null>(null);
  // 1️⃣ the card's one number: the same two balances as on his page
  const headline = useMemo(() => repHeadline(nowNative.debt.closing, nowStatement.profit.closing), [nowNative, nowStatement]);
  // «آخر العمليات» of his page: both accounts, whatever was recorded last on top
  const lastLines = useMemo(() => {
    if (tab !== "account") return [];
    const all = (["debt", "profit"] as const).flatMap((account) => repStatementTable(nowStatement, nowNative, account, fx.convert, "0").slice(0, 6).map((line) => ({ account, line })));
    return all.sort((a, b) => b.line.row.createdAt.localeCompare(a.line.row.createdAt)).slice(0, 6);
  }, [tab, nowStatement, nowNative, fx]);
  // 🧾 email under the device · 📸 the payment's photo (his Nov 8 2026 ask; lib/repRowExtras.ts)
  const [opLog, setOpLog] = useState<OpLogStore>({});
  const [keptProofs, setKeptProofs] = useState<Set<string>>(new Set());
  useEffect(() => {
    setOpLog(loadOpLog());
    void listProofIds().then((ids) => setKeptProofs(new Set(ids)));
  }, [rowSheet]);
  const deviceNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const dupByDevice = useMemo(() => duplicatesByDevice(findDuplicates(accounts)), [accounts]);
  // 🔁 the same operation twice on his account (his Nov 29 2026): marked on its rows, listed under «🔁 عمليات مكررة»
  const opGroups = useMemo(() => findDuplicateOps(wholeDays.flatMap((day) => day.rows)), [wholeDays]);
  const opMarks = useMemo(() => opDuplicateMarks(opGroups), [opGroups]);
  const rowExtras: RowExtras = {
    email: (row) => rowDeviceEmail(row, accounts),
    hasPhoto: (row) => rowHasPhoto(row, opLog, rep.id, keptProofs),
    dup: (row) => [opMarks.get(row.id), duplicateMark(rowDeviceId(row), dupByDevice, (id) => deviceNames.get(id) ?? "")].filter(Boolean).join(" · ") || null,
  };
  // 💱 «⚠️ عملة مختلفة» on a line whose operation is in another currency than his.
  const wrongRow = (row: RepStatementRow) =>
    row.type === "customer" ? wrongCurrency.has(row.op.entryId) : row.type === "device" ? wrongCurrency.has(row.row.entry.id) : false;
  // 💱 The same period in each record's own currency - «ما عليه» shows every currency on its own line (his Oct 22 2026 choice).
  const nativeStatement = useMemo(() => buildRepPeriodStatement(allDays, period, keepCurrency), [allDays, period.from, period.to]); // eslint-disable-line react-hooks/exhaustive-deps
  // 📈 The period's shipments, one line each: confirmed and expected (D) apart.
  const profits = useMemo(
    () => repProfitBreakdown(statement.days.flatMap((day) => day.rows.flatMap((row) => (row.type === "device" ? [row.row] : []))), fx.convert),
    [statement, fx],
  );
  const [sendState, setSendState] = useState<{ busy: boolean; message?: string; ok?: boolean }>({ busy: false });
  // His whole current account (since the reset), in the display currency: profit, his share, and
  // the running balance - every له/عليه entry and payout counted against his share.
  const account = useMemo(
    () => {
      const days = buildRepDailyStatement(rep.id, deviceRows, active.invoices, active.settlements);
      return buildRepPeriodStatement(readOnly ? days : deviceDays(days), {}, fx.convert);
    },
    [rep.id, deviceRows, active, readOnly, fx],
  );
  const netBalance = account.closing;
  // ⚖️ One figure: what he owes us for his customers minus what we owe him (his share).
  const net = useMemo(() => repNetPosition(owedToUsForClients, netBalance, fx.convert), [owedToUsForClients, netBalance, fx]);
  const netSign = Object.values(net).find((v) => Math.abs(v) > EPSILON) ?? 0;
  const balanceSign = Object.values(netBalance).find((v) => Math.abs(v) > EPSILON) ?? 0;
  // 🔍 «فحص» counted for «مراجعة (N)» - his page only
  const auditCount = useMemo(
    () =>
      tab === "account" && !readOnly
        ? auditRep({ repId: rep.id, repName: rep.name, settlements, ledger: ledgerStore, accounts, ledgerBook: loadRepLedgerBook(), requests: loadRepRequests(), cash: loadCashEntries() }).length
        : 0,
    [tab, readOnly, rep.id, rep.name, settlements, ledgerStore, accounts],
  );
  const reviewCount = doubleShares.length + opGroups.length + auditCount;
  const canWhatsApp = buildWhatsAppLink(rep.phone) !== null;
  const deletion = useMemo(
    () => (sheet?.kind === "delete" ? planRepDeletion(rep.id, { settlements, ledgerStore, invoices, accounts }) : null),
    [sheet, rep.id, settlements, ledgerStore, invoices, accounts],
  );

  function openWhatsApp(message?: string) {
    const link = buildWhatsAppLink(rep.phone, message);
    if (link) window.open(link, "_blank", "noopener,noreferrer");
    setSheet(null);
  }

  function accountName(accountId: string): string {
    return accounts.find((a) => a.id === accountId)?.name ?? "جهاز محذوف";
  }

  // 📂 «حساباته»: his current account (after his reset), the same rows as the statement.
  const walletDays = useMemo(
    () => {
      if (!accountsOpen) return [];
      const days = buildRepDailyStatement(rep.id, active.deviceRows, active.invoices, active.settlements, operations);
      return readOnly ? days : deviceDays(days);
    },
    [accountsOpen, rep.id, active, operations, readOnly],
  );

  function describeRow(row: RepStatementRow): string {
    const text = repRowText(row, accountName);
    return row.type === "device" && secondShares.has(row.row.entry.id) ? `${text} · ⚠️ حصة ثانية لهذا الجهاز في نفس الشهر` : text;
  }

  function clientNameFor(accountId: string): string | undefined {
    // 🔒 «زبائنه عنده فقط»: his customers' names stay out of his statement.
    if (customersHidden) return undefined;
    return getClient(clientStore, accounts.find((a) => a.id === accountId)?.clientId)?.name;
  }

  // 📥 The line buttons of «قارن بكشف المندوب»: a customer's operation is a ledger entry (edit / delete through the
  // ordinary editors - deletions go to «🗑️ المحذوفات»), his payment is a settlement; nothing runs without his tap.
  const compareEntry = (row: RepStatementRow) => (row.type === "customer" ? ledgerStore[row.op.accountId]?.find((e) => e.id === row.op.entryId) : undefined);
  const compareActions: CompareActions = {
    onAdd: (draft) => setCompareAdd({ date: draft.date, amount: draft.amount, currency: draft.currency as LedgerCurrency, email: draft.email }),
    canDelete: (row) => Boolean(compareEntry(row)) || row.type === "settlement",
    onDelete: (row) => {
      if (row.type === "customer") {
        const entry = compareEntry(row);
        if (!entry) return;
        const result = confirmAndDeleteLedgerEntry(ledgerStore, row.op.accountId, entry, accountName(row.op.accountId));
        if (result) onLedgerChange(result.ledgerStore);
      } else if (row.type === "settlement") {
        if (!window.confirm("حذف هذه العملية؟ تنتقل إلى «🗑️ المحذوفات» وتستطيع استرجاعها.")) return;
        onDeleteSettlement(row.settlement.id);
      }
    },
    canEditAmount: (row, amount) => {
      const entry = compareEntry(row);
      return Boolean(entry && entry.kind === "debit" && row.type === "customer" && entry.currency === row.op.currency && Math.abs(entry.amount - Math.abs(row.op.amount)) < 0.01 && Math.abs(entry.amount - amount) >= 0.005);
    },
    onEditAmount: (row, amount) => {
      const entry = compareEntry(row);
      if (entry && row.type === "customer") setEditingShipment({ accountId: row.op.accountId, entry, startAmount: amount });
    },
  };
  const compareDevices = useMemo(
    () => [...new Set(allDays.flatMap((d) => d.rows.flatMap((r) => (r.type === "customer" ? [r.op.accountId] : []))))].map((id) => ({ id, name: accountName(id) })),
    [allDays], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const docPeriod = () => periodLabel + (showArchive ? ` (نسخة ${versionLabel(version)})` : "");

  // 📄 what is sent to him has no goods lines: they say what the goods cost (lib/repGoods.ts)
  function statementDoc() {
    const days = withoutGoods(wholeDays);
    return buildRepStatementPdf(rep, buildRepPeriodStatement(days, period, fx.convert), docPeriod(), accountName, clientNameFor, storeItems, fx, buildRepPeriodStatement(days, period, keepCurrency));
  }

  function profitDoc() {
    return buildRepProfitPdf(rep, statement, docPeriod(), accountName, clientNameFor, storeItems, fx, profits);
  }

  async function sendStatementToRep(which: "debt" | "profit" = "debt") {
    setSendState({ busy: true });
    const result =
      which === "debt"
        ? await sendRepPdf(rep.id, statementDoc(), `📄 كشف حسابك (ما عليك) - ${periodLabel}`)
        : await sendRepPdf(rep.id, profitDoc(), `📈 كشف أرباحك - ${periodLabel}`);
    const what = which === "debt" ? "الكشف" : "كشف الأرباح";
    if (result.ok && which === "debt") recordStatementSent(rep.id); // 📤 «آخر كشف أرسلته له» (قارن بكشف المندوب)
    setSendState(result.ok ? { busy: false, ok: true, message: `✓ أُرسل ${what} إلى ${rep.name} في تيليغرام` } : { busy: false, ok: false, message: result.message });
  }

  function openRow(row: RepStatementRow) {
    if (row.type === "device") setSheet({ kind: "shipment", row: row.row });
    else if (row.type === "settlement") setSheet({ kind: "settlement", settlement: row.settlement });
    else if (row.type === "customer") setSheet({ kind: "customerOp", op: row.op });
  }

  const periodLabel =
    periodKind === "all"
      ? "كل العمليات"
      : periodKind === "day" || periodKind === "yesterday"
        ? `يوم ${ltrText(period.from ?? "")}`
        : periodKind === "month"
          ? `شهر ${monthLabel(periodMonth)}`
          : `من ${period.from ? ltrText(period.from) : "البداية"} إلى ${period.to ? ltrText(period.to) : "اليوم"}`;

  // 📂 what opens from «⋯» on his card, and from «المزيد» on his page
  const openOptions = (
    <>
      {!tab && <Option icon="📡" title={`أجهزته (${devices.length})`} onClick={() => { setSheet(null); onOpen("devices"); }} />}
      {!tab && !customersHidden && <Option icon="👥" title={`زبائنه (${repClients.filter((r) => r.current).length})`} onClick={() => { setSheet(null); onOpen("clients"); }} />}
      <Option icon="📂" title="حساباته" hint="كل حساب له وحده، وتسجيل عملية عليه" onClick={() => { setSheet(null); setAccountsOpen(true); }} />
      {/* 📜 every operation the money bot sent him, numbered, with its source and photos (his Nov 5 2026 ask) */}
      <Option icon="📜" title="السجل" hint="ما أرسله له بوت المال، بالرقم والصورة" tour="op-log-button" onClick={() => { setSheet(null); setOpLogOpen(true); }} />
      {canWhatsApp && !readOnly && <Option icon="💬" title="واتساب" hint={rep.phone} onClick={() => setSheet({ kind: "whatsapp" })} />}
      {!readOnly && <Option icon="🔄" title="مزامنة هاتفه" hint="هل عنده نفس الأجهزة، وربط هاتفه" onClick={() => { setSheet(null); openRepSync(rep.id); }} />}
      {!tab && !readOnly && <Option icon="⚙️" title="إدارة" hint="بياناته وسعره وصلاحياته وتصفير حسابه" onClick={() => { setSheet(null); onOpen("more"); }} />}
    </>
  );
  const manageOptions = !readOnly && (
    <>
            <button type="button" className="party-sheet-option" onClick={() => { setSheet(null); onEdit(); }}>
              <span aria-hidden="true">✎</span>
              <span>
                <strong>تعديل البيانات</strong>
                <small>الاسم والهاتف والنسبة وتحمّل الخسارة</small>
              </span>
            </button>
            <button type="button" className="party-sheet-option" onClick={() => setSheet({ kind: "appCode" })}>
              <span aria-hidden="true">📱</span>
              <span>
                <strong>تطبيق المندوب</strong>
                <small>ربط هاتفه برسالة واحدة، وصلاحيات تطبيقه</small>
              </span>
            </button>
            {onSetCustomersStay && (
              <button
                type="button"
                className="party-sheet-option"
                onClick={() => {
                  const next = !rep.customersStay;
                  const question = next
                    ? `👥 زبائن أجهزة ${rep.name} يبقون عندك؟\n\n• زبون جهاز تعطيه له يبقى في زبائنك ولا ينتقل إليه.\n• التجديد على أجهزته دين على الزبون، ونسبته من الربح تبقى كما هي.\n• زبائنه الذين صاروا له من قبل: تُسأل بعدها هل يرجعون إليك، وعلى من ما عليهم.${rep.customersHidden ? "\n• «زبائنه عنده فقط» يُطفأ: زبائنك ظاهرون." : ""}`
                    : `زبائن أجهزة ${rep.name} الجديدة يصيرون له من جديد (الدين عليه)؟`;
                  if (!window.confirm(question)) return;
                  onSetCustomersStay(next);
                  setSheet(null);
                }}
              >
                <span aria-hidden="true">👥</span>
                <span>
                  <strong>{rep.customersStay ? "زبائنه يصيرون له (الدين عليه)" : "زبائنه يبقون عندي"}</strong>
                  <small>{rep.customersStay ? "الآن: زبائن أجهزته عندك والدين على الزبون" : "الآن: زبون جهازه يصير له والدين على المندوب"}</small>
                </span>
              </button>
            )}
            {onSetAutoStatement && (
              <button
                type="button"
                className="party-sheet-option"
                onClick={() => {
                  const next = !rep.autoStatement;
                  if (next && !isRepLinkedToBot(rep.id)) {
                    window.alert(`${rep.name} غير مربوط ببوت المندوبين - اربطه أولًا من الإعدادات ← بوت المندوبين.`);
                    return;
                  }
                  const question = next
                    ? `📄 كشف بعد كل عملية لـ${rep.name}؟\n\nكل عملية جديدة عليه (تجديد، دفعة، تسليم…) يصله بعدها كشف حسابه PDF في بوت المندوبين: «المبلغ المتبقي عليه» وآخر 10 عمليات. يعمل والتطبيق مفتوح. العمليات القديمة لا تُرسل.`
                    : `إيقاف «كشف بعد كل عملية» لـ${rep.name}؟`;
                  if (!window.confirm(question)) return;
                  onSetAutoStatement(next);
                  setSheet(null);
                }}
              >
                <span aria-hidden="true">📄</span>
                <span>
                  <strong>{rep.autoStatement ? "إيقاف الكشف بعد كل عملية" : "كشف بعد كل عملية"}</strong>
                  <small>{rep.autoStatement ? "الآن: يصله كشف (آخر 10 عمليات) بعد كل عملية" : "يصله كشف حسابه PDF بآخر 10 عمليات بعد كل عملية"}</small>
                </span>
              </button>
            )}
            {onAskReturnClients && ownClientIds.length > 0 && (
              <button
                type="button"
                className="party-sheet-option"
                onClick={() => {
                  setSheet(null);
                  onAskReturnClients(ownClientIds);
                }}
              >
                <span aria-hidden="true">↩️</span>
                <span>
                  <strong>رجّع زبائنه الحاليين إليّ ({ownClientIds.length})</strong>
                  <small>صاروا له قبل «زبائنه يبقون عندي» - تختار على من ما عليهم</small>
                </span>
              </button>
            )}
            {onSetCustomersHidden && !rep.customersStay && (
              <button
                type="button"
                className="party-sheet-option"
                onClick={() => {
                  const next = !customersHidden;
                  const question = next
                    ? `🔒 زبائن ${rep.name} عنده فقط؟\n\n• يختفي زبائنه من صفحة الزبائن ومن بطاقات أجهزته (يظهر اسمه بدلهم).\n• رسائل واتساب والتذكيرات لأجهزته تذهب له هو.\n• أجهزته وتجديدها وما يدين لك به يبقى كما هو.\n• لا يُحذف شيء، وتعيده بنفس الزر.`
                    : `إظهار زبائن ${rep.name} من جديد في التطبيق؟`;
                  if (!window.confirm(question)) return;
                  onSetCustomersHidden(next);
                  setSheet(null);
                }}
              >
                <span aria-hidden="true">🔒</span>
                <span>
                  <strong>{customersHidden ? "إظهار زبائنه من جديد" : "زبائنه عنده فقط"}</strong>
                  <small>{customersHidden ? "زبائنه مخفيون الآن - تسجّل عليه هو فقط" : "تخفي زبائنه عنك وتسجّل عليه هو فقط - لا يُحذف شيء"}</small>
                </span>
              </button>
            )}
            {onSetRates && (
              <button type="button" className="party-sheet-option" onClick={() => setSheet({ kind: "rates" })}>
                <span aria-hidden="true">💱</span>
                <span>
                  <strong>سعر المندوب</strong>
                  <small>{rep.usdRates ? repRatesSummary(rep.usdRates) : "سعر دولار خاص له يُحسب به ربحه ونصيبه"}</small>
                </span>
              </button>
            )}
            <button type="button" className="party-sheet-option" onClick={() => setSheet({ kind: "reset" })}>
              <span aria-hidden="true">🔄</span>
              <span>
                <strong>{rep.resetFrom ? "التصفير وإلغاؤه" : "تصفير الحساب"}</strong>
                <small>بداية جديدة من تاريخ - العمليات القديمة تبقى في الأرشيف</small>
              </span>
            </button>
            <button type="button" className="party-sheet-option party-sheet-option-danger" onClick={() => setSheet({ kind: "delete" })}>
              <span aria-hidden="true">🗑</span>
              <span>
                <strong>حذف المندوب</strong>
                <small>يحذف عملياته، وتبقى أجهزته بدون مندوب</small>
              </span>
            </button>
    </>
  );
  return (
    <li className={tab ? "rep-page" : "party-card rep-card rep-card-slim"} style={{ "--party-hue": partyHue(rep.id) } as CSSProperties}>
      {tab ? (
        <>
          <div className="session-header rep-page-head">
            <button type="button" className="btn-link" onClick={onClose} aria-label="رجوع إلى المندوبين">
              ← المندوبون
            </button>
            <h1 className="section-title">{rep.name}</h1>
            <span className="rep-percent" title={rep.sharesLosses ? "يتحمّل نسبته من الخسارة" : undefined}>
              {rep.commissionPercent}%{rep.sharesLosses ? " ⚖️" : ""}
            </span>
          </div>
          <nav className="rep-tabs" role="tablist" aria-label={`صفحة ${rep.name}`} data-tour="rep-tabs">
            {REP_TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`rep-tab${tab === t.id ? " is-active" : ""}`} onClick={() => onOpen(t.id)}>
                {t.label}
                {t.id === "devices" && <small>{devices.length}</small>}
                {t.id === "clients" && !customersHidden && <small>{repClients.filter((r) => r.current).length}</small>}
              </button>
            ))}
          </nav>
          <div className="party-chips rep-page-chips">
            {!readOnly && <RepSyncChip repId={rep.id} repName={rep.name} here={devices.map((d) => d.id)} />}
            {customersHidden && <span className="party-chip rep-chip-hidden">🔒 زبائنه عنده فقط</span>}
            {rep.autoStatement && <AutoStatementChip repId={rep.id} />}
          </div>
      {gaps && (
            <button type="button" className="rep-copy-stale" data-tour="rep-copy-stale" onClick={() => setSheet({ kind: "appCode" })}>
              {copyGapsText(gaps)}
            </button>
          )}
        </>
      ) : (
        <>
          <button type="button" className="rep-slim-head" onClick={() => onOpen("account")}>
            <span className="party-avatar" aria-hidden="true">{partyInitials(rep.name)}</span>
            <strong>{rep.name}</strong>
            <span className="rep-slim-devices" title={retiredCount ? `${retiredCount} في الأرشيف أو المحذوفات` : undefined}>
              📡 {devices.length > 0 ? devicesWord(devices.length) : "لا أجهزة"}
            </span>
          </button>
          <button type="button" className={`rep-slim-number rep-slim-${headline.tone}`} onClick={() => onOpen("account")} data-tour="rep-one-number">
            <span>{headline.label}</span>
            <span className="rep-slim-values">
              {headline.tone === "even" ? <strong>متوازن ✓</strong> : <StatValues values={headline.values} />}
              {headline.other && <small>وله عندك {bookText(headline.other)}</small>}
              {!headline.fromProfit && nonZero(nowStatement.profit.closing).length > 0 && <small>📈 ربحه: {balanceText(nowStatement.profit.closing)}</small>}
            </span>
          </button>
          {hasStore && (
            <button type="button" className="rep-store-line" data-tour="rep-store-line" onClick={() => setStoreOpen(true)}>
              <span>🏬 المتجر</span>
              <StoreBalance values={store.balance} />
            </button>
          )}
          {!readOnly && <RepSyncChip repId={rep.id} repName={rep.name} here={devices.map((d) => d.id)} />}
          <div className="rep-slim-actions">
            <button type="button" className="dialog-primary" onClick={() => onOpen("account")}>
              📄 الكشف
            </button>
            {!readOnly && (
              <button type="button" className="dialog-secondary" onClick={() => setSheet({ kind: "settle" })}>
                💵 تسوية
              </button>
            )}
            <button type="button" className="dialog-secondary rep-slim-more" aria-label={`المزيد - ${rep.name}`} onClick={() => setSheet({ kind: "menu" })}>
              ⋯
            </button>
          </div>
        </>
      )}

      {opLogOpen && <RepOpLogSheet repId={rep.id} repName={rep.name} onClose={() => setOpLogOpen(false)} />}
      {auditOpen && (
        <RepAuditSheet repId={rep.id} repName={rep.name} settlements={settlements} ledgerStore={ledgerStore} accounts={accounts} onClose={() => setAuditOpen(false)} />
      )}

      {storeOpen && <RepStoreSheet rep={rep} account={store} items={storeItems} onChanged={onReload} onClose={() => setStoreOpen(false)} />}

      {sheet?.kind === "menu" && (
        <PartySheet title={rep.name} onClose={() => setSheet(null)}>
          <div className="party-sheet-options">{openOptions}</div>
        </PartySheet>
      )}

      {sheet?.kind === "send" && (
        <PartySheet title={`📤 أرسل الكشف - ${rep.name}`} onClose={() => setSheet(null)}>
          {hasStore && (
            <p className="settings-hint">
              🏬 ثمن بضاعة مخزنه لا يُكتب في الكشف المرسل له، لأنه يُظهر سعر الشراء.
              {store.lines.some((l) => l.row.type === "invoice" || l.row.type === "settlement") && " أما ما قبضه من مبيعات المتجر وما سلّمه فيبقى في كشفه كما كان، فقد يختلف رقمه عن «ما عليه» هنا."}
            </p>
          )}
          <div className="rep-send-options">
            <PdfButton className="dialog-secondary" label="🖨️ تصدير الكشف PDF" build={statementDoc} />
            <PdfButton className="dialog-secondary" label="📈 كشف الأرباح PDF" build={profitDoc} />
            {!readOnly && (
              <button
                type="button"
                className="dialog-secondary"
                disabled={sendState.busy}
                onClick={() => {
                  if (!isRepLinkedToBot(rep.id)) {
                    setSendState({ busy: false, ok: false, message: "المندوب غير مربوط ببوت المندوبين بعد - صدّر الملف بـ«🖨️ تصدير الكشف PDF» وأرسله له واتساب." });
                    return;
                  }
                  void sendStatementToRep();
                }}
              >
                {sendState.busy ? "⏳ جارِ الإرسال…" : "📤 أرسل له الكشف"}
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                className="dialog-secondary"
                disabled={sendState.busy}
                onClick={() => {
                  if (!isRepLinkedToBot(rep.id)) {
                    setSendState({ busy: false, ok: false, message: "المندوب غير مربوط ببوت المندوبين بعد - صدّر الملف بـ«📈 كشف الأرباح PDF» وأرسله له واتساب." });
                    return;
                  }
                  void sendStatementToRep("profit");
                }}
              >
                📤 أرسل له كشف الأرباح
              </button>
            )}
          </div>
          {sendState.message && <p className={sendState.ok ? "pdf-sent-note" : "account-card-alert ledger-form-error"}>{sendState.message}</p>}
        </PartySheet>
      )}

      {sheet?.kind === "review" && (
        <PartySheet title={`🔍 مراجعة - ${rep.name}`} onClose={() => setSheet(null)}>
          <p className="settings-hint">كل ما يفحص حسابه في مكان واحد. لا يتغير شيء وحده: ترى، ثم تقرر أنت.</p>
          <RepDuplicateOpsButton groups={opGroups} />
          <div className="party-sheet-options">
            {doubleShares.length > 0 && (
              <button type="button" className="rep-double-banner" data-tour="rep-double-shares" onClick={() => setSheet({ kind: "doubles" })}>
                ⚠️ {doubleShares.length === 1 ? "جهاز له" : `${doubleShares.length} أجهزة لها`} حصتان في نفس الشهر - راجعها
              </button>
            )}
            <Option icon="🩺" title={`فحص حسابه${auditCount > 0 ? ` (${auditCount})` : " ✓"}`} hint="دفعة ناقصة، قيد كاش يتيم، جهاز خرج وعليه دين…" tour="rep-audit" onClick={() => { setSheet(null); setAuditOpen(true); }} />
            <Option icon="📈" title="فحص حساب الربح" hint="كيف حُسبت حصته في كل شحنة" tour="rep-profit-audit" onClick={() => setSheet({ kind: "audit" })} />
            <Option icon="🔎" title="فحص أرباح المندوبين" hint="كل المندوبين: ما نقص أو زاد في أرباحهم" tour="rep-earnings-audit" onClick={() => setSheet({ kind: "earnings" })} />
            <Option icon="📥" title="قارن بكشف المندوب (PDF)" hint="كشفه أمام كشفك، والفروق سطرًا سطرًا" tour="rep-statement-compare" onClick={() => setSheet({ kind: "compare" })} />
          </div>
        </PartySheet>
      )}

      {tab === "more" && (
        <div className="party-sheet-options rep-page-more">
          {openOptions}
          {!readOnly && <h2 className="report-section-title">⚙️ إدارة</h2>}
          {manageOptions}
        </div>
      )}
      {tab === "clients" && customersHidden && <p className="party-empty">🔒 زبائنه عنده فقط - لا تظهر أسماؤهم هنا. تعيدهم من «المزيد» ← «إظهار زبائنه من جديد».</p>}

      {tab === "account" && (
        <div className="party-panel rep-statement">
          {!readOnly && <RepDRemovalsCard repId={rep.id} deviceName={(id) => accounts.find((a) => a.id === id)?.name || "جهاز"} />}
          {/* 🧾 His Oct 29 2026 design: only what's on him / his profit now, each with the last 24 hours as a
              small statement (before · movement · after); older periods folded below. */}
          {/* 💱 one block per currency (his Nov 2 2026 ask: a أوقية loan sat among his سيفا renewals) */}
          {(() => {
            const blocks = splitTableByCurrency(repStatementTable(nowStatement, nowNative, "debt", fx.convert, since), nowNative.debt.closing);
            if (!blocks.length) return <RepNowBlock title="📡 ما عليه الآن" values={{}} lines={[]} describe={describeRow} wrong={wrongRow} empty="لا عمليات على حسابه في آخر 24 ساعة." />;
            return blocks.map((b) => (
              <RepNowBlock
                key={b.code}
                title="📡 ما عليه الآن"
                currencyLabel={blocks.length > 1 ? (LEDGER_CURRENCY_LABELS[b.code as LedgerCurrency] ?? b.code) : undefined}
                values={b.values}
                lines={b.lines}
                describe={describeRow} wrong={wrongRow} extras={rowExtras}
                onOpen={(line) => setRowSheet(line)} onlyMerged={readOnly}
                empty="لا عمليات بهذه العملة في آخر 24 ساعة."
              />
            ));
          })()}
          <RepNowBlock
            title="📈 ربحه الآن"
            values={nowStatement.profit.closing}
            lines={repStatementTable(nowStatement, nowNative, "profit", fx.convert, since)}
            describe={describeRow} wrong={wrongRow} extras={rowExtras}
            onOpen={(line) => setRowSheet(line)} onlyMerged={readOnly}
            empty="لا عمليات على ربحه في آخر 24 ساعة."
            tone="profit"
          />
          {hasStore && (
            <button type="button" className="rep-now rep-store-card" data-tour="rep-store" onClick={() => setStoreOpen(true)}>
              <span className="rep-now-head">
                <strong>🏬 حسابه في المتجر</strong>
                <span className="rep-now-value"><StoreBalance values={store.balance} /></span>
              </span>
              <small>
                {[
                  store.goods.pieces > 0 && `بضاعة عنده ${formatAmount(store.goods.pieces)} قطعة: ${worthText(store.goods.value)}`,
                  nonZero(store.toHand).length > 0 && `نقود عنده: ${worthText(store.toHand)}`,
                  "افتح للتفاصيل والتسليم ←",
                ].filter(Boolean).join(" · ")}
              </small>
            </button>
          )}
          {!readOnly && (
            <div className="rep-page-actions">
              <button type="button" className="dialog-primary" onClick={() => setSheet({ kind: "settle" })}>
                💵 تسوية
              </button>
              <button type="button" className="dialog-secondary" data-tour="rep-send-statement" onClick={() => { setSendState({ busy: false }); setSheet({ kind: "send" }); }}>
                📤 أرسل الكشف
              </button>
            </div>
          )}

          <h2 className="report-section-title">آخر العمليات</h2>
          {lastLines.length === 0 ? (
            <p className="party-empty">لا عمليات بعد.</p>
          ) : (
            <ul className="rep-last" data-tour="rep-last">
              {lastLines.map(({ account: side, line }) => (
                <li key={`${side}-${line.key}`}>
                  <button type="button" onClick={() => setRowSheet(line)}>
                    <span className="rep-last-what">
                      <strong>{line.merged ? "🤲 سلّمها المندوب" : describeRow(line.row)}</strong>
                      <small>
                        <bdi dir="ltr">{line.row.date}</bdi>
                        {side === "profit" ? " · 📈 ربحه" : ""}
                        {!line.merged && wrongRow(line.row) ? " · ⚠️ عملة مختلفة" : ""}
                      </small>
                    </span>
                    <span className="rep-last-move">
                      {line.row.type === "deleted" ? (
                        <s><bdi dir="ltr">{formatAmount(line.row.amount)}</bdi> {currencyLabel(line.row.currency)}</s>
                      ) : (
                        nonZero(line.delta).map(([code, v]) => (
                          <span key={code} className={v > 0 ? "rep-now-for" : "rep-now-on"}>
                            <bdi dir="ltr">{`${v > 0 ? "+" : "-"}${formatAmount(Math.abs(v))}`}</bdi> <small>{currencyLabel(code)}</small>
                          </span>
                        ))
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!readOnly && (
            <button type="button" className={`rep-review${reviewCount > 0 ? " has-some" : ""}`} data-tour="rep-review" onClick={() => setSheet({ kind: "review" })}>
              <strong>🔍 مراجعة{reviewCount > 0 ? ` (${reviewCount})` : " ✓"}</strong>
              <small>
                {reviewCount > 0
                  ? [doubleShares.length > 0 && `حصص مكررة ${doubleShares.length}`, opGroups.length > 0 && `عمليات مكررة ${opGroups.length}`, auditCount > 0 && `فحص حسابه ${auditCount}`].filter(Boolean).join(" · ")
                  : "لا شيء يحتاج مراجعة. هنا أيضًا المقارنة بكشفه وفحص الأرباح."}
              </small>
            </button>
          )}

          <details className="rep-older" open={olderOpen} onToggle={(e) => setOlderOpen(e.currentTarget.open)}>
            <summary>📜 كل العمليات حسب الفترة</summary>
            <div className="rep-period-chips" role="tablist" aria-label="فترة الكشف">
              {(["day", "yesterday", "month", "custom", "all"] as RepPeriodKind[]).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  role="tab"
                  aria-selected={periodKind === kind}
                  className={`rep-period-chip${periodKind === kind ? " rep-period-chip-active" : ""}`}
                  onClick={() => setPeriodKind(kind)}
                >
                  {PERIOD_LABELS[kind]}
                </button>
              ))}
            </div>
            {periodKind === "month" && (
              <select className="month-closing-select rep-period-month" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} aria-label="الشهر">
                {monthChoices.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
            )}
            {periodKind === "custom" && (
              <div className="rep-period-range">
                <label>
                  <span>من</span>
                  <DateInput  value={customPeriod.from ?? ""} onChange={(e) => setCustomPeriod((p) => ({ ...p, from: e.target.value }))} />
                </label>
                <label>
                  <span>إلى</span>
                  <DateInput  value={customPeriod.to ?? ""} onChange={(e) => setCustomPeriod((p) => ({ ...p, to: e.target.value }))} />
                </label>
              </div>
            )}
            {versions.length > 1 && (
              <label className="rep-form-field rep-version-pick">
                <span>🗄 نسخة الحساب</span>
                <select className="search-input" value={versionIndex} onChange={(e) => setVersionIndex(Number(e.target.value))}>
                  {versions.map((v, i) => (
                    <option key={i} value={i}>
                      {i === 0 ? `الحالية${v.from ? ` (منذ ${v.from.date})` : ""}` : `🗄 ${versionLabel(v)}`}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* (years of rows: built only when they are looked at) */}
            {!olderOpen ? null : statement.days.length === 0 ? (
              <p className="party-empty">{allDays.length === 0 ? "لا توجد عمليات بعد." : "لا توجد عمليات في هذه الفترة."}</p>
            ) : (
              <>
                <h4 className="rep-older-title">📡 ما عليه</h4>
                <RepStatementTable lines={repStatementTable(statement, nativeStatement, "debt", fx.convert)} describe={describeRow} wrong={wrongRow} extras={rowExtras} onOpen={(line) => setRowSheet(line)} onlyMerged={readOnly} />
                <h4 className="rep-older-title">📈 ربحه</h4>
                <RepStatementTable lines={repStatementTable(statement, nativeStatement, "profit", fx.convert)} describe={describeRow} wrong={wrongRow} extras={rowExtras} onOpen={(line) => setRowSheet(line)} onlyMerged={readOnly} />
              </>
            )}
            {olderOpen && hasStore && (
              <>
                <h4 className="rep-older-title">🏬 حساب المتجر</h4>
                <RepStatementTable lines={storeLines(wholeDays, period)} describe={(row) => storeRowText(row, (invoice) => invoice.lines.map((l) => storeItems[l.itemId]?.name).filter(Boolean).join("، "))} />
              </>
            )}
            <RepProfitList breakdown={profits} accountName={accountName} />
          </details>
          <details className="rep-older rep-figures">
            <summary>🧮 الربح والحصة والصافي</summary>
      <div className="party-stats rep-stats">
              <div className="party-stat">
                <span>الربح</span>
                <StatValues values={account.totals.deviceProfit} />
              </div>
              <div className="party-stat party-stat-adjusted">
                <span>حصته</span>
                <StatValues values={account.totals.repShare} />
              </div>
              <div className={`party-stat ${balanceSign > EPSILON ? "party-stat-due" : balanceSign < -EPSILON ? "party-stat-clear" : ""}`}>
                <span>{balanceSign < -EPSILON ? "عليه" : "مستحق له"}</span>
                <StatValues values={netBalance} absolute />
              </div>
            </div>
      
            {(repClients.length > 0 || customersHidden) && (
              <div className={`rep-devices-debt${Object.values(owedToUsForClients).some((v) => v > EPSILON) ? " rep-devices-debt-due" : ""}`}>
                <span>{customersHidden ? "🧾 عليه لك عن أجهزته" : `🧾 عليه لك عن زبائنه (${repClients.filter((r) => r.current).length})`}</span>
                {Object.keys(owedToUsForClients).length === 0 ? <strong>لا شيء ✓</strong> : <StatValues values={owedToUsForClients} />}
              </div>
            )}
            {(repClients.length > 0 || customersHidden) && (
              <div className={`rep-devices-debt rep-net${netSign > EPSILON ? " rep-devices-debt-due" : ""}`}>
                <span>
                  ⚖️ الصافي {netSign > EPSILON ? "عليه لك" : netSign < -EPSILON ? "له عندك" : ""}
                  <small>{customersHidden ? " (عليه عن أجهزته − حصته، بسعر اليوم)" : " (عليه عن زبائنه − حصته، بسعر اليوم)"}</small>
                </span>
                {Object.keys(net).length === 0 ? <strong>متوازن ✓</strong> : <StatValues values={net} absolute />}
              </div>
            )}
            {!customersHidden && (repClients.length === 0 || devicesDebt.rows.length > 0) && (
              <div className={`rep-devices-debt${devicesDebt.rows.length > 0 ? " rep-devices-debt-due" : ""}`}>
                <span>💳 ديون أجهزته على الزبائن{devicesDebt.rows.length > 0 ? ` (${devicesDebt.rows.length} جهاز)` : ""}</span>
                {devicesDebt.rows.length === 0 ? <strong>لا ديون ✓</strong> : <StatValues values={devicesDebt.totalByCurrency} />}
              </div>
            )}
      {(rep.resetFrom || deviceTotals.pendingCount > 0) && (
              <div className="party-chips">
                {rep.resetFrom && (
                  <span className="party-chip rep-chip-reset">
                    🔄 حساب جديد منذ <bdi dir="ltr">{rep.resetFrom.date}</bdi>
                  </span>
                )}
                {deviceTotals.pendingCount > 0 && (
                  <span className="party-chip">
                    ⏳ {deviceTotals.pendingCount} بانتظار D
                    {deviceTotals.expectedRepShareUsd > 0.0001 && <> · حصته المتوقعة {fx.usd(deviceTotals.expectedRepShareUsd)}</>}
                  </span>
                )}
              </div>
            )}
          </details>
        </div>
      )}

      {rowSheet && (
        <PartySheet title="العملية" onClose={() => setRowSheet(null)}>
          <div className="rep-row-info">
            <div><span>التاريخ</span><strong dir="ltr">{rowSheet.row.date}</strong></div>
            <div><span>العملية</span><strong>{rowSheet.merged ? "🤲 سلّمها المندوب (مبلغ واحد)" : describeRow(rowSheet.row)}</strong></div>
            {!rowSheet.merged && rowDeviceEmail(rowSheet.row, accounts) && (
              <div><span>الإيميل</span><strong dir="ltr">{rowDeviceEmail(rowSheet.row, accounts)}</strong></div>
            )}
            <div><span>قبل العملية</span><strong>{balanceText(rowSheet.before)}</strong></div>
            <div><span>الحركة</span><strong><bdi dir="ltr">{rowSheet.row.type === "deleted" ? `🗑️ ${formatAmount(rowSheet.row.amount)} ${currencyLabel(rowSheet.row.currency)} - لا تُحسب` : signedList(rowSheet.delta)}</bdi></strong></div>
            <div><span>بعد العملية</span><strong>{balanceText(rowSheet.after)}</strong></div>
            {/* ✍️ who recorded it / changed its money (lib/authorMark.ts) */}
            {!rowSheet.merged && authorLine(rowAuthor(rowSheet.row, ledgerStore)) && (
              <div><span>سجّلها</span><strong><AuthorMark record={rowAuthor(rowSheet.row, ledgerStore)} /></strong></div>
            )}
          </div>
          {rowSheet.merged && (
            <div className="rep-handover-parts" data-testid="handover-parts">
              <p className="settings-hint">
                🤲 سلّم <bdi dir="ltr">{formatAmount(rowSheet.merged.total)}</bdi> {currencyLabel(rowSheet.merged.currency)} مرة واحدة - وهكذا توزّعت:
              </p>
              <ul className="today-lines">
                {rowSheet.merged.parts.map((part) => {
                  const p = handoverPartOf(part.row);
                  if (!p) return null;
                  const label = p.kind === "device" ? `🛰️ على جهاز ${accountName(p.accountId)}` : "💵 بقي نقدًا في حسابه";
                  return (
                    <li key={part.key} className="today-line">
                      {readOnly ? (
                        <span className="today-line-main"><strong>{label}</strong></span>
                      ) : (
                        <button
                          type="button"
                          className="text-action"
                          onClick={() => {
                            const row = part.row;
                            setRowSheet(null);
                            openRow(row);
                          }}
                        >
                          {label} ✎
                        </button>
                      )}
                      <strong className="today-line-amount"><bdi dir="ltr">{formatAmount(p.amount)}</bdi> {currencyLabel(p.currency)}</strong>
                    </li>
                  );
                })}
              </ul>
              {!readOnly && <p className="settings-hint">كل جزء سجلّ مستقل - اضغط جزءًا لتعديله أو حذفه. هذا السطر للعرض فقط ولا يغيّر أي رصيد.</p>}
            </div>
          )}
          {!rowSheet.merged && handoverPartOf(rowSheet.row) && !handoverGroupOf(rowSheet.row) && (
            <p className="settings-hint">🤲 دفعة مستقلة - ليست جزءًا من مبلغ أكبر سلّمه المندوب.</p>
          )}
          {rowSheet.row.type === "device" && !readOnly && (
            <RepRemoveDButton accountId={rowSheet.row.row.accountId} repId={rep.id} entry={rowSheet.row.row.entry} />
          )}
          {!rowSheet.merged && <RowPhoto plan={rowProofPlan(rowSheet.row, opLog, rep.id, keptProofs)} />}
          {rowSheet.merged || readOnly ? null : rowSheet.row.type === "deleted" ? (
            <div className="party-sheet-options">
              <button
                type="button"
                className="party-sheet-option"
                onClick={() => {
                  const row = rowSheet.row;
                  if (row.type !== "deleted" || !window.confirm("استرجاع هذه العملية كما كانت؟")) return;
                  setRowSheet(null);
                  if (restoreDeletedOp(row.id)) requestDataReload();
                }}
              >
                <span aria-hidden="true">↩️</span>
                <span>
                  <strong>استرجاع العملية</strong>
                  <small>ترجع كما كانت، ويعود أثرها على حسابه</small>
                </span>
              </button>
            </div>
          ) : rowSheet.row.type === "invoice" ? (
            <p className="settings-hint">🧾 فاتورة متجر - تُعدّل أو تُحذف من المتجر.</p>
          ) : (
            <div className="party-sheet-options">
              <button
                type="button"
                className="party-sheet-option"
                onClick={() => {
                  const row = rowSheet.row;
                  setRowSheet(null);
                  openRow(row);
                }}
              >
                <span aria-hidden="true">✎</span>
                <span>
                  <strong>تعديل العملية أو حذفها</strong>
                  <small>المبلغ والتاريخ والحصة - والحذف من نفس النافذة</small>
                </span>
              </button>
            </div>
          )}
        </PartySheet>
      )}

      {tab === "clients" && !customersHidden && (
        <div className="party-panel rep-clients">
          {untangleCount > 0 && !readOnly && !rep.customersStay && (
            <button type="button" className="dialog-secondary rep-transfer-btn" onClick={() => setSheet({ kind: "transfer" })}>
              🔁 كل زبائنه عليه ({untangleCount})
            </button>
          )}
          {repClients.length === 0 ? (
            <p className="party-empty">
              لا زبائن له بعد في الدفتر.{transferCandidates.length > 0 ? " «نقل ديون زبائنه عليه» يجعل زبائن أجهزته زبائنه، وديونهم عليه." : ""}
            </p>
          ) : (
            <>
              <div className="rep-clients-total">
                <span>زبائنه عليهم له</span>
                <StatValues values={clientsOweHim} />
              </div>
              <div className="rep-clients-total rep-clients-owes">
                <span>عليه لك عنهم</span>
                <StatValues values={owedToUsForClients} />
              </div>
              <button type="button" className="text-action" onClick={() => setShowOps((v) => !v)}>
                {showOps ? "▲ إخفاء العمليات" : `📒 كل عمليات زبائنه (${operations.length})`}
              </button>
              {showOps && (
                <ul className="today-lines rep-ops">
                  {operations.map((op) => (
                    <li key={op.entryId} className="today-line">
                      <span className="today-line-main">
                        <strong>
                          {op.amount > 0 ? "📦 تجديد" : op.byRep ? "🤲 سلّمك" : "💵 دفع لك الزبون"} · {getClient(clientStore, op.clientId)?.name ?? "زبون"}
                        </strong>
                        <small>
                          {accountName(op.accountId)} · <bdi dir="ltr">{op.date}</bdi>
                          {op.note ? ` · ${op.note}` : ""}
                        </small>
                      </span>
                      <span className="rep-op-side">
                        <strong className={op.amount > 0 ? "report-bad" : "report-good"}>
                          <bdi dir="ltr">{op.amount > 0 ? "+" : "−"}{formatAmount(Math.abs(op.amount))}</bdi> {currencyLabel(op.currency)}
                        </strong>
                        <small>
                          عليه <bdi dir="ltr">{formatAmount(op.balanceAfter)}</bdi>
                        </small>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <ul className="party-devices">
                {repClients.map((row) => (
                  <li key={row.clientId}>
                    <button type="button" className="party-device rep-client-row" onClick={() => setSheet({ kind: "repClient", clientId: row.clientId })}>
                      <div className="party-device-top">
                        <strong>
                          {row.name}
                          {!row.current && <span className="party-mini-chip rep-client-former">سابق</span>}
                        </strong>
                        <span className="party-device-date">📡 {row.deviceCount}</span>
                      </div>
                      <span className="rep-client-balances">
                        <span>في دفتره: {bookText(row.book)}</span>
                        {Object.keys(row.owedToUs).length > 0 && <span className="rep-client-ours">عليه لك: {bookText(row.owedToUs)}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {tab === "devices" && (
        <div className="party-panel">
          {devices.length === 0 ? (
            <p className="party-empty">لا يوجد جهاز مرتبط - يُربط من نافذة تعديل الجهاز في الصفحة الرئيسية.</p>
          ) : (
            <ul className="party-devices">
              {devices.map((device) => (
                <li key={device.id} className="party-device">
                  <div className="party-device-top">
                    <strong>{device.name}</strong>
                    <span className="party-device-date" dir="ltr">📅 {device.rechargeDate || "—"}</span>
                  </div>
                  <span className="party-statement-note">{getClient(clientStore, device.clientId)?.name ?? "بدون زبون"}</span>
                  {owedByDevice.has(device.id) && (
                    <span className="rep-device-owed">
                      عليه{" "}
                      {Object.entries(owedByDevice.get(device.id)!).map(([code, v], i) => (
                        <span key={code}>
                          {i > 0 && " · "}
                          <bdi dir="ltr">{formatAmount(v)}</bdi> {currencyLabel(code)}
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {sheet?.kind === "transfer" && (
        <PartySheet title={`كل زبائنه عليه - ${rep.name}`} onClose={() => setSheet(null)}>
          {transferCandidates.length > 0 && (
            <RepTransferForm
              candidates={transferCandidates}
              onConfirm={(ids) => {
                onTransferClients(ids);
                onOpen("clients");
              }}
            />
          )}
          <RepUntangleReview
            plan={untangle}
            repName={rep.name}
            repNameOf={(id) => representatives.find((r) => r.id === id)?.name ?? "مندوب آخر"}
            onMixedToRep={onMixedToRep}
            onLooseDevice={onLooseDevice}
          />
          {untangleCount === 0 && <p className="party-empty">✓ كل زبائن أجهزته عليه الآن - لا شيء لك عند زبائنه.</p>}
        </PartySheet>
      )}

      {sheet?.kind === "repClient" && (
        <PartySheet title={`دفتر ${rep.name} - ${getClient(clientStore, sheet.clientId)?.name ?? "زبون"}`} onClose={() => setSheet(null)}>
          <RepClientBook
            lines={(replays.get(sheet.clientId)?.bookLines ?? []).filter((l) => l.repId === rep.id)}
            balance={replays.get(sheet.clientId)?.book[rep.id] ?? {}}
            owedToUs={replays.get(sheet.clientId)?.owedToUs[rep.id] ?? {}}
            accountName={accountName}
          />
        </PartySheet>
      )}

      {accountsOpen && (
        <RepAccountsPage
          repId={rep.id}
          repName={rep.name}
          days={walletDays}
          profitConvert={fx.convert}
          describe={describeRow}
          readOnly={readOnly}
          currency={currency}
          store={hasStore ? { balance: store.balance, count: store.lines.length, onOpen: () => { setAccountsOpen(false); setStoreOpen(true); } } : undefined}
          onSettle={onSettle}
          onOpenRow={readOnly ? undefined : (line) => setRowSheet(line)}
          onClose={() => setAccountsOpen(false)}
        />
      )}

      {sheet?.kind === "settle" && (
        <PartySheet title={`تسوية - ${rep.name}`} onClose={() => setSheet(null)}>
          <SettlementForm
            storeChoice={hasStore}
            defaultCurrency={Object.keys(fx.convert(1, "USD"))[0] ?? "MRU"}
            onCancel={() => setSheet(null)}
            onSubmit={(input) => {
              const error = onSettle(input);
              if (!error) setSheet(null);
              return error;
            }}
          />
        </PartySheet>
      )}

      {sheet?.kind === "settlement" && (sheet.settlement.kind === "profitTransfer" || sheet.settlement.kind === "profitCredit") && (
        <PartySheet title={`عملية من ربحه - ${rep.name}`} onClose={() => setSheet(null)}>
          {/* ↪️ / 🧹 from «📂 حساباته»: shown and deleted here, recorded again there if needed. */}
          <p className="settings-hint">
            {settlementText(sheet.settlement)}: <bdi dir="ltr">{formatAmount(sheet.settlement.amount)}</bdi> {currencyLabel(sheet.settlement.currencyCode)} · <bdi dir="ltr">{sheet.settlement.date}</bdi>
            {sheet.settlement.note ? ` · ${sheet.settlement.note}` : ""}
          </p>
          {/* 📉 his share of a business expense: changed or deleted with the expense itself, in «حسابي». */}
          {sheet.settlement.expenseId && <p className="settings-hint">📉 نصيبه من مصروف عمل - يُعدَّل أو يُحذف من «حسابي» ← «📉 خسائر العمل».</p>}
          {/* ✎ the amount, day and note can be changed too (his Nov 2 2026 ask) - its kind and locked rates stay */}
          {!sheet.settlement.expenseId && (
            <ProfitOpEdit
              settlement={sheet.settlement}
              onSave={(input) => {
                const error = onUpdateSettlement(sheet.settlement.id, input);
                if (!error) setSheet(null);
                return error;
              }}
            />
          )}
          <div className="settings-actions">
            {!sheet.settlement.expenseId && (
            <button
              type="button"
              className="dialog-danger"
              onClick={() => {
                if (!window.confirm("حذف هذه العملية؟ يرجع ربحه كما كان قبلها.")) return;
                onDeleteSettlement(sheet.settlement.id);
                setSheet(null);
              }}
            >
              🗑 حذف
            </button>
            )}
            <button type="button" className="text-action" onClick={() => setSheet(null)}>
              إغلاق
            </button>
          </div>
        </PartySheet>
      )}

      {sheet?.kind === "settlement" && sheet.settlement.kind !== "profitTransfer" && sheet.settlement.kind !== "profitCredit" && (
        <PartySheet title={`تعديل عملية - ${rep.name}`} onClose={() => setSheet(null)}>
          <SettlementForm
            storeChoice={hasStore}
            initial={sheet.settlement}
            submitLabel="حفظ التعديل"
            onCancel={() => setSheet(null)}
            onDelete={() => {
              if (!window.confirm("حذف هذه العملية؟ يُحذف قيدها في الكاش أيضًا.")) return;
              onDeleteSettlement(sheet.settlement.id);
              setSheet(null);
            }}
            onSubmit={(input) => {
              const error = onUpdateSettlement(sheet.settlement.id, input);
              if (!error) setSheet(null);
              return error;
            }}
          />
        </PartySheet>
      )}

      {sheet?.kind === "compare" && (
        <PartySheet title="📥 قارن بكشف المندوب" onClose={() => setSheet(null)}>
          <RepStatementCompareSheet
            repId={rep.id}
            repName={rep.name}
            allDays={withoutGoods(wholeDays)}
            actions={readOnly ? undefined : compareActions}
            describe={describeRow}
            email={rowExtras.email}
            onOpen={readOnly ? undefined : (row) => {
              setSheet(null);
              const line = repStatementTable(nowStatement, nowNative, "debt", fx.convert).find((l) => l.row.id === row.id || l.merged?.parts.some((p) => p.row.id === row.id));
              if (line) setRowSheet(line);
              else if (isStoreRow(row)) setStoreOpen(true);
            }}
          />
        </PartySheet>
      )}

      {sheet?.kind === "audit" && (
        <PartySheet title="🔍 فحص حساب الربح" onClose={() => setSheet(null)}>
          {!readOnly && hiddenDoubles.length > 0 && (
            <button
              type="button"
              className="text-action"
              onClick={() => {
                keepDoublesSeen(showDoubles, hiddenDoubles);
                setSheet({ kind: "doubles" });
              }}
            >
              ↩️ إظهار الحصص المكررة المخفية ({hiddenDoubles.length})
            </button>
          )}
          <RepProfitAuditSheet
            rows={allDeviceRows}
            ops={opLog[rep.id]?.ops ?? []}
            convert={fx.convert}
            list={fx.list}
            accountName={accountName}
            accountEmail={(id) => {
              const a = accounts.find((x) => x.id === id);
              return a ? deviceEmail(a) : "";
            }}
            onOpen={(row) => setSheet({ kind: "shipment", row })}
          />
        </PartySheet>
      )}

      {sheet?.kind === "earnings" && (
        <PartySheet title="🔎 فحص أرباح المندوبين" onClose={() => setSheet(null)}>
          <RepEarningsAuditSheet repName={rep.name} repPercent={rep.commissionPercent} rows={allDeviceRows} convert={fx.convert} profitBalance={nowStatement.profit.closing} statementShares={nowStatement.totals.repShare} list={fx.list} accountName={accountName} onOpen={(row) => setSheet({ kind: "shipment", row })} />
        </PartySheet>
      )}

      {sheet?.kind === "doubles" && (
        <PartySheet title="⚠️ حصتان لنفس الجهاز في شهر" onClose={() => setSheet(null)}>
          <p className="settings-hint">كل شحن على جهاز المندوب يعطيه حصته. هذه الأجهزة نزلت لها حصتان أو أكثر في نفس الشهر. افتح ما لا يجب أن يُحسب وعدّله أو احذفه، وأخفِ ما راجعته: لا يُحذف شيء، ويظهر الجهاز من جديد إن نزلت له حصة أخرى.</p>
          {!readOnly && doubleShares.length > 0 && (
            <button
              type="button"
              className="dialog-secondary"
              onClick={() => keepDoublesSeen(hideDoubles, doubleShares)}
            >
              🧹 إخفاء الكل ({doubleShares.length})
            </button>
          )}
          {doublesNote && <p role="alert" className="settings-hint">{doublesNote}</p>}
          {doubleShares.length === 0 && <p className="party-empty">✓ لا شيء ينتظر المراجعة</p>}
          {!readOnly && hiddenDoubles.length > 0 && (
            <button type="button" className="text-action" onClick={() => keepDoublesSeen(showDoubles, hiddenDoubles)}>
              ↩️ إظهار المخفية ({hiddenDoubles.length})
            </button>
          )}
          <div className="rep-double-list">
            {doubleShares.map((g) => (
              <section key={`${g.accountId}-${g.month}`} className="rep-double-group">
                <div className="rep-double-head">
                  <strong>
                    📡 <bdi>{accountName(g.accountId)}</bdi> · <bdi dir="ltr">{g.month}</bdi>
                  </strong>
                  {!readOnly && (
                    <button type="button" className="rep-double-hide" onClick={() => keepDoublesSeen(hideDoubles, [g])}>
                      ✓ إخفاء
                    </button>
                  )}
                </div>
                {g.rows.map((r, i) => (
                  <button key={r.entry.id} type="button" className="party-sheet-option" onClick={() => setSheet({ kind: "shipment", row: r })}>
                    <span aria-hidden="true">{i === 0 ? "📌" : "⚠️"}</span>
                    <span>
                      <strong>
                        حصته {fx.usd(r.repShareUsd ?? 0, r.entry)} · شحن <bdi dir="ltr">{formatAmount(r.entry.amount)}</bdi> {currencyLabel(r.entry.currency)}
                      </strong>
                      <small>
                        سُجّل <bdi dir="ltr">{r.entry.date}</bdi>
                        {r.entry.note ? ` · ${r.entry.note}` : ""} · اضغط للتعديل أو الحذف
                      </small>
                    </span>
                  </button>
                ))}
              </section>
            ))}
          </div>
        </PartySheet>
      )}

      {sheet?.kind === "shipment" && (
        <PartySheet title="حصة المندوب من الشحنة" onClose={() => setSheet(null)}>
          <ShipmentShareForm
            row={sheet.row}
            deviceLabel={`${accountName(sheet.row.accountId)}${clientNameFor(sheet.row.accountId) ? ` · ${clientNameFor(sheet.row.accountId)}` : ""}`}
            currentRepId={rep.id}
            representatives={representatives}
            onEditShipment={() => {
              setEditingShipment(sheet.row);
              setSheet(null);
            }}
            onCancel={() => setSheet(null)}
            onSubmit={(patch) => {
              const error = onShipmentShare(sheet.row.accountId, sheet.row.entry.id, patch);
              if (!error) setSheet(null);
              return error;
            }}
          />
        </PartySheet>
      )}

      {sheet?.kind === "customerOp" &&
        (() => {
          const op = sheet.op;
          const entry = ledgerStore[op.accountId]?.find((e) => e.id === op.entryId);
          const device = accountName(op.accountId);
          return (
            <PartySheet title={`العملية - ${device}`} onClose={() => setSheet(null)}>
              <p className="settings-hint">
                {entry?.kind === "credit" ? "💵 دفعة" : "📡 تجديد"} <bdi dir="ltr">{formatAmount(Math.abs(op.amount))}</bdi> {LEDGER_CURRENCY_LABELS[op.currency as LedgerCurrency] ?? op.currency} · <bdi dir="ltr">{op.date}</bdi>
                {entry?.paymentMethod ? ` · ${methodLabel(entry.paymentMethod, entry.currency, entry.amount)}` : ""}
              </p>
              {!entry ? (
                <p className="party-empty">لم تعد هذه العملية موجودة على الجهاز.</p>
              ) : (
                <div className="party-sheet-options">
                  {/* 🤝 A shipment of his recorded without his share (his Oct 14 2026 report: a previous
                      Starlink debt paid on his customer's device) - its profit split, in one tap. */}
                  {entry.kind === "debit" && entry.starlinkCost && !entry.representativeId && (
                    <button
                      type="button"
                      className="party-sheet-option"
                      onClick={() => {
                        const error = onShipmentShare(op.accountId, entry.id, { representativeId: rep.id, percent: rep.commissionPercent, sharesLosses: Boolean(rep.sharesLosses) });
                        if (error) window.alert(error);
                        else setSheet(null);
                      }}
                    >
                      <span aria-hidden="true">🤝</span>
                      <span>
                        <strong>احسب حصته من ربح هذه الشحنة ({rep.commissionPercent}%)</strong>
                        <small>سُجّلت عليه بلا حصة - تظهر في «أرباح أجهزته» ويُقسم ربحها بينكما</small>
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="party-sheet-option"
                    onClick={() => {
                      setEditingShipment({ accountId: op.accountId, entry });
                      setSheet(null);
                    }}
                  >
                    <span aria-hidden="true">✎</span>
                    <span>
                      <strong>تعديل العملية</strong>
                      <small>المبلغ والعملة والتاريخ وطريقة الدفع</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="party-sheet-option party-sheet-option-danger"
                    onClick={() => {
                      const result = confirmAndDeleteLedgerEntry(ledgerStore, op.accountId, entry, device);
                      if (!result) return;
                      onLedgerChange(result.ledgerStore);
                      setSheet(null);
                    }}
                  >
                    <span aria-hidden="true">🗑</span>
                    <span>
                      <strong>حذف العملية</strong>
                      <small>مثل دفعة سُجّلت مرتين - تُحذف معها حركتها في الكاش</small>
                    </span>
                  </button>
                </div>
              )}
            </PartySheet>
          );
        })()}

      {sheet?.kind === "appCode" && (
        <PartySheet title={`تطبيق المندوب - ${rep.name}`} onClose={() => setSheet(null)}>
          <RepAppCodePanel rep={rep} accounts={accounts} />
        </PartySheet>
      )}

      {sheet?.kind === "rates" && onSetRates && (
        <PartySheet title={`💱 سعر المندوب - ${rep.name}`} onClose={() => setSheet(null)}>
          <RepRatesForm
            rep={rep}
            onCancel={() => setSheet(null)}
            onSave={(plan, since) => {
              const count = onSetRates(plan, since);
              setSheet(null);
              window.alert(
                plan
                  ? `✓ سعر ${rep.name}: ${repRatesSummary(plan)}\n${count ? `أُعيد حساب نصيبه في ${count} شحنة.` : "لا شحنات له من ذلك اليوم بعد - يُطبَّق على الجديدة."}`
                  : `✓ أُزيل سعره الخاص من ${since}${count ? ` (${count} شحنة رجعت للسعر الحقيقي)` : ""}.`,
              );
            }}
          />
        </PartySheet>
      )}

      {sheet?.kind === "reset" && (
        <PartySheet title={`تصفير الحساب - ${rep.name}`} onClose={() => setSheet(null)}>
          <RepResetForm
            rep={rep}
            balance={balanceText(net)}
            store={hasStore ? balanceText(store.balance) : undefined}
            goods={store.goods.pieces > 0 ? worthText(store.goods.value) : undefined}
            onCancel={() => setSheet(null)}
            onReset={(resets) => {
              onReset(resets);
              setVersionIndex(0);
              setSheet(null);
            }}
          />
        </PartySheet>
      )}

      {sheet?.kind === "delete" && deletion && (
        <PartySheet title={`حذف المندوب - ${rep.name}`} onClose={() => setSheet(null)}>
          <div className="rep-delete">
            {deletion.counts.devices > 0 && (
              <p className="account-card-alert">
                ⚠️ عليه {deletion.counts.devices} جهاز - ستبقى الأجهزة كما هي لكن بدون مندوب.
              </p>
            )}
            <ul className="rep-delete-list">
              <li>🗑 تُحذف {deletion.counts.settlements} تسوية (ويُحذف قيدها في الكاش)</li>
              <li>📡 تُلغى حصته من {deletion.counts.shipments} شحنة - يصبح ربحها كله لك</li>
              {deletion.counts.invoices > 0 && <li>🧾 تُلغى عمولته من {deletion.counts.invoices} فاتورة متجر</li>}
              {Object.entries(deletion.storeCash).filter(([, n]) => Math.abs(n) > 0.005).map(([code, n]) => (
                <li key={code}>
                  🛒 نقود مبيعات المتجر التي كانت عنده (<bdi dir="ltr">{formatAmount(n)}</bdi> {LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code}) تُحسب مستلمة وتُسجَّل في الكاش - إن لم يسلّمها فاستلمها منه أولًا
                </li>
              ))}
              <li>💰 رصيده الحالي: {balanceText(netBalance)}</li>
            </ul>
            <p className="settings-hint">لا يمكن التراجع إلا من النسخة الاحتياطية.</p>
            <div className="settings-actions">
              <button
                type="button"
                className="dialog-danger"
                onClick={() => {
                  if (!window.confirm(`تأكيد حذف المندوب "${rep.name}" وكل عملياته؟`)) return;
                  setSheet(null);
                  onDelete();
                }}
              >
                حذف المندوب نهائيًا
              </button>
              <button type="button" className="text-action" onClick={() => setSheet(null)}>
                إلغاء
              </button>
            </div>
          </div>
        </PartySheet>
      )}

      {sheet?.kind === "whatsapp" && (
        <PartySheet title={`واتساب - ${rep.name}`} onClose={() => setSheet(null)}>
          <div className="party-sheet-options">
            <button type="button" className="party-sheet-option" onClick={() => openWhatsApp()}>
              <span aria-hidden="true">💬</span>
              <span>
                <strong>مراسلة فقط</strong>
                <small>فتح المحادثة بدون رسالة جاهزة</small>
              </span>
            </button>
            <button
              type="button"
              className="party-sheet-option"
              onClick={() =>
                openWhatsApp(
                  buildRepSummaryMessage(rep.name, {
                    profit: fx.list(account.totals.deviceProfit),
                    share: fx.list(account.totals.repShare),
                    balance: balanceText(buildRepPeriodStatement(buildRepDailyStatement(rep.id, deviceRows, active.invoices, active.settlements), {}, fx.convert).closing),
                    pendingCount: deviceTotals.pendingCount,
                  }),
                )
              }
            >
              <span aria-hidden="true">📄</span>
              <span>
                <strong>إرسال ملخص حسابه</strong>
                <small>حصته من الأرباح والمستحق له والنقد الذي معه</small>
              </span>
            </button>
          </div>
        </PartySheet>
      )}

      {/* the forms opened from «قارن بكشف المندوب» sit above its sheet (.compare-over) */}
      {editingShipment && (
        <div className="compare-over">
        <LedgerEntryEditor
          accountId={editingShipment.accountId}
          entry={editingShipment.entry}
          deviceName={accountName(editingShipment.accountId)}
          ledgerStore={ledgerStore}
          startAmount={editingShipment.startAmount}
          onSaved={onLedgerChange}
          onClose={() => setEditingShipment(null)}
        />
        </div>
      )}

      {compareAdd && (
        <div className="compare-over">
          <CompareAddEntry draft={compareAdd} devices={compareDevices} ledgerStore={ledgerStore} onSaved={onLedgerChange} onClose={() => setCompareAdd(null)} />
        </div>
      )}
    </li>
  );
}


/** One line of a sheet: what it opens, and in a few words why. */
function Option({ icon, title, hint, tour, onClick }: { icon: string; title: string; hint?: string; tour?: string; onClick: () => void }) {
  return (
    <button type="button" className="party-sheet-option" data-tour={tour} onClick={onClick}>
      <span aria-hidden="true">{icon}</span>
      <span>
        <strong>{title}</strong>
        {hint && <small>{hint}</small>}
      </span>
    </button>
  );
}

/** Stacked figures for a stat tile - one line per display currency. */
function StatValues({ values, absolute = false }: { values: Record<string, number>; absolute?: boolean }) {
  const entries = Object.entries(values);
  if (entries.length === 0) return <strong dir="ltr">0</strong>;
  return (
    <>
      {entries.map(([code, v]) => (
        <strong key={code} className="rep-stat-value">
          <bdi dir="ltr">{formatAmount(absolute ? Math.abs(v) : v)}</bdi> <small>{currencyLabel(code)}</small>
        </strong>
      ))}
    </>
  );
}

function SettlementForm({
  storeChoice = false,
  initial,
  submitLabel = "حفظ العملية",
  defaultCurrency = "MRU",
  onSubmit,
  onCancel,
  onDelete,
}: {
  /** 🏬 He has an account in the store: which of the two accounts is asked. */
  storeChoice?: boolean;
  initial?: RepSettlement;
  /** New entries start in the currency the page is shown in. */
  defaultCurrency?: string;
  submitLabel?: string;
  onSubmit: (input: UpdateRepSettlementInput) => string | null;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [direction, setDirection] = useState<"credit" | "debit">(
    initial && (initial.kind === "cashHandover" || initial.kind === "manualCredit") ? "credit" : "debit",
  );
  const [viaCash, setViaCash] = useState(initial ? initial.kind === "cashHandover" || initial.kind === "commissionPayout" : true);
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [currency, setCurrency] = useState<string>(initial?.currencyCode ?? defaultCurrency);
  const [date, setDate] = useState(initial?.date ?? todayDateInputValue());
  const [note, setNote] = useState(initial?.note ?? "");
  const [store, setStore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSubmit({ kind: settleFormKind(direction, viaCash, initial?.kind), amount: Number(amount), currencyCode: currency, date, note, ...(store ? { store } : {}) }));
  }

  return (
    <form className="party-balance-form" onSubmit={submit}>
      {storeChoice && (
        <label className="rep-form-field">
          <span>على أي حساب؟</span>
          <select className="search-input" value={store ? "store" : "devices"} onChange={(e) => setStore(e.target.value === "store")}>
            <option value="devices">📡 حساب الأجهزة</option>
            <option value="store">🏬 حساب المتجر</option>
          </select>
        </label>
      )}
      <div className="party-direction">
        <button
          type="button"
          className={`party-direction-btn party-direction-we${direction === "credit" ? " party-direction-active" : ""}`}
          onClick={() => setDirection("credit")}
          aria-pressed={direction === "credit"}
        >
          <strong>له</strong>
          <small>يُضاف إلى رصيده</small>
        </button>
        <button
          type="button"
          className={`party-direction-btn party-direction-owes${direction === "debit" ? " party-direction-active" : ""}`}
          onClick={() => setDirection("debit")}
          aria-pressed={direction === "debit"}
        >
          <strong>عليه</strong>
          <small>يُخصم من رصيده</small>
        </button>
      </div>
      <div className="party-balance-row">
        <input
          className="search-input"
          type="text" inputMode="decimal"
          min="0"
          step="0.01"
          dir="ltr"
          placeholder="المبلغ"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus={!initial}
        />
        <select className="search-input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {!LEDGER_CURRENCIES.includes(currency as LedgerCurrency) && <option value={currency}>{currency}</option>}
          {LEDGER_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {LEDGER_CURRENCY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>
      <label className="rep-form-field">
        <span>التاريخ</span>
        <DateInput className="search-input"  value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      {direction === "credit" ? (
        <label className="ledger-d-toggle party-cash-toggle">
          <input type="checkbox" checked={viaCash} onChange={(e) => setViaCash(e.target.checked)} />
          <span>استلمتها منه نقدًا (تدخل الكاش)</span>
        </label>
      ) : initial?.kind === "commissionPayout" ? (
        <p className="settings-hint">💸 دفعة من ربحه خرجت من الكاش - تبقى كذلك عند التعديل.</p>
      ) : store ? (
        <p className="settings-hint">يُضاف إلى ما عليه في حساب المتجر، ولا يمس حساب أجهزته ولا الكاش.</p>
      ) : (
        <p className="settings-hint">يُضاف إلى ما عليه في حسابه بهذه العملة، ولا يمس ربحه ولا الكاش. لدفع ربحه له: «📂 حساباته» ← «💸 دفعت له من حسابي».</p>
      )}
      <input className="search-input" placeholder="ملاحظة (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} />
      {error && <div className="account-card-alert ledger-form-error">{error}</div>}
      <div className="settings-actions">
        <button className="dialog-primary" type="submit" disabled={!amount || !date}>
          {submitLabel}
        </button>
        {onDelete && (
          <button type="button" className="dialog-danger" onClick={onDelete}>
            حذف
          </button>
        )}
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </form>
  );
}

/** Edits one past shipment's share: his percent / loss-sharing on it, or moves it to another
 * representative (or none). Every other shipment keeps its own locked values. */
function ShipmentShareForm({
  row,
  deviceLabel,
  currentRepId,
  representatives,
  onEditShipment,
  onSubmit,
  onCancel,
}: {
  row: RepDeviceCommissionRow;
  deviceLabel: string;
  currentRepId: string;
  representatives: Representative[];
  /** Opens the shipment itself (amount, cost, date...) in the device-operation editor. */
  onEditShipment: () => void;
  onSubmit: (patch: ShipmentRepPatch) => string | null;
  onCancel: () => void;
}) {
  const fx = useFx();
  const { entry, profit, percent } = row;
  const [repId, setRepId] = useState<string>(currentRepId);
  const [pct, setPct] = useState(String(percent));
  const [sharesLosses, setSharesLosses] = useState(entry.representativeSharesLosses ?? false);
  const [error, setError] = useState<string | null>(null);

  function pickRep(id: string) {
    setRepId(id);
    // Moving to another rep starts from that rep's own current terms.
    const target = representatives.find((r) => r.id === id);
    if (target && id !== currentRepId) {
      setPct(String(target.commissionPercent));
      setSharesLosses(target.sharesLosses ?? false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSubmit({ representativeId: repId || null, percent: Number(pct), sharesLosses }));
  }

  const profitUsd = profit.status === "computed" ? profit.profitUsd : undefined;
  // 💼 with a «السعر للمندوب» his profit is sale − the price (repPrice.ts)
  const hisProfitUsd = profitUsd !== undefined && repPriceOf(entry) !== undefined ? repProfitUsd(entry, profitUsd) : profitUsd;
  const previewShare =
    hisProfitUsd !== undefined && repId ? (hisProfitUsd > 0 || sharesLosses ? (hisProfitUsd * (Number(pct) || 0)) / 100 : 0) : undefined;
  const sheetTax = shipmentTax(entry);

  return (
    <form className="party-balance-form" onSubmit={submit}>
      <div className="rep-shipment-info">
        <strong>📡 {deviceLabel}</strong>
        <span>
          <bdi dir="ltr">{entry.date}</bdi> · <bdi dir="ltr">{formatAmount(entry.amount)}</bdi> {currencyLabel(entry.currency)}
        </span>
        <span>
          {profitUsd !== undefined ? `ربح الشحنة ${fx.usd(profitUsd, entry)}` : "⏳ بانتظار تسديد تكلفة Starlink (D)"}
        </span>
        {sheetTax.status !== "none" && sheetTax.usd !== undefined && (
          <span>
            💼 السعر للمندوب {fx.usd(repPriceOf(entry)!, entry)} · 🧾 الضريبة{sheetTax.status === "pending" ? " (متوقعة)" : ""} {fx.usd(sheetTax.usd, entry)}
          </span>
        )}
        <button type="button" className="rep-edit-shipment" onClick={onEditShipment}>
          ✎ تعديل الشحنة نفسها (المبلغ، التكلفة، التاريخ، D)
        </button>
      </div>
      <label className="rep-form-field">
        <span>المندوب</span>
        <select className="search-input" value={repId} onChange={(e) => pickRep(e.target.value)}>
          {representatives.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} ({r.commissionPercent}%)
            </option>
          ))}
          <option value="">بدون مندوب (الربح كله لي)</option>
        </select>
      </label>
      {repId && (
        <>
          <label className="rep-form-field">
            <span>نسبته من ربح هذه الشحنة %</span>
            <input
              className="search-input"
              type="text" inputMode="decimal"
              min="0"
              max="100"
              step="0.1"
              dir="ltr"
              value={pct}
              onChange={(e) => setPct(e.target.value)}
            />
          </label>
          <label className="ledger-d-toggle party-cash-toggle">
            <input type="checkbox" checked={sharesLosses} onChange={(e) => setSharesLosses(e.target.checked)} />
            <span>يتحمّل نسبته من الخسارة في هذه الشحنة</span>
          </label>
        </>
      )}
      {previewShare !== undefined && profitUsd !== undefined && (
        <p className="rep-shipment-preview">
          حصته {fx.usd(previewShare, entry)} · حصتي {fx.usd(profitUsd - previewShare, entry)}
        </p>
      )}
      <p className="settings-hint">يتغيّر هذا على هذه الشحنة فقط - باقي الشحنات تحتفظ بنسبها.</p>
      {error && <div className="account-card-alert ledger-form-error">{error}</div>}
      <div className="settings-actions">
        <button className="dialog-primary" type="submit">
          حفظ
        </button>
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </form>
  );
}

/** "تصفير الحساب": a fresh start from a date - older records stay, in the archive. */
/** «الدولار 450 أوقية · 650 سيفا - من 2026-10-01». */
function repRatesSummary(plan: RepRatePlan): string {
  const parts = [plan.MRU ? `${formatAmount(plan.MRU)} أوقية` : "", plan.SIFA ? `${formatAmount(plan.SIFA)} سيفا` : ""].filter(Boolean);
  return `الدولار ${parts.join(" · ")} - من ${plan.since}`;
}

/** 💱 His own dollar rate (أوقية / سيفا) from a day he picks (lib/repRates.ts). */
function RepRatesForm({ rep, onSave, onCancel }: { rep: Representative; onSave: (plan: RepRatePlan | null, since: string) => void; onCancel: () => void }) {
  const today = todayDateInputValue();
  const real = useMemo(() => {
    const store = loadCurrencyStore();
    return { MRU: getCurrency(store, "MRU")?.rateFromUsd, SIFA: getCurrency(store, "SIFA")?.rateFromUsd };
  }, []);
  const [mruText, setMruText] = useState(rep.usdRates?.MRU ? String(rep.usdRates.MRU) : "");
  const [sifaText, setSifaText] = useState(rep.usdRates?.SIFA ? String(rep.usdRates.SIFA) : "");
  const [since, setSince] = useState(rep.usdRates?.since ?? today);
  const num = (t: string) => {
    const v = Number(t.replace(/[\s,]/g, ""));
    return t.trim() && Number.isFinite(v) && v > 0 ? v : undefined;
  };
  const mru = num(mruText);
  const sifa = num(sifaText);
  // His example: 30,000 أوقية sold, Starlink 50 $.
  const example = mru && real.MRU ? { real: 30000 - 50 * real.MRU, his: 30000 - 50 * mru } : null;
  return (
    <div className="party-balance-form">
      <p className="settings-hint">
        ربحه ونصيبه يُحسبان بسعره: تكلفة ستارلينك بالدولار تُحوَّل بسعره بدل السعر الحقيقي، والفرق لك. ربحك أنت لا يتغيّر.
      </p>
      <div className="rep-rates-grid">
        <label className="rep-form-field">
          <span>
            1 دولار = ؟ أوقية {real.MRU ? <small>(الحقيقي <bdi dir="ltr">{formatAmount(real.MRU)}</bdi>)</small> : null}
          </span>
          <input className="search-input" inputMode="decimal" dir="ltr" value={mruText} onChange={(e) => setMruText(e.target.value)} placeholder="450" />
        </label>
        <label className="rep-form-field">
          <span>
            1 دولار = ؟ سيفا {real.SIFA ? <small>(الحقيقي <bdi dir="ltr">{formatAmount(real.SIFA)}</bdi>)</small> : null}
          </span>
          <input className="search-input" inputMode="decimal" dir="ltr" value={sifaText} onChange={(e) => setSifaText(e.target.value)} placeholder="فارغ = الحقيقي" />
        </label>
      </div>
      <label className="rep-form-field">
        <span>يبدأ من (يُعاد حساب نصيبه في شحناته من هذا اليوم)</span>
        <DateInput className="search-input" value={since} onChange={(e) => setSince(e.target.value)} />
      </label>
      {mru && !sifa && real.MRU ? (
        <p className="settings-hint">
          شحناته بالسيفا تُحسب بنفس الفرق على الدولار: <bdi dir="ltr">{formatAmount(mru)} ÷ {formatAmount(real.MRU)}</bdi> (+
          <bdi dir="ltr">{formatAmount(Math.round((mru / real.MRU - 1) * 1000) / 10)}%</bdi> على تكلفة ستارلينك).
        </p>
      ) : null}
      {example && (
        <p className="rep-rates-example">
          مثال: شحنة <bdi dir="ltr">30,000</bdi> أوقية وتكلفتها <bdi dir="ltr">50 $</bdi> - الربح الحقيقي <bdi dir="ltr">{formatAmount(example.real)}</bdi>، وربحه بسعره <bdi dir="ltr">{formatAmount(example.his)}</bdi>.
        </p>
      )}
      <div className="settings-actions">
        <button
          type="button"
          className="dialog-primary"
          disabled={!since || (!mru && !sifa)}
          onClick={() =>
            onSave(
              {
                since,
                ...(mru ? { MRU: mru } : {}),
                ...(sifa ? { SIFA: sifa } : {}),
                // the real rates now: a rate of his in one currency is the same markup in the other
                base: { ...(real.MRU ? { MRU: real.MRU } : {}), ...(real.SIFA ? { SIFA: real.SIFA } : {}) },
              },
              since,
            )
          }
        >
          💱 احفظ سعره
        </button>
        {rep.usdRates && (
          <button
            type="button"
            className="text-action"
            onClick={() => {
              if (window.confirm(`إزالة سعر ${rep.name} الخاص؟ شحناته من ${since} ترجع للسعر الحقيقي.`)) onSave(null, since);
            }}
          >
            إزالة سعره
          </button>
        )}
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </div>
  );
}

type RepResets = Pick<Representative, "resetFrom" | "resetHistory">;

/** "2026-10-07 ← 2026-10-11" / "قبل 2026-10-07" - one saved version of his account. */
function versionLabel(v: RepVersion): string {
  if (v.from && v.to) return `${v.from.date} ← ${v.to.date}`;
  if (v.to) return `قبل ${v.to.date}`;
  return v.from ? `منذ ${v.from.date}` : "كل العمليات";
}

function RepResetForm({
  rep,
  balance,
  store,
  goods,
  onReset,
  onCancel,
}: {
  rep: Representative;
  balance: string;
  /** 🏬 His account in the store: it starts again with the other. */
  store?: string;
  /** 🏬 What the goods in his warehouse are worth: they stay on him. */
  goods?: string;
  onReset: (resets: RepResets) => void;
  onCancel: () => void;
}) {
  const today = todayDateInputValue();
  const [date, setDate] = useState(today);
  const points = repResetPoints(rep);
  const current = rep.resetFrom;
  const index = current ? points.findIndex((p) => p.date === current.date && p.at === current.at) : -1;
  const previous = index > 0 ? points[index - 1] : undefined;

  return (
    <div className="party-balance-form">
      {current && (
        <div className="rep-reset-current">
          <span>
            الحساب مُصفّر منذ <bdi dir="ltr" className="rep-reset-date">{current.date}</bdi>
          </span>
          <button
            type="button"
            className="text-action"
            onClick={() => {
              const what = previous ? `يرجع إلى التصفير السابق (${previous.date}): تعود فقط عمليات ${previous.date} ← ${current.date}.` : "تعود كل العمليات القديمة إلى الحساب.";
              if (window.confirm(`إلغاء تصفير ${current.date}؟\n\n${what}\nيبقى تصفير ${current.date} محفوظًا كنسخة.`)) onReset(undoRepReset(rep));
            }}
          >
            {previous ? (
              <>
                ↩️ رجوع إلى تصفير <bdi dir="ltr" className="rep-reset-date">{previous.date}</bdi>
              </>
            ) : (
              "↩️ إلغاء التصفير"
            )}
          </button>
        </div>
      )}
      {points.length > 0 && (
        <div className="rep-reset-versions">
          <strong>🗄 التصفيرات المحفوظة</strong>
          {points.map((p) => {
            const isCurrent = !!current && p.date === current.date && p.at === current.at;
            return (
              <div key={`${p.date}|${p.at}`} className="rep-reset-version">
                <span>
                  🔄 <bdi dir="ltr">{p.date}</bdi>
                  {isCurrent ? " · الحالي" : ""}
                </span>
                {!isCurrent && (
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      if (window.confirm(`يبدأ حسابه من تصفير ${p.date}؟ تبقى كل التصفيرات الأخرى محفوظة.`)) onReset(pickRepReset(rep, p));
                    }}
                  >
                    اجعله الحالي
                  </button>
                )}
              </div>
            );
          })}
          {current && (
            <button
              type="button"
              className="text-action"
              onClick={() => {
                if (window.confirm("بدون تصفير؟ تظهر كل عملياته من البداية، وتبقى التصفيرات محفوظة هنا.")) onReset(pickRepReset(rep, undefined));
              }}
            >
              كل العمليات من البداية (بدون تصفير)
            </button>
          )}
        </div>
      )}
      <p className="rep-reset-balance">
        رصيده الحالي: <strong>{balance}</strong>
      </p>
      {store && (
        <p className="rep-reset-balance">
          🏬 حساب المتجر (يُصفّر معه): <strong>{store}</strong>
        </p>
      )}
      {goods && <p className="settings-hint">🏬 البضاعة التي في مخزنه ({goods}) تبقى عليه بعد التصفير، لأنها ما زالت عنده.</p>}
      <label className="rep-form-field">
        <span>يبدأ الحساب الجديد من</span>
        <DateInput className="search-input"  max={today} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <p className="settings-hint">
        {date === today
          ? "يبدأ من هذه اللحظة: كل العمليات المسجّلة حتى الآن تنتقل إلى الأرشيف ويبدأ كل شيء في بطاقته من 0: نصيبه، وما عليه عن أجهزته وزبائنه، وديون أجهزته، وعمليات زبائنه."
          : "العمليات قبل هذا التاريخ تنتقل إلى الأرشيف، وعمليات هذا اليوم وما بعده تبقى في حسابه."}{" "}
        لا يُحذف شيء: كل تصفير يُحفظ كنسخة تراها في «🗄 نسخة الحساب» بالكشف، وكل عملية تبقى في كشف زبونها. سوِّ رصيده أولًا إن كان عليه أو له مبلغ.
      </p>
      <div className="settings-actions">
        <button
          type="button"
          className="dialog-primary"
          disabled={!date || date > today}
          onClick={() => {
            if (window.confirm(`تصفير حساب "${rep.name}" وبدء حساب جديد من ${date}؟`)) onReset(applyRepReset(rep, makeRepResetPoint(date)));
          }}
        >
          🔄 تصفير الحساب
        </button>
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </div>
  );
}

function RepresentativeForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Representative;
  onSubmit: (input: CreateRepresentativeInput) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [commissionPercent, setCommissionPercent] = useState(initial ? String(initial.commissionPercent) : "");
  const [phoneDialCode, setPhoneDialCode] = useState(() => splitPhoneNumber(initial?.phone).dialCode);
  const [phoneLocalNumber, setPhoneLocalNumber] = useState(() => splitPhoneNumber(initial?.phone).localNumber);
  const [sharesLosses, setSharesLosses] = useState(initial?.sharesLosses ?? false);
  const [color, setColor] = useState<string | undefined>(initial?.color);
  const [defaultCurrency, setDefaultCurrency] = useState<LedgerCurrency | undefined>(initial?.defaultCurrency);
  const autoCurrency = useMemo(() => (initial ? autoCurrencyOf("rep", initial.id, loadPartyCurrencyContext()) : undefined), [initial]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !commissionPercent) return;
    const phone = combinePhoneNumber(phoneDialCode, phoneLocalNumber);
    onSubmit({ name, phone: phone || undefined, commissionPercent: Number(commissionPercent), sharesLosses, color, defaultCurrency });
  }

  return (
    <form className="auth-form store-item-form" onSubmit={submit}>
      <input className="search-input" placeholder="اسم المندوب *" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <input
        className="search-input"
        type="text" inputMode="decimal"
        min="0"
        step="0.1"
        dir="ltr"
        placeholder="نسبته من الربح % *"
        value={commissionPercent}
        onChange={(e) => setCommissionPercent(e.target.value)}
      />
      <div className="phone-input-row">
        <select
          className="phone-country-select"
          dir="ltr"
          value={phoneDialCode}
          onChange={(e) => setPhoneDialCode(e.target.value)}
          aria-label="رمز الدولة"
        >
          {PHONE_COUNTRY_CODES.map((c) => (
            <option key={c.dialCode} value={c.dialCode}>
              {c.country} {c.dialCode}
            </option>
          ))}
        </select>
        <input
          className="phone-local-input"
          dir="ltr"
          type="tel"
          placeholder="رقم الهاتف (اختياري)"
          value={phoneLocalNumber}
          onChange={(e) => setPhoneLocalNumber(e.target.value)}
        />
      </div>
      <div className="rep-color-field">
        <span>🎨 لون بطاقات أجهزته</span>
        <div className="rep-color-swatches" role="radiogroup" aria-label="لون المندوب">
          <button type="button" className={`rep-color-swatch rep-color-none${!color ? " rep-color-active" : ""}`} onClick={() => setColor(undefined)} aria-pressed={!color} title="بدون لون">
            ✕
          </button>
          {REP_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`rep-color-swatch${color === c ? " rep-color-active" : ""}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-pressed={color === c}
              aria-label={c}
            />
          ))}
        </div>
      </div>
      <DefaultCurrencyField value={defaultCurrency} auto={autoCurrency} onChange={setDefaultCurrency} />
      <label className="ledger-d-toggle party-cash-toggle">
        <input type="checkbox" checked={sharesLosses} onChange={(e) => setSharesLosses(e.target.checked)} />
        <span>يتحمّل نسبته من الخسارة أيضًا (إذا خسر جهاز تُخصم حصته من مستحقاته)</span>
      </label>
      <p className="settings-hint">
        نفس النسبة تُطبَّق على ربح أجهزته (بعد خصم تكلفة Starlink) وعلى فواتير المتجر المنسوبة له. تغيير النسبة لا يغيّر العمليات السابقة.
      </p>
      <div className="settings-actions">
        <button className="dialog-primary" type="submit" disabled={!name.trim() || !commissionPercent}>
          حفظ
        </button>
        <button type="button" className="text-action" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </form>
  );
}



/** 📈 «كشف أرباح مندوب» - his profit alone (his Oct 19 2026 ask): his share confirmed and expected (D), what you paid
 * him from it, and the rows of «ربحه», newest first. */
function buildRepProfitPdf(
  rep: Representative,
  statement: RepPeriodStatement,
  periodLabel: string,
  accountName: (accountId: string) => string,
  clientNameFor: (accountId: string) => string | undefined,
  storeItems: StoreItemRegistry,
  fx: Fx,
  profits: RepProfitBreakdown,
): PrintableDocument {
  const t = statement.totals;
  const rows = statement.days.flatMap((day) =>
    day.rows.filter((row) => repRowAccount(row) === "profit").map((row) => repRowCells(row, rowBalance(statement, row), accountName, clientNameFor, storeItems, fx)),
  );
  return {
    title: "كشف أرباح مندوب",
    partyName: rep.name,
    partyPhone: rep.phone,
    subtitle: `${periodLabel} - نسبته ${rep.commissionPercent}%${rep.sharesLosses ? " - يتحمّل نسبته من الخسارة" : ""}`,
    summary: [
      { label: "📈 حصته المؤكدة", value: fx.list(profits.confirmedShare), tone: "clear" as const },
      { label: "⏳ حصته المتوقعة (بانتظار D)", value: fx.list(profits.expectedShare) },
      ...(nonZero(t.settled.commissionPayout).length ? [{ label: "دفعت له من ربحه", value: fx.list(t.settled.commissionPayout) }] : []),
      { label: "💰 ربحه الآن", value: balanceText(statement.profit.closing) || "0", tone: "clear" as const },
    ],
    sections: profitSections(profits, accountName, fx),
    columns: ["التاريخ", "العملية", "التفاصيل", "الحركة", "ربحه بعدها"],
    rows,
    footerNote: "الأحدث أولًا. ربحه حساب وحده - لا يُخصم مما عليه إلا بتسوية.",
  };
}

/** 📈 The PDF's two profit tables: confirmed, then expected (D). */
function profitSections(b: RepProfitBreakdown, accountName: (accountId: string) => string, fx: Fx) {
  const sale = (i: RepProfitItem) => `${formatAmount(i.saleAmount)} ${currencyLabel(i.saleCurrency)}`;
  const usd = (value: number, i: RepProfitItem) => fx.amount(value, "USD", i.rates);
  return [
    {
      title: `📈 أرباح أجهزته - مؤكدة (${b.confirmed.length})`,
      columns: ["التاريخ", "الجهاز", "البيع", "التكلفة", "الربح", "حصته"],
      rows: b.confirmed.map((i) => [i.date, accountName(i.accountId), sale(i), i.costUsd !== undefined ? usd(i.costUsd, i) : "", usd(i.profitUsd, i), `${usd(i.shareUsd, i)} (${i.percent}%)`]),
      note: `المجموع: ربح ${fx.list(b.confirmedProfit)} · حصته ${fx.list(b.confirmedShare)}`,
    },
    {
      title: `⏳ أرباح متوقعة - بانتظار D (${b.expected.length})`,
      columns: ["التاريخ", "الجهاز", "البيع", "الربح المتوقع", "حصته المتوقعة"],
      rows: b.expected.map((i) => [i.date, accountName(i.accountId), sale(i), usd(i.profitUsd, i), `${usd(i.shareUsd, i)} (${i.percent}%)`]),
      note: `المجموع المتوقع: ربح ${fx.list(b.expectedProfit)} · حصته ${fx.list(b.expectedShare)} - تتأكد بعد تسديد Starlink${b.unknownCount ? ` · ${b.unknownCount} شحنة بلا تكلفة معروفة بعد` : ""}`,
    },
  ];
}

/** 📈 «أرباح أجهزته»: every shipment of the period on its own line, confirmed and expected apart. */
function RepProfitList({ breakdown: b, accountName }: { breakdown: RepProfitBreakdown; accountName: (accountId: string) => string }) {
  const fx = useFx();
  const [open, setOpen] = useState(false);
  const count = b.confirmed.length + b.expected.length;
  if (count === 0 && b.unknownCount === 0) return null;
  const usd = (value: number, i: RepProfitItem) => fx.amount(value, "USD", i.rates);
  const group = (title: string, items: RepProfitItem[], expected: boolean, profit: Record<string, number>, share: Record<string, number>) => (
    <div className={`rep-profit-group${expected ? " rep-profit-expected" : ""}`}>
      <div className="rep-profit-head">
        <strong>{title} ({items.length})</strong>
        <span>
          ربح {fx.list(profit)} · حصته {fx.list(share)}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="party-empty">لا شيء</p>
      ) : (
        <ul className="party-statement">
          {items.map((i) => (
            <li key={i.entryId} className="party-statement-row">
              <div className="party-statement-top">
                <span className="party-statement-kind">📡 {accountName(i.accountId)}</span>
                <span className="party-statement-date" dir="ltr">{i.date}</span>
              </div>
              <div className="rep-line-calc">
                <span>
                  بيع <bdi dir="ltr">{formatAmount(i.saleAmount)}</bdi> {currencyLabel(i.saleCurrency)}
                </span>
                {i.costUsd !== undefined && <span>− تكلفة {usd(i.costUsd, i)}</span>}
                <span className={i.profitUsd >= 0 ? "party-statement-clear" : "party-statement-due"}>
                  = {expected ? "ربح متوقع" : "ربح"} {usd(i.profitUsd, i)}
                </span>
              </div>
              <div className="rep-day-split">
                <span className="rep-split-rep">
                  {expected ? "حصته المتوقعة" : "حصته"} ({i.percent}%) {usd(i.shareUsd, i)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <div className="rep-profits" data-tour="rep-profits">
      <button type="button" className="text-action rep-profits-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        📈 أرباح أجهزته جهازًا جهازًا ({count}) {open ? "▲" : "▼"}
      </button>
      {open && (
        <>
          {group("✓ مؤكد", b.confirmed, false, b.confirmedProfit, b.confirmedShare)}
          {group("⏳ متوقع - بانتظار D", b.expected, true, b.expectedProfit, b.expectedShare)}
          {b.unknownCount > 0 && <p className="settings-hint">{b.unknownCount} شحنة بانتظار D بلا تكلفة معروفة بعد - يظهر ربحها بعد تسجيل التكلفة.</p>}
        </>
      )}
    </div>
  );
}

/** "عليه 1,500 أوقية · له 20 دولار" - + = owed. */
/** «15,000 أوقية · 9,000 سيفا» - what something is worth, no side to it. */
function worthText(values: Record<string, number>): string {
  return nonZero(values).map(([code, v]) => `${formatAmount(v)} ${currencyLabel(code)}`).join(" · ") || "0";
}

function bookText(values: Record<string, number>): string {
  const parts = nonZero(values).map(([code, v]) => `${v > 0 ? "عليه" : "له"} ${formatAmount(Math.abs(v))} ${currencyLabel(code)}`);
  return parts.length ? parts.join(" · ") : "لا شيء ✓";
}

const BOOK_LINE_LABELS: Record<BookLine["kind"], string> = {
  opening: "🔁 رصيده عند النقل",
  renewal: "📡 تجديد",
  charge: "➕ عليه",
  credit: "➖ له",
  payment: "💵 دفع للمندوب",
  movedOut: "↪️ نُقل رصيده",
  paidUs: "💵 دفع لك مباشرة",
};

/** The rep's book on one customer - read only: the rep writes it from his bot. */
function RepClientBook({
  lines,
  balance,
  owedToUs,
  accountName,
}: {
  lines: BookLine[];
  balance: Record<string, number>;
  owedToUs: Record<string, number>;
  accountName: (accountId: string) => string;
}) {
  const newestFirst = [...lines].sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <div className="rep-client-book">
      <div className="rep-clients-total">
        <span>عليه للمندوب</span>
        <strong>{bookText(balance)}</strong>
      </div>
      <div className="rep-clients-total rep-client-ours">
        <span>المندوب عليه لك عنه</span>
        <strong>{bookText(owedToUs)}</strong>
      </div>
      <p className="settings-hint">دفتر المندوب - للعرض فقط. المندوب يسجّل فيه من البوت (دفعة، له/عليه، تراجع خلال 24 ساعة).</p>
      {newestFirst.length === 0 ? (
        <p className="party-empty">لا عمليات بعد.</p>
      ) : (
        <ul className="party-statement">
          {newestFirst.map((line, i) => (
            <li key={`${line.at}-${i}`} className="party-statement-row">
              <div className="party-statement-top">
                <span>{BOOK_LINE_LABELS[line.kind]}{line.accountId ? ` · ${accountName(line.accountId)}` : ""}</span>
                <span dir="ltr" className="party-statement-date">{line.date}</span>
              </div>
              <div className="party-statement-top">
                <span className="party-statement-note">{line.note ?? ""}</span>
                <strong>
                  {nonZero(line.amounts).map(([code, v]) => (
                    <bdi key={code} dir="ltr">
                      {v > 0 ? "+" : "−"}{formatAmount(Math.abs(v))} {currencyLabel(code)}{" "}
                    </bdi>
                  ))}
                </strong>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Review before moving his customers' debts onto him - each one ticked by default. */
/** The cases the operator decides himself before they move onto the rep. */
function RepUntangleReview({
  plan,
  repName,
  repNameOf,
  onMixedToRep,
  onLooseDevice,
}: {
  plan: RepUntanglePlan;
  repName: string;
  repNameOf: (repId: string) => string;
  onMixedToRep: (clientId: string) => void;
  onLooseDevice: (accountId: string) => void;
}) {
  if (plan.mixed.length === 0 && plan.loose.length === 0) return null;
  return (
    <div className="rep-untangle">
      {plan.mixed.length > 0 && (
        <>
          <h4 className="rep-copy-ops-title">⚠️ زبائن مختلطون ({plan.mixed.length})</h4>
          <p className="settings-hint">لهم أجهزة عند {repName} وأجهزة أخرى. «كله على {repName}» يجعل كل أجهزتهم وديونهم عليه.</p>
          <ul className="party-devices">
            {plan.mixed.map((m) => (
              <li key={m.clientId} className="party-device rep-untangle-row">
                <span className="rep-transfer-name">
                  <strong>{m.name}</strong>
                  <small>
                    عنده: {m.repDevices.map((d) => d.name).join("، ")} · غيره: {m.otherDevices.map((d) => `${d.name}${d.repId ? ` (${repNameOf(d.repId)})` : " (لك)"}`).join("، ")}
                  </small>
                </span>
                <span className="rep-client-balances">{bookText(m.balance)}</span>
                <button
                  type="button"
                  className="text-action"
                  onClick={() => {
                    if (window.confirm(`كل أجهزة ${m.name} وديونه (${bookText(m.balance)}) تصبح على ${repName}؟`)) onMixedToRep(m.clientId);
                  }}
                >
                  كله على {repName}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {plan.loose.length > 0 && (
        <>
          <h4 className="rep-copy-ops-title">📡 أجهزة بدون زبون ({plan.loose.length})</h4>
          <p className="settings-hint">«👤 زبون باسم الجهاز» ينشئ له زبوناً ويجعله على {repName} بديونه.</p>
          <ul className="party-devices">
            {plan.loose.map((d) => (
              <li key={d.accountId} className="party-device rep-untangle-row">
                <span className="rep-transfer-name">
                  <strong>{d.name}</strong>
                </span>
                <span className="rep-client-balances">{bookText(d.balance)}</span>
                <button type="button" className="text-action" onClick={() => onLooseDevice(d.accountId)}>
                  👤 زبون باسم الجهاز
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function RepTransferForm({
  candidates,
  onConfirm,
}: {
  candidates: { clientId: string; name: string; balance: Record<string, number>; deviceCount: number }[];
  onConfirm: (clientIds: string[]) => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(candidates.map((c) => c.clientId)));
  const total: Record<string, number> = {};
  for (const c of candidates) {
    if (!picked.has(c.clientId)) continue;
    for (const [code, v] of Object.entries(c.balance)) total[code] = (total[code] ?? 0) + v;
  }
  return (
    <div className="rep-transfer">
      <p className="settings-hint">
        كل زبون مختار يصبح زبون المندوب بكل أجهزته: ما عليه الآن لك يصبح دينًا على المندوب لك، ويُفتح به حسابه في دفتر المندوب.
        التجديدات القادمة تُسجَّل على المندوب، ويختفي هذا الدين من «ديون الزبائن» عندك.
      </p>
      <ul className="party-devices">
        {candidates.map((c) => (
          <li key={c.clientId}>
            <label className="party-device rep-transfer-row">
              <input
                type="checkbox"
                checked={picked.has(c.clientId)}
                onChange={(e) =>
                  setPicked((current) => {
                    const next = new Set(current);
                    if (e.target.checked) next.add(c.clientId);
                    else next.delete(c.clientId);
                    return next;
                  })
                }
              />
              <span className="rep-transfer-name">
                <strong>{c.name}</strong> <span className="party-device-date">📡 {c.deviceCount}</span>
              </span>
              <span className="rep-client-balances">{bookText(c.balance)}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="rep-clients-total">
        <span>يصبح على المندوب</span>
        <strong>{bookText(total)}</strong>
      </div>
      <button type="button" className="btn-primary" disabled={picked.size === 0} onClick={() => onConfirm([...picked])}>
        ✅ نقل {picked.size} زبون على المندوب
      </button>
    </div>
  );
}

/** «+2,000 سيفا / -500 أوقية» - a movement, each currency signed (+ = له). */
function signedList(values: Record<string, number>): string {
  const parts = nonZero(values).map(([code, v]) => `${v > 0 ? "+" : "-"}${formatAmount(Math.abs(v))} ${currencyLabel(code)}`);
  return parts.length ? parts.join(" / ") : "0";
}

/** 🟥 / 🟩 The filled cell of his reference ledger: red «عليه», green «له». */
function fillOf(values: Record<string, number>): string {
  const v = nonZero(values)[0]?.[1];
  return v === undefined ? "" : v < 0 ? "rep-fill-due" : "rep-fill-clear";
}

/** One balance in a table cell: «عليه» red, «له» green, each currency on its own line. */
function BalanceCell({ values }: { values: Record<string, number> }) {
  const parts = nonZero(values);
  if (parts.length === 0) return <span className="rep-table-zero">0</span>;
  return (
    <>
      {parts.map(([code, v]) => (
        <span key={code} className={v < 0 ? "rep-table-due" : "rep-table-clear"}>
          <bdi dir="ltr">{formatAmount(Math.abs(v))}</bdi>
          <small>{v > 0 ? "له · " : ""}{currencyLabel(code)}</small>
        </span>
      ))}
    </>
  );
}

/** 🧾 The statement as a small table like his PDF: operation · before · movement · after, newest first. */
type RowExtras = {
  email: (row: RepStatementRow) => string | undefined;
  hasPhoto: (row: RepStatementRow) => boolean;
  /** 🔁 «مكرر · نفس الإيميل في: …» when the row's device shares its email / name with another (his Nov 28 2026 ask) */
  dup?: (row: RepStatementRow) => string | null;
};

/** 📸 The payment's photo inside «العملية» (kept on the phone, or fetched again from Telegram once). */
function RowPhoto({ plan }: { plan: { keys: string[]; fileId?: string; bot?: "reps" | "money" } }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const keyList = plan.keys.join("|");
  useEffect(() => {
    let alive = true;
    void (async () => {
      for (const k of plan.keys) {
        const d = await getProof(k);
        if (d && alive) return setPhoto(d);
      }
      // nothing kept: fetch it from Telegram at once (his ask «تظهر مباشرة»)
      if (plan.fileId && alive) {
        setStatus("⏳ تُنزَّل الصورة…");
        const d = await downloadRepImage(plan.fileId, plan.bot ?? "reps");
        if (!alive) return;
        if (d) {
          setPhoto(d);
          setStatus(null);
        } else setStatus("تعذّر تنزيل الصورة - تحقق من الإنترنت");
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyList, plan.fileId]);
  if (!photo && !status) return null;
  return (
    <div className="rep-row-photo">
      {photo ? (
        <button type="button" className="rep-row-photo-btn" onClick={() => setFull(true)} aria-label="عرض الصورة كاملة">
          <img src={photo} alt="صورة الدفع" />
        </button>
      ) : (
        <p className="settings-hint">{status}</p>
      )}
      {full && photo && (
        <div className="rep-receipt-viewer" role="dialog" aria-label="صورة الدفع" onClick={() => setFull(false)}>
          <button type="button" className="rep-receipt-close" aria-label="إغلاق" onClick={() => setFull(false)}>
            ✕
          </button>
          <img src={photo} alt="صورة الدفع" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

/** Rows drawn at once; the next ones a tap away (a rep with 283 devices has thousands). */
const TABLE_STEP = 100;

function RepStatementTable({
  lines,
  describe,
  onOpen,
  empty,
  wrong,
  extras,
  onlyMerged,
}: {
  lines: RepTableLine[];
  describe: (row: RepStatementRow) => string;
  onOpen?: (line: RepTableLine) => void;
  /** The rep's own app: only a merged 🤲 line opens (its details), nothing can be edited there. */
  onlyMerged?: boolean;
  empty?: string;
  wrong?: (row: RepStatementRow) => boolean;
  /** 🧾 the device's email under its name, 📸 when the payment came with a photo (his Nov 8 2026 ask) */
  extras?: RowExtras;
}) {
  const [shown, setShown] = useState(TABLE_STEP);
  if (lines.length === 0) return <p className="party-empty">{empty ?? "لا توجد عمليات."}</p>;
  // 🤲 the parts of one handed-over sum (devices of his customers first, the rest in his account) - each says so
  // (his Nov 5 2026 report: «600» read as an operation the rep never typed)
  const handover = new Map<string, { count: number; total: Record<string, number> }>();
  for (const line of lines) {
    const g = handoverGroupOf(line.row);
    if (!g) continue;
    const h = handover.get(g) ?? { count: 0, total: {} };
    h.count += 1;
    for (const [c, v] of Object.entries(line.delta)) h.total[c] = Math.round(((h.total[c] ?? 0) + Math.abs(v)) * 100) / 100;
    handover.set(g, h);
  }
  const handoverTag = (row: RepStatementRow) => {
    const g = handoverGroupOf(row);
    const h = g ? handover.get(g) : undefined;
    if (!h || h.count < 2) return null;
    return (
      <small className="rep-table-handover">
        🤲 جزء من مبلغ واحد سلّمه:{" "}
        {Object.entries(h.total).map(([c, v], i) => (
          <span key={c}>
            {i > 0 ? " · " : ""}
            <bdi dir="ltr">{formatAmount(v)}</bdi> {currencyLabel(c)}
          </span>
        ))}
      </small>
    );
  };
  return (
    <div className="rep-table-wrap">
      <table className="rep-table">
        <thead>
          <tr>
            <th>العملية</th>
            <th>قبل</th>
            <th>الحركة</th>
            <th>بعد</th>
          </tr>
        </thead>
        <tbody>
          {lines.slice(0, shown).map((line) => {
            const open = onOpen && (!onlyMerged || line.merged) ? () => onOpen(line) : undefined;
            return (
            <tr key={line.key} className={`${open ? "is-tappable" : ""}${!line.merged && extras?.dup?.(line.row) ? " rep-table-dup-row" : ""}`.trim() || undefined} onClick={open} data-tour={line.merged ? "rep-handover-merged" : undefined}>
              <td>
                <span className="rep-table-date" dir="ltr">{line.row.date}</span>
                {wrong?.(line.row) && <span className="rep-table-wrong">⚠️ عملة مختلفة · </span>}
                {line.merged ? "🤲 سلّمها المندوب" : describe(line.row)}
                {!line.merged && extras?.hasPhoto(line.row) && <span className="rep-table-photo" aria-label="معها صورة"> 📸</span>}
                {line.merged && <small className="rep-table-handover">مبلغ واحد · {line.merged.parts.length} أجزاء · اضغط للتفاصيل</small>}
                {!line.merged && handoverTag(line.row)}
                {(() => {
                  const mark = line.merged ? undefined : extras?.dup?.(line.row);
                  return mark ? <small className="rep-table-dup">{mark}</small> : null;
                })()}
                {(() => {
                  const email = line.merged ? undefined : extras?.email(line.row);
                  return email ? <small className="rep-table-email" dir="ltr">{email}</small> : null;
                })()}
              </td>
              <td><BalanceCell values={line.before} /></td>
              <td className={`rep-table-move ${line.row.type === "deleted" ? "rep-table-deleted" : fillOf(line.delta)}`}>
                {line.row.type === "deleted" && (
                  <span>
                    <bdi dir="ltr">🗑️ {formatAmount(line.row.amount)}</bdi>
                    <small>{currencyLabel(line.row.currency)}</small>
                  </span>
                )}
                {nonZero(line.delta).map(([code, v]) => (
                  <span key={code}>
                    <bdi dir="ltr">{`${v > 0 ? "+" : "-"}${formatAmount(Math.abs(v))}`}</bdi>
                    <small>{currencyLabel(code)}</small>
                  </span>
                ))}
              </td>
              <td className={fillOf(line.after)}><BalanceCell values={line.after} /></td>
            </tr>
            );
          })}
        </tbody>
      </table>
      {lines.length > shown && (
        <button type="button" className="text-action rep-table-more" onClick={() => setShown((n) => n + TABLE_STEP * 2)}>
          عرض المزيد ({lines.length - shown})
        </button>
      )}
    </div>
  );
}

/** «ما عليه الآن» / «ربحه الآن»: the balance always shown - له green, عليه red (his Nov 1 2026 ask) - and the last 24
 * hours folded under it, one tap to open («زر طي»). */
function RepNowBlock({
  title,
  currencyLabel,
  values,
  lines,
  describe,
  onOpen,
  empty,
  wrong,
  tone = "debt",
  extras,
  onlyMerged,
}: {
  extras?: RowExtras;
  onlyMerged?: boolean;
  title: string;
  /** 💱 the block's currency, when he has more than one */
  currencyLabel?: string;
  values: Record<string, number>;
  lines: RepTableLine[];
  describe: (row: RepStatementRow) => string;
  onOpen?: (line: RepTableLine) => void;
  empty: string;
  wrong?: (row: RepStatementRow) => boolean;
  tone?: "debt" | "profit";
}) {
  const [open, setOpen] = useState(false);
  const parts = balanceParts(values);
  // «ما عليه الآن» over «له 35,000» read wrong: the title follows the side
  const baseTitle = tone === "debt" ? (parts.every((p) => p.tone === "due") ? "📡 ما له الآن" : parts.every((p) => p.tone === "zero") ? "📡 حسابه الآن" : title) : title;
  const shownTitle = currencyLabel ? `${baseTitle} · ${currencyLabel}` : baseTitle;
  return (
    <section className={`rep-now rep-now-${tone}`}>
      <button type="button" className="rep-now-head" aria-expanded={open} data-tour="rep-now-fold" onClick={() => setOpen((v) => !v)}>
        <strong>{shownTitle}</strong>
        <span className="rep-now-value">
          {parts.map((p, i) => (
            <span key={i} className={p.tone === "due" ? "rep-now-for" : p.tone === "clear" ? "rep-now-on" : "rep-now-zero"}>
              {i > 0 ? " · " : ""}
              {p.text}
            </span>
          ))}
        </span>
      </button>
      <button type="button" className="rep-now-sub rep-now-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "▴" : "▾"} 🕒 عمليات آخر 24 ساعة ({lines.length})
      </button>
      {open && <RepStatementTable lines={lines} describe={describe} onOpen={onOpen} onlyMerged={onlyMerged} empty={empty} wrong={wrong} extras={extras} />}
    </section>
  );
}

/** 📄 «كشف بعد كل عملية» is on - and how its last statement went (RepAutoStatementRunner's status). */
function AutoStatementChip({ repId }: { repId: string }) {
  const [status, setStatus] = useState<{ at: string; ok: boolean; message?: string } | undefined>(undefined);
  useEffect(() => {
    try {
      setStatus((JSON.parse(window.localStorage.getItem(AUTO_STATEMENT_STATUS_KEY) ?? "{}") as Record<string, { at: string; ok: boolean; message?: string }>)[repId]);
    } catch {
      setStatus(undefined);
    }
  }, [repId]);
  const when = status ? status.at.slice(0, 16).replace("T", " ") : "";
  return (
    <span className={`party-chip${status && !status.ok ? " rep-chip-hidden" : ""}`} title={status?.message}>
      📄 كشف تلقائي{status ? (status.ok ? ` · آخر إرسال ${when}` : ` · ⚠️ لم يُرسل (${when})`) : " · لم يُرسل بعد"}
    </span>
  );
}

/** ✎ A profit operation (له / عليه في ربحه, من ربحه إلى حساب…, 🧹): its amount, day and note (his Nov 2 2026 ask). */
function ProfitOpEdit({ settlement, onSave }: { settlement: RepSettlement; onSave: (input: UpdateRepSettlementInput) => string | null }) {
  const [amount, setAmount] = useState(String(settlement.amount));
  const [date, setDate] = useState(settlement.date);
  const [note, setNote] = useState(settlement.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const value = Number(amount.replace(/[\s,]/g, ""));
  const changed = value !== settlement.amount || date !== settlement.date || note.trim() !== (settlement.note ?? "");
  return (
    <form
      className="party-balance-form"
      data-tour="profit-op-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (!(value > 0)) return setError("اكتب المبلغ");
        setError(
          onSave({ kind: settlement.kind, amount: value, currencyCode: settlement.currencyCode, date, ...(note.trim() ? { note: note.trim() } : {}) }),
        );
      }}
    >
      <label className="rep-form-field">
        <span>المبلغ ({currencyLabel(settlement.currencyCode)})</span>
        <input className="search-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="rep-form-field">
        <span>التاريخ</span>
        <DateInput className="search-input" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="rep-form-field">
        <span>الوصف</span>
        <input className="search-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: تلفون" />
      </label>
      {error && <p className="ledger-form-error">{error}</p>}
      <button type="submit" className="dialog-primary" disabled={!changed}>
        ✓ حفظ التعديل
      </button>
    </form>
  );
}

/** 🔒 The rep's app has its own read-only screen here (his Dec 20 2026 decision): no money, no ledger, no reports of other reps. */
export default function RepresentativesPage() {
  const [rep, setRep] = useState<boolean | null>(null);
  useEffect(() => setRep(isRepWorkspace()), []);
  if (rep === null) return null;
  return rep ? <RepShareView /> : <RepresentativesPageInner />;
}
