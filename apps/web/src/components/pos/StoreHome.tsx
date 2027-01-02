"use client";

import { useMemo, useState } from "react";
import { formatAmount } from "@/lib/formatAmount";
import type { PosData } from "@/lib/posCart";
import type { GoodsBook } from "@/lib/repGoods";
import type { RepStoreAccount } from "@/lib/repStoreAccount";
import type { Representative } from "@/lib/repStore";
import type { CostBook } from "@/lib/storeCost";
import { todayKey } from "@/lib/storeSave";
import type { WarehouseStock } from "@/lib/storeStore";
import { warehouseHoldings, warehouseResult, type InvoiceDues } from "@/lib/warehouseReports";
import { closedWithGoods, listWarehouses, loadWarehouses, reopenWarehouse, saveWarehouses, warehouseName, type Warehouse } from "@/lib/warehouseStore";
import { PartySheet } from "../AccountsSection";
import { StoreBalance } from "../RepStoreSheet";
import { Amounts } from "./shared";
import { WarehouseForm } from "./WarehouseForm";

interface Props {
  data: PosData;
  stock: WarehouseStock;
  costs: CostBook;
  dues: InvoiceDues;
  goods: GoodsBook;
  /** 🤝 The reps who have anything in the store, each with their account in it. */
  repAccounts: { rep: Representative; account: RepStoreAccount }[];
  onRep: (repId: string) => void;
  onOpen: (warehouseId: string, tab?: "sell" | "account") => void;
  onTransfers: () => void;
  onAdmin: () => void;
  onSaved: () => void;
}

/** What a warehouse is tied to, in one line: its rep, their share, and where its money goes. */
export function warehouseTies(w: Warehouse, data: PosData): string {
  if (!w.repId) return "لنا · نقوده في الكاش";
  const rep = data.reps[w.repId];
  if (!rep) return "⚠️ مندوبه محذوف";
  const share = w.commissionMode === "amount" ? `${formatAmount(w.commissionValue ?? 0)} لكل بيعة` : `${formatAmount(w.commissionMode === "percent" ? w.commissionValue ?? 0 : rep.commissionPercent ?? 0)}% من الربح`;
  return `🤝 ${rep.name} · ${share} · ${w.money === "owner" ? "نقوده في الكاش" : "نقوده عنده"}`;
}

/** 🏬 The store's first page (Order 002, Dec 27 2026): every warehouse a card of its own; the transfers and the management
 * panel apart from them. */
export function StoreHome({ data, stock, costs, dues, goods, repAccounts, onRep, onOpen, onTransfers, onAdmin, onSaved }: Props) {
  const [adding, setAdding] = useState(false);
  const today = todayKey();
  const cards = useMemo(
    () => listWarehouses(data.warehouses).map((w) => ({ w, holds: warehouseHoldings(data, w.id, stock, dues, costs, goods), month: warehouseResult(data, w.id, "month", today, costs) })),
    [data, stock, dues, costs, goods, today],
  );
  // ⚠️ two phones sold the same goods while one was offline: nothing can refuse it, so it is said plainly
  const below = useMemo(
    () => Object.entries(stock).flatMap(([itemId, row]) => Object.entries(row).filter(([, q]) => q < 0).map(([w, q]) => `${data.items[itemId]?.name ?? "مادة"} في ${warehouseName(data.warehouses, w)}: ${q}`)),
    [stock, data.items, data.warehouses],
  );
  const pick = (r: (typeof cards)[number]["month"], key: "sales" | "profit") => Object.fromEntries(Object.entries(r.byCurrency).filter(([, f]) => f[key] !== 0).map(([code, f]) => [code, f[key]]));

  return (
    <>
      {below.length > 0 && <p className="account-card-alert">⚠️ مخزون أقل من صفر: {below.join("، ")}. سجّل الشراء الناقص أو ألغِ البيع المكرر.</p>}
      <ul className="wh-cards" data-tour="store-warehouses">
        {cards.map(({ w, holds, month }) => (
          <li key={w.id} className="wh-card">
            <button type="button" className="wh-card-open" onClick={() => onOpen(w.id)}>
              <strong>🏬 {w.name}</strong>
              <small>{warehouseTies(w, data)}</small>
              <dl>
                <div>
                  <dt>في المخزن</dt>
                  <dd>
                    <bdi dir="ltr">{formatAmount(holds.pieces)}</bdi> قطعة
                  </dd>
                </div>
                <div>
                  <dt>مبيعات الشهر</dt>
                  <dd>
                    <Amounts values={pick(month, "sales")} />
                  </dd>
                </div>
                <div>
                  <dt>ربح الشهر</dt>
                  <dd>
                    <Amounts values={pick(month, "profit")} signed />
                  </dd>
                </div>
              </dl>
              {w.repId && holds.pieces > 0 && (
                <p className="wh-on-rep">
                  🤝 على {data.reps[w.repId]?.name ?? "المندوب"} ثمن البضاعة: <Amounts values={holds.goods} inline />
                </p>
              )}
            </button>
            <div className="wh-card-actions">
              <button type="button" className="dialog-primary" onClick={() => onOpen(w.id, "sell")}>
                🛒 بيع وشراء
              </button>
              <button type="button" className="dialog-secondary" onClick={() => onOpen(w.id, "account")}>
                📊 حسابه
              </button>
            </div>
          </li>
        ))}
        {closedWithGoods(data.warehouses, stock).map((w) => (
          <li key={w.id} className="wh-card is-closed">
            <strong>🔒 {w.name}</strong>
            <small>مغلق وعادت إليه بضاعة</small>
            <button
              type="button"
              className="dialog-secondary"
              onClick={() => {
                saveWarehouses(reopenWarehouse(loadWarehouses(), w.id));
                onSaved();
              }}
            >
              افتحه
            </button>
          </li>
        ))}
      </ul>
      {repAccounts.length > 0 && (
        <section className="wh-reps" data-tour="store-reps">
          <h2 className="section-title">🤝 حسابات المندوبين في المتجر</h2>
          <ul>
            {repAccounts.map(({ rep, account }) => (
              <li key={rep.id}>
                <button type="button" onClick={() => onRep(rep.id)}>
                  <span>
                    <strong>{rep.name}</strong>
                    <small>
                      بضاعة عنده <bdi dir="ltr">{formatAmount(account.goods.pieces)}</bdi> قطعة
                      {Object.keys(account.toHand).length > 0 && (
                        <>
                          {" · نقود عنده "}
                          <Amounts values={account.toHand} inline />
                        </>
                      )}
                    </small>
                  </span>
                  <StoreBalance values={account.balance} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="wh-links">
        <button type="button" className="pos-row-btn" onClick={() => setAdding(true)}>
          <span>＋ مخزن جديد</span>
          <strong>لنا أو لمندوب</strong>
        </button>
        <button type="button" className="pos-row-btn" data-tour="store-transfers" onClick={onTransfers}>
          <span>🔁 النقل بين المخازن</span>
          <strong>{data.transfers.length > 0 ? `${data.transfers.length} عملية` : "لا نقل بعد"}</strong>
          <i aria-hidden="true">◀</i>
        </button>
        <button type="button" className="pos-row-btn is-admin" data-tour="store-admin" onClick={onAdmin}>
          <span>📊 لوحة الإدارة</span>
          <strong>كل المخازن معًا</strong>
          <i aria-hidden="true">◀</i>
        </button>
      </div>
      {adding && (
        <PartySheet title="🏬 مخزن جديد" onClose={() => setAdding(false)}>
          <WarehouseForm
            data={data}
            onDone={() => {
              setAdding(false);
              onSaved();
            }}
          />
        </PartySheet>
      )}
    </>
  );
}
