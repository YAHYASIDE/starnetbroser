"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { ClientStore } from "@/lib/clientStore";
import { computeClientStoreBalance, computeSupplierStoreBalance } from "@/lib/invoiceStore";
import type { PartyAdjustment } from "@/lib/partyBalanceStore";
import type { PosData } from "@/lib/posCart";
import { repPageHref } from "@/lib/repCards";
import type { SupplierStore } from "@/lib/supplierStore";
import { Money } from "./shared";

/** 📒 Who owes the store and whom it owes - the same balances as in «الزبائن» / «الموردون», each currency alone - and
 * the reps with a warehouse, whose account is the one in «المندوبين». */
export function StoreDebts({ data, clientStore, supplierStore, adjustments }: { data: PosData; clientStore: ClientStore; supplierStore: SupplierStore; adjustments: PartyAdjustment[] }) {
  const rows = useMemo(() => {
    const collect = (names: Record<string, { name: string }>, ids: Set<string>, balance: (id: string) => Record<string, number>) =>
      [...ids]
        .filter((id) => names[id])
        .map((id) => ({ id, name: names[id]!.name, owed: Object.entries(balance(id)).filter(([, n]) => Math.abs(n) > 0.005) }))
        .filter((r) => r.owed.length > 0)
        .sort((a, b) => Math.max(...b.owed.map(([, n]) => n)) - Math.max(...a.owed.map(([, n]) => n)));
    const clientIds = new Set(data.invoices.flatMap((i) => (i.kind === "sale" && i.clientId ? [i.clientId] : [])));
    const supplierIds = new Set(data.invoices.flatMap((i) => (i.kind === "purchase" && i.supplierId ? [i.supplierId] : [])));
    return {
      clients: collect(clientStore, clientIds, (id) => computeClientStoreBalance(data.invoices, id, adjustments)),
      suppliers: collect(supplierStore, supplierIds, (id) => computeSupplierStoreBalance(data.invoices, id, adjustments)),
    };
  }, [data.invoices, clientStore, supplierStore, adjustments]);
  const reps = useMemo(() => {
    const ids = new Set([...Object.values(data.warehouses).flatMap((w) => (w.repId && !w.archivedAt ? [w.repId] : [])), ...data.invoices.flatMap((i) => (i.repShare && i.representativeId ? [i.representativeId] : []))]);
    return [...ids].flatMap((id) => (data.reps[id] ? [data.reps[id]!] : []));
  }, [data.warehouses, data.invoices, data.reps]);

  const group = (title: string, list: typeof rows.clients, empty: string, mine: string, theirs: string) => (
    <details className="pos-debts" open={list.length > 0 && list.length <= 8}>
      <summary>
        {title} <b>{list.length}</b>
      </summary>
      {list.length === 0 && <p className="empty-state">{empty}</p>}
      <ul>
        {list.slice(0, 100).map((r) => (
          <li key={r.id}>
            <strong>{r.name}</strong>
            <span>
              {r.owed.map(([code, n]) => (
                <span key={code} className={n > 0 ? "is-due" : "is-clear"}>
                  {n > 0 ? mine : theirs} <Money amount={Math.abs(n)} code={code} />
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );

  return (
    <section className="section">
      <div className="store-items-header">
        <h2 className="section-title">📒 ديون المتجر</h2>
        <Link href="/clients" className="text-action">
          الزبائن والموردون ←
        </Link>
      </div>
      {group("👤 الزبائن", rows.clients, "لا ديون على الزبائن.", "عليه", "له")}
      {group("🏭 الموردون", rows.suppliers, "لا ديون للموردين.", "له علينا", "لنا عنده")}
      {reps.length > 0 && (
        <div className="pos-actions">
          {reps.map((r) => (
            <Link key={r.id} href={`/representatives${repPageHref(r.id)}`} className="text-action">
              🤝 حساب {r.name}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
