"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { CashRegisterSection } from "@/components/CashRegisterSection";
import { InvoiceSection } from "@/components/InvoiceSection";
import { PosBackup } from "@/components/pos/PosBackup";
import { PosRegister } from "@/components/pos/PosRegister";
import { StockSection } from "@/components/pos/StockSection";
import { StoreDebts } from "@/components/pos/StoreDebts";
import { WarehouseSection } from "@/components/pos/WarehouseSection";
import { StoreReportsSection } from "@/components/StoreReportsSection";
import { listAccounts } from "@/lib/apiClient";
import { type CashClosingList, loadCashClosings, saveCashClosings, saveCashEntries } from "@/lib/cashStore";
import { type Client, type ClientStore, createClient, type CreateClientInput, listClients, loadClientStore, saveClientStore } from "@/lib/clientStore";
import { loadPartyAdjustments, type PartyAdjustmentList } from "@/lib/partyBalanceStore";
import type { CartKind, PosData } from "@/lib/posCart";
import { isDemoMode, isLoggedIn } from "@/lib/settingsStore";
import { loadPosData } from "@/lib/storeSave";
import { loadStoreItems, saveStoreItems, setItemRepPrice, warehouseStock } from "@/lib/storeStore";
import { createSupplier, type CreateSupplierInput, listSuppliers, loadSupplierStore, saveSupplierStore, type Supplier, type SupplierStore } from "@/lib/supplierStore";

type Tab = "sell" | "stock" | "invoices" | "accounts";
const TABS: [Tab, string, string][] = [
  ["sell", "🛒", "البيع والشراء"],
  ["stock", "📦", "المخزون"],
  ["invoices", "🧾", "الفواتير"],
  ["accounts", "📊", "الحسابات"],
];

function tabOfHash(): Tab {
  const hash = window.location.hash.slice(1);
  return TABS.some(([t]) => t === hash) ? (hash as Tab) : "sell";
}

const EMPTY: PosData = { items: {}, invoices: [], transactions: [], transfers: [], cash: [], warehouses: {}, reps: {}, accounts: [], rates: {} };

/** 🛒 المتجر: the register first; the stock, the invoices and the accounts each on their own tab. Every tab reads the
 * same stores - and every save goes through lib/storeSave.ts, then the page reads them again. */
export default function StorePage() {
  const [data, setData] = useState<PosData | null>(null);
  const [clientStore, setClientStore] = useState<ClientStore>({});
  const [supplierStore, setSupplierStore] = useState<SupplierStore>({});
  const [cashClosings, setCashClosings] = useState<CashClosingList>([]);
  const [adjustments, setAdjustments] = useState<PartyAdjustmentList>([]);
  const [tab, setTab] = useState<Tab>("sell");
  const [adding, setAdding] = useState(false);
  const [request, setRequest] = useState<{ itemId: string; kind: CartKind; nonce: number } | null>(null);
  const [remote, setRemote] = useState<StarlinkAccountSummary[]>([]);

  function reload() {
    setData(loadPosData());
  }

  useEffect(() => {
    reload();
    setClientStore(loadClientStore());
    setSupplierStore(loadSupplierStore());
    setCashClosings(loadCashClosings());
    setAdjustments(loadPartyAdjustments());
    const follow = () => setTab(tabOfHash());
    follow();
    window.addEventListener("hashchange", follow);
    if (!isDemoMode() && isLoggedIn()) listAccounts().then(setRemote).catch(() => {});
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  const shown = useMemo(() => (data && remote.length > 0 ? { ...data, accounts: remote } : data ?? EMPTY), [data, remote]);
  const stock = useMemo(() => warehouseStock(shown.transactions, shown.transfers), [shown.transactions, shown.transfers]);
  const clients = useMemo(() => listClients(clientStore), [clientStore]);
  const suppliers = useMemo(() => listSuppliers(supplierStore), [supplierStore]);

  function open(next: Tab) {
    setTab(next);
    setAdding(false);
    window.history.replaceState(null, "", next === "sell" ? window.location.pathname : `#${next}`);
    window.scrollTo(0, 0);
  }

  function trade(itemId: string, kind: CartKind) {
    open("sell");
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

  return (
    <main className={`home store-page pos-page${tab === "sell" ? " is-selling" : ""}`}>
      <div className="session-header">
        <Link href="/" className="btn-link">
          ← رجوع
        </Link>
        <h1 className="section-title">المتجر</h1>
      </div>
      <nav className="pos-tabs" role="tablist" aria-label="أقسام المتجر" data-tour="store-tabs">
        {TABS.map(([key, icon, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => open(key)}>
            <span aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
      </nav>
      <PosBackup accounts={data && isDemoMode() ? data.accounts : null} />

      {data && tab === "sell" && (
        <PosRegister
          data={shown}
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
            open("stock");
            setAdding(true);
          }}
        />
      )}
      {data && tab === "stock" && (
        <>
          <WarehouseSection data={shown} stock={stock} onSaved={reload} />
          <StockSection data={shown} stock={stock} clientStore={clientStore} adding={adding} onSaved={reload} onTrade={trade} onRepPrice={handleRepPrice} />
        </>
      )}
      {data && tab === "invoices" && <InvoiceSection data={shown} clients={clients} clientStore={clientStore} suppliers={suppliers} supplierStore={supplierStore} onSaved={reload} />}
      {data && tab === "accounts" && (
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
          <StoreReportsSection transactions={shown.transactions} invoices={shown.invoices} cashEntries={shown.cash} />
        </>
      )}
    </main>
  );
}
