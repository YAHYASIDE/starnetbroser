"use client";
import { HisassBridgePanel } from "@/components/HisassBridgePanel";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { PartySheet } from "@/components/AccountsSection";
import { CashRegisterSection } from "@/components/CashRegisterSection";
import { InvoiceSection } from "@/components/InvoiceSection";
import { RepStoreSheet } from "@/components/RepStoreSheet";
import { PosBackup } from "@/components/pos/PosBackup";
import { PosRegister } from "@/components/pos/PosRegister";
import { StockSection } from "@/components/pos/StockSection";
import { StoreAdmin } from "@/components/pos/StoreAdmin";
import { StoreDebts } from "@/components/pos/StoreDebts";
import { StoreHome } from "@/components/pos/StoreHome";
import { TransferForm, TransferLog } from "@/components/pos/Transfers";
import { WarehouseAccount } from "@/components/pos/WarehouseAccount";
import { WarehouseForm } from "@/components/pos/WarehouseForm";
import { listAccounts } from "@/lib/apiClient";
import { type CashClosingList, loadCashClosings, saveCashClosings, saveCashEntries } from "@/lib/cashStore";
import { type Client, type ClientStore, createClient, type CreateClientInput, listClients, loadClientStore, saveClientStore } from "@/lib/clientStore";
import { loadPartyAdjustments, type PartyAdjustmentList } from "@/lib/partyBalanceStore";
import type { CartKind, PosData } from "@/lib/posCart";
import { isDemoMode, isLoggedIn } from "@/lib/settingsStore";
import { deletedNow } from "@/lib/deletedOpsStore";
import type { DeletedOp } from "@/lib/deletedOps";
import { goodsBook } from "@/lib/repGoods";
import { inTheStore, repStoreAccount } from "@/lib/repStoreAccount";
import { listRepresentatives, loadRepSettlements, type RepSettlementList } from "@/lib/repStore";
import { costBook } from "@/lib/storeCost";
import { loadPosData } from "@/lib/storeSave";
import { loadStoreItems, MAIN_WAREHOUSE, saveStoreItems, setItemRepPrice, warehouseStock, type WarehouseStock } from "@/lib/storeStore";
import { createSupplier, type CreateSupplierInput, listSuppliers, loadSupplierStore, saveSupplierStore, type Supplier, type SupplierStore } from "@/lib/supplierStore";
import { invoiceDues, warehouseView } from "@/lib/warehouseReports";
import { getWarehouse, listWarehouses } from "@/lib/warehouseStore";

type Tab = "sell" | "stock" | "invoices" | "account";
const TABS: [Tab, string, string][] = [
  ["sell", "🛒", "البيع والشراء"],
  ["stock", "📦", "المنتجات"],
  ["invoices", "🧾", "الفواتير"],
  ["account", "📊", "الحساب"],
];
type AdminTab = "results" | "items" | "invoices" | "money";
const ADMIN_TABS: [AdminTab, string, string][] = [
  ["results", "📊", "النتائج"],
  ["items", "🗃️", "كل المواد"],
  ["invoices", "🧾", "كل الفواتير"],
  ["money", "💵", "الكاش والديون"],
];

/** Where in the store: its first page, one warehouse, the transfers, or the management panel. In the address, so «back»
 * goes back one step and the links from the other pages land where they always did. */
type View = { at: "home" } | { at: "warehouse"; id: string; tab: Tab } | { at: "transfers" } | { at: "admin"; tab: AdminTab };

function hashOf(view: View): string {
  if (view.at === "warehouse") return `#w/${encodeURIComponent(view.id)}/${view.tab}`;
  if (view.at === "admin") return `#admin/${view.tab}`;
  return view.at === "transfers" ? "#transfers" : "#home";
}

function viewOfHash(): View {
  const [at, a, b] = window.location.hash.slice(1).split("/");
  if (at === "w" && a) return { at: "warehouse", id: decodeURIComponent(a), tab: TABS.some(([t]) => t === b) ? (b as Tab) : "sell" };
  if (at === "admin") return { at: "admin", tab: ADMIN_TABS.some(([t]) => t === a) ? (a as AdminTab) : "results" };
  if (at === "transfers") return { at: "transfers" };
  // the addresses from before the warehouses had their pages
  if (at === "sell") return { at: "warehouse", id: MAIN_WAREHOUSE, tab: "sell" };
  if (at === "stock") return { at: "admin", tab: "items" };
  if (at === "invoices") return { at: "admin", tab: "invoices" };
  if (at === "accounts") return { at: "admin", tab: "money" };
  return { at: "home" };
}

const EMPTY: PosData = { items: {}, invoices: [], transactions: [], transfers: [], cash: [], warehouses: {}, reps: {}, accounts: [], rates: {} };

/** 🛒 المتجر (Order 002, Dec 27 2026): the first page is the warehouses, each a card; inside one, everything is that
 * warehouse's alone. The transfers and the management panel stand apart. All of it reads the same stores - and every save
 * goes through lib/storeSave.ts, then the page reads them again. */
export default function StorePage() {
  const [data, setData] = useState<PosData | null>(null);
  const [clientStore, setClientStore] = useState<ClientStore>({});
  const [supplierStore, setSupplierStore] = useState<SupplierStore>({});
  const [cashClosings, setCashClosings] = useState<CashClosingList>([]);
  const [adjustments, setAdjustments] = useState<PartyAdjustmentList>([]);
  const [view, setView] = useState<View>({ at: "home" });
  const [sheet, setSheet] = useState<"settings" | "transfer" | null>(null);
  const [adding, setAdding] = useState(false);
  const [request, setRequest] = useState<{ itemId: string; kind: CartKind; nonce: number } | null>(null);
  const [remote, setRemote] = useState<StarlinkAccountSummary[]>([]);

  // 🤝 each rep's account in the store (lib/repStoreAccount.ts)
  const [repMoney, setRepMoney] = useState<{ settlements: RepSettlementList; deleted: DeletedOp[] }>({ settlements: [], deleted: [] });
  const [repOpen, setRepOpen] = useState<string | null>(null);

  function reload() {
    setData(loadPosData());
    setRepMoney({ settlements: loadRepSettlements(), deleted: deletedNow() });
  }

  useEffect(() => {
    reload();
    setClientStore(loadClientStore());
    setSupplierStore(loadSupplierStore());
    setCashClosings(loadCashClosings());
    setAdjustments(loadPartyAdjustments());
    const follow = () => {
      setView(viewOfHash());
      setSheet(null);
      setRepOpen(null);
    };
    follow();
    window.addEventListener("hashchange", follow);
    if (!isDemoMode() && isLoggedIn()) listAccounts().then(setRemote).catch(() => {});
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  const shown = useMemo(() => (data && remote.length > 0 ? { ...data, accounts: remote } : data ?? EMPTY), [data, remote]);
  const stock = useMemo(() => warehouseStock(shown.transactions, shown.transfers), [shown.transactions, shown.transfers]);
  const clients = useMemo(() => listClients(clientStore), [clientStore]);
  const suppliers = useMemo(() => listSuppliers(supplierStore), [supplierStore]);

  const costs = useMemo(() => costBook(shown), [shown]);
  const goods = useMemo(() => goodsBook(shown), [shown]);
  const repAccounts = useMemo(
    () =>
      listRepresentatives(shown.reps)
        .map((rep) => ({ rep, account: repStoreAccount(rep, { invoices: shown.invoices, settlements: repMoney.settlements, goods, deleted: repMoney.deleted }) }))
        .filter(({ rep, account }) => inTheStore(rep, account, goods)),
    [shown.reps, shown.invoices, repMoney, goods],
  );
  const repSheet = repAccounts.find(({ rep }) => rep.id === repOpen);
  const dues = useMemo(() => invoiceDues(shown.invoices, adjustments), [shown.invoices, adjustments]);
  // a warehouse closed meanwhile (here or on another phone) has no page: the first page instead
  const found = view.at === "warehouse" ? getWarehouse(shown.warehouses, view.id) : undefined;
  const warehouse = found && !found.archivedAt ? found : undefined;
  const mine = useMemo(() => (warehouse ? warehouseView(shown, warehouse.id) : null), [shown, warehouse]);
  const tab = view.at === "warehouse" && warehouse ? view.tab : null;

  function open(next: View, how: "step" | "swap" = "step") {
    setView(next);
    setAdding(false);
    setSheet(null);
    setRepOpen(null);
    // between the tabs of one page «back» does not go through each of them
    if (how === "swap") window.history.replaceState(window.history.state, "", hashOf(next));
    else window.location.hash = hashOf(next);
    window.scrollTo(0, 0);
  }

  /** «شراء» / «بيع» on an item: into the cart of the warehouse it was pressed in. */
  function trade(warehouseId: string, itemId: string, kind: CartKind) {
    open({ at: "warehouse", id: warehouseId, tab: "sell" }, view.at === "warehouse" ? "swap" : "step");
    setRequest({ itemId, kind, nonce: Date.now() });
  }

  function handleCreateClient(input: CreateClientInput): Client {
    const result = createClient(loadClientStore(), input);
    saveClientStore(result.store);
    setClientStore(result.store);
    return result.client;
  }

  function handleCreateSupplier(input: CreateSupplierInput): Supplier {
    const result = createSupplier(loadSupplierStore(), input);
    saveSupplierStore(result.store);
    setSupplierStore(result.store);
    return result.supplier;
  }

  function handleRepPrice(itemId: string, repId: string, value: { price: number; currencyCode: string } | null) {
    saveStoreItems(setItemRepPrice(loadStoreItems(), itemId, repId, value));
    reload();
  }

  const tabs = <T extends string>(list: [T, string, string][], current: T, go: (key: T) => void, label: string) => (
    <nav className="pos-tabs" role="tablist" aria-label={label} data-tour="store-tabs">
      {list.map(([key, icon, text]) => (
        <button key={key} type="button" role="tab" aria-selected={current === key} className={current === key ? "active" : ""} onClick={() => go(key)}>
          <span aria-hidden="true">{icon}</span>
          {text}
        </button>
      ))}
    </nav>
  );
  const atHome = view.at === "home" || (view.at === "warehouse" && !warehouse);

  return (
    <main className={`home store-page pos-page${tab === "sell" ? " is-selling" : ""}`}>
      <div className="session-header">
        {atHome ? (
          <Link href="/" className="btn-link">
            ← رجوع
          </Link>
        ) : (
          <button type="button" className="btn-link" onClick={() => open({ at: "home" })}>
            ← المخازن
          </button>
        )}
        <h1 className="section-title">{atHome ? "المتجر" : warehouse ? `🏬 ${warehouse.name}` : view.at === "admin" ? "📊 لوحة الإدارة" : "🔁 النقل بين المخازن"}</h1>
        {warehouse && (
          <div className="wh-head-actions">
            {listWarehouses(shown.warehouses).length > 1 && (
              <button type="button" className="btn-icon" onClick={() => setSheet("transfer")}>
                🔁 نقل
              </button>
            )}
            {warehouse.id !== MAIN_WAREHOUSE && (
              <button type="button" className="btn-icon" aria-label="إعداد المخزن" onClick={() => setSheet("settings")}>
                ⚙️
              </button>
            )}
          </div>
        )}
      </div>
      {repSheet && <RepStoreSheet rep={repSheet.rep} account={repSheet.account} items={shown.items} onChanged={reload} onClose={() => setRepOpen(null)} />}
      <PosBackup accounts={data && isDemoMode() ? data.accounts : null} />

      {data && atHome && <HisassBridgePanel />}
      {data && atHome && (
        <StoreHome
          data={shown}
          stock={stock}
          costs={costs}
          dues={dues}
          goods={goods}
          repAccounts={repAccounts}
          onRep={setRepOpen}
          onOpen={(id, to = "sell") => open({ at: "warehouse", id, tab: to })}
          onTransfers={() => open({ at: "transfers" })}
          onAdmin={() => open({ at: "admin", tab: "results" })}
          onSaved={reload}
        />
      )}

      {data && warehouse && mine && tab && (
        <>
          {tabs(TABS, tab, (key) => open({ at: "warehouse", id: warehouse.id, tab: key }, "swap"), `أقسام ${warehouse.name}`)}
          {tab === "sell" && (
            <PosRegister
              key={warehouse.id}
              warehouseId={warehouse.id}
              data={shown}
              costs={costs}
              stock={stock}
              clients={clients}
              clientStore={clientStore}
              suppliers={suppliers}
              supplierStore={supplierStore}
              adjustments={adjustments}
              request={request}
              onRequestDone={() => setRequest(null)}
              onSaved={reload}
              onRepPrice={handleRepPrice}
              onCreateClient={handleCreateClient}
              onCreateSupplier={handleCreateSupplier}
              onAddItem={() => {
                open({ at: "warehouse", id: warehouse.id, tab: "stock" }, "swap");
                setAdding(true);
              }}
              onTransfer={() => setSheet("transfer")}
              onWarehouse={(id) => open({ at: "warehouse", id, tab: "sell" }, "swap")}
            />
          )}
          {tab === "stock" && <StockSection key={warehouse.id} warehouseId={warehouse.id} costs={costs} data={shown} stock={stock} clientStore={clientStore} adding={adding} onSaved={reload} onTrade={(itemId, kind) => trade(warehouse.id, itemId, kind)} onRepPrice={handleRepPrice} />}
          {tab === "invoices" && <InvoiceSection key={warehouse.id} data={mine} clients={clients} clientStore={clientStore} suppliers={suppliers} supplierStore={supplierStore} onSaved={reload} />}
          {tab === "account" && <WarehouseAccount key={warehouse.id} warehouse={warehouse} data={shown} stock={stock} costs={costs} dues={dues} goods={goods} clientStore={clientStore} supplierStore={supplierStore} onRep={setRepOpen} onSaved={reload} />}
        </>
      )}

      {data && view.at === "transfers" && (
        <section className="section">
          {listWarehouses(shown.warehouses).length > 1 ? (
            <button type="button" className="dialog-primary pos-save" data-tour="transfer-new" onClick={() => setSheet("transfer")}>
              🔁 نقل جديد
            </button>
          ) : (
            <p className="empty-state">أضف مخزنًا ثانيًا لتنقل إليه.</p>
          )}
          <h2 className="section-title">سجل النقل</h2>
          <TransferLog data={shown} onSaved={reload} />
        </section>
      )}

      {data && view.at === "admin" && (
        <>
          {tabs(ADMIN_TABS, view.tab, (key) => open({ at: "admin", tab: key }, "swap"), "لوحة الإدارة")}
          {view.tab === "results" && <StoreAdmin data={shown} stock={stock} costs={costs} dues={dues} onOpen={(id) => open({ at: "warehouse", id, tab: "account" })} />}
          {view.tab === "items" && <StockSection costs={costs} data={shown} stock={stock} clientStore={clientStore} onSaved={reload} onTrade={(itemId, kind) => trade(holderOf(stock, itemId, kind), itemId, kind)} onRepPrice={handleRepPrice} />}
          {view.tab === "invoices" && <InvoiceSection data={shown} showWarehouse clients={clients} clientStore={clientStore} suppliers={suppliers} supplierStore={supplierStore} onSaved={reload} />}
          {view.tab === "money" && (
            <>
              <CashRegisterSection
                entries={shown.cash}
                onChange={(next) => {
                  saveCashEntries(next);
                  reload();
                }}
                closings={cashClosings}
                onChangeClosings={(nextCash, nextClosings) => {
                  saveCashEntries(nextCash);
                  saveCashClosings(nextClosings);
                  setCashClosings(nextClosings);
                  reload();
                }}
              />
              <StoreDebts data={shown} clientStore={clientStore} supplierStore={supplierStore} adjustments={adjustments} />
            </>
          )}
        </>
      )}

      {sheet === "settings" && warehouse && (
        <PartySheet title={`⚙️ ${warehouse.name}`} onClose={() => setSheet(null)}>
          <WarehouseForm
            warehouse={warehouse}
            data={shown}
            onDone={() => {
              setSheet(null);
              reload();
            }}
          />
        </PartySheet>
      )}
      {sheet === "transfer" && (
        <PartySheet title="🔁 نقل بين المخازن" onClose={() => setSheet(null)}>
          <TransferForm
            {...transferEnds(shown, stock, warehouse?.id)}
            data={shown}
            stock={stock}
            onDone={() => {
              setSheet(null);
              reload();
            }}
          />
        </PartySheet>
      )}
    </main>
  );
}

const holds = (stock: WarehouseStock, warehouseId: string) => Object.values(stock).some((row) => (row[warehouseId] ?? 0) > 0);

/** A transfer opened in a warehouse goes out of it - into it when it has nothing to give. */
function transferEnds(data: PosData, stock: WarehouseStock, here = MAIN_WAREHOUSE): { from: string; to?: string } {
  if (holds(stock, here)) return { from: here };
  const giver = listWarehouses(data.warehouses).find((w) => w.id !== here && holds(stock, w.id));
  return giver ? { from: giver.id, to: here } : { from: here };
}

/** «بيع» in the list of all the items: from the warehouse that has the most of it. */
function holderOf(stock: WarehouseStock, itemId: string, kind: CartKind): string {
  if (kind === "purchase") return MAIN_WAREHOUSE;
  return Object.entries(stock[itemId] ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? MAIN_WAREHOUSE;
}
