"use client";

import { useMemo, useState } from "react";
import type { PosData } from "@/lib/posCart";
import { goodsBook } from "@/lib/repGoods";
import type { CostBook } from "@/lib/storeCost";
import { todayKey } from "@/lib/storeSave";
import type { WarehouseStock } from "@/lib/storeStore";
import { managementPanel, reportedWarehouses, warehouseHoldings, type InvoiceDues, type StorePeriod, type WarehouseHoldings } from "@/lib/warehouseReports";
import { formatAmount } from "@/lib/formatAmount";
import { currencyLabel } from "./shared";
import { PeriodChips } from "./WarehouseAccount";

const n = (amount: number) => <bdi dir="ltr">{formatAmount(amount)}</bdi>;

/** 📊 The management panel (Order 002, Dec 27 2026): all the warehouses side by side, each currency a table of its own, each
 * warehouse a row of its own; only the last line adds them. */
export function StoreAdmin({ data, stock, costs, dues, onOpen }: { data: PosData; stock: WarehouseStock; costs: CostBook; dues: InvoiceDues; onOpen: (warehouseId: string) => void }) {
  const [period, setPeriod] = useState<StorePeriod>("month");
  const today = todayKey();
  const panel = useMemo(() => managementPanel(data, period, today, costs), [data, period, today, costs]);
  const holdings = useMemo(() => {
    const goods = goodsBook(data);
    return reportedWarehouses(data).map((w) => ({ w, h: warehouseHoldings(data, w.id, stock, dues, costs, goods) }));
  }, [data, stock, dues, costs]);
  const columns: [string, keyof WarehouseHoldings & ("goods" | "cash" | "owedToUs" | "weOwe")][] = [
    ["البضاعة", "goods"],
    ["كاشه", "cash"],
    ["له ديون", "owedToUs"],
    ["عليه ديون", "weOwe"],
  ];
  const codes = [...new Set(holdings.flatMap(({ h }) => columns.flatMap(([, k]) => Object.keys(h[k]))).concat(Object.keys(dues.other.owedToUs), Object.keys(dues.other.weOwe)))];

  return (
    <section className="section" data-tour="store-panel">
      <h2 className="section-title">📈 النتائج</h2>
      <PeriodChips value={period} onChange={setPeriod} />
      {panel.currencies.length === 0 && <p className="empty-state">لا حركة في هذه المدة.</p>}
      {panel.currencies.map((c) => (
        <div key={c.code} className="wh-table">
          <h3>{currencyLabel(c.code)}</h3>
          <table>
            <thead>
              <tr>
                <th>مبيعات</th>
                <th>مشتريات</th>
                <th>عمولة ومصاريف</th>
                <th>الربح</th>
              </tr>
            </thead>
            {c.rows.map(({ warehouse, figures: f }) => (
              <tbody key={warehouse.id}>
                <tr>
                  <th colSpan={4} scope="rowgroup">
                    <button type="button" onClick={() => onOpen(warehouse.id)}>
                      🏬 {warehouse.name}
                      {warehouse.archivedAt ? " (مغلق)" : ""}
                    </button>
                  </th>
                </tr>
                <tr>
                  <td>{n(f.sales)}</td>
                  <td>{n(f.purchases)}</td>
                  <td>{n(f.commission + f.expenses)}</td>
                  <td className={f.profit < 0 ? "is-due" : "is-clear"}>{n(f.profit)}</td>
                </tr>
              </tbody>
            ))}
            {c.general > 0 && (
              <tbody>
                <tr>
                  <th colSpan={4} scope="rowgroup">
                    مصاريف عامة (بلا مخزن)
                  </th>
                </tr>
                <tr>
                  <td />
                  <td />
                  <td>{n(c.general)}</td>
                  <td className="is-due">{n(-c.general)}</td>
                </tr>
              </tbody>
            )}
            <tfoot>
              <tr>
                <th colSpan={4}>الإجمالي</th>
              </tr>
              <tr>
                <td>{n(c.total.sales)}</td>
                <td>{n(c.total.purchases)}</td>
                <td>{n(c.total.commission + c.total.expenses)}</td>
                <td className={c.total.profit < 0 ? "is-due" : "is-clear"}>{n(c.total.profit)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ))}
      <p className="pos-note">الربح = المبيعات − كلفة ما بيع − العمولة − المصاريف. المشتريات بضاعة في المخزن، لا خسارة.</p>
      {panel.unknownCost > 0 && <p className="account-card-alert">⚠️ {panel.unknownCost} مادة بيعت وكلفتها غير معروفة - الربح أكبر من الحقيقي بقدرها.</p>}

      <h2 className="section-title">🏬 ما في كل مخزن الآن</h2>
      {codes.length === 0 && <p className="empty-state">لا شيء بعد.</p>}
      {codes.map((code) => {
        const rows = holdings.filter(({ h }) => columns.some(([, k]) => h[k][code]));
        const other = [0, 0, dues.other.owedToUs[code] ?? 0, dues.other.weOwe[code] ?? 0];
        return (
          <div key={code} className="wh-table">
            <h3>{currencyLabel(code)}</h3>
            <table>
              <thead>
                <tr>
                  {columns.map(([label]) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              {rows.map(({ w, h }) => (
                <tbody key={w.id}>
                  <tr>
                    <th colSpan={4} scope="rowgroup">
                      <button type="button" onClick={() => onOpen(w.id)}>
                        🏬 {w.name}
                      </button>
                    </th>
                  </tr>
                  <tr>
                    {columns.map(([label, k]) => (
                      <td key={label}>{n(h[k][code] ?? 0)}</td>
                    ))}
                  </tr>
                </tbody>
              ))}
              {(other[2]! > 0 || other[3]! > 0) && (
                <tbody>
                  <tr>
                    <th colSpan={4} scope="rowgroup">
                      أرصدة كُتبت بلا فاتورة
                    </th>
                  </tr>
                  <tr>
                    {other.map((v, i) => (
                      <td key={i}>{v ? n(v) : null}</td>
                    ))}
                  </tr>
                </tbody>
              )}
              <tfoot>
                <tr>
                  <th colSpan={4}>الإجمالي</th>
                </tr>
                <tr>
                  {columns.map(([label, k], i) => (
                    <td key={label}>{n(Math.round((rows.reduce((s, { h }) => s + (h[k][code] ?? 0), 0) + other[i]!) * 100) / 100)}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        );
      })}
      <p className="pos-note">«كاشه»: ما قبضه المخزن ناقص ما دفعه من الكاش. نقود المبيعات التي عند المندوب في حسابه.</p>
    </section>
  );
}
