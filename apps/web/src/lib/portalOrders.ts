/**
 * 🛍️ Orders from the customers' page (his Nov 30 2026 «ويشتري منها الزبون… ويضيف صورة دفع… وميزة عدم تكرار رقم دفعة»): pure checks
 * run in his app before he accepts. The customer's prices are never trusted - every line is re-priced from his own store; the
 * transfer number is checked against the used ones and the other waiting orders (paymentRefs.ts). Tested in portalOrders.test.ts.
 */

import type { PortalRequest } from "../../public/c/portal.js";
import { methodLabel, refProblem, type UsedRef } from "./paymentRefs";

interface ItemLike {
  id: string;
  name: string;
  defaultSalePrice?: number;
  defaultSaleCurrencyCode?: string;
  isStarlinkDevice?: boolean;
}

export interface OrderLine {
  itemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  /** A Starlink device: its KIT is added by hand on the invoice. */
  device: boolean;
}

export interface OrderCheck {
  lines: OrderLine[];
  currencyCode: string;
  total: number;
  /** Stops «➕ أضف» (an item gone, not enough stock, mixed currency). */
  problems: string[];
  /** Only a warning: a price differs from what the customer saw. */
  notes: string[];
  /** The transfer-number problem, if any (duplicate / too short). */
  refProblem: string | null;
}

export function checkOrder(
  req: PortalRequest,
  items: Record<string, ItemLike>,
  stock: Record<string, number>,
  isDevice: (item: ItemLike) => boolean,
  used: UsedRef[],
  pending: { id: string; method: string; ref: string }[],
  selfId?: string,
): OrderCheck {
  const problems: string[] = [];
  const notes: string[] = [];
  const lines: OrderLine[] = [];
  let currencyCode = "";
  for (const it of req.items ?? []) {
    const item = items[it.i];
    if (!item || !((item.defaultSalePrice ?? 0) > 0) || !item.defaultSaleCurrencyCode) {
      problems.push(`«${it.n}» لم يعد معروضًا للبيع`);
      continue;
    }
    if ((stock[item.id] ?? 0) < it.q) problems.push(`«${item.name}»: المتوفر ${Math.max(0, Math.floor(stock[item.id] ?? 0))} فقط والمطلوب ${it.q}`);
    if (currencyCode && currencyCode !== item.defaultSaleCurrencyCode) problems.push("الطلب فيه عملتان مختلفتان");
    currencyCode = currencyCode || item.defaultSaleCurrencyCode;
    if (item.defaultSalePrice !== it.p) notes.push(`«${item.name}»: السعر الآن ${item.defaultSalePrice} (رآه الزبون ${it.p})`);
    lines.push({ itemId: item.id, name: item.name, quantity: it.q, unitPrice: item.defaultSalePrice!, device: isDevice(item) });
  }
  const total = lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0);
  if (req.total !== undefined && lines.length && Math.abs(total - req.total) > 0.0001) notes.push(`المجموع عندك ${total} والزبون رأى ${req.total}`);
  return {
    lines,
    currencyCode,
    total,
    problems,
    notes,
    refProblem: refProblem(used, pending, req.method ?? "", req.ref ?? "", selfId),
  };
}

/** The lines of an order in his sheet. */
export function orderLines(req: PortalRequest): string[] {
  const money = `${req.total ?? ""} ${req.currency ?? ""}`.trim();
  return [
    `👤 ${req.name}${req.phone ? ` · ${req.phone}` : ""}`,
    ...(req.items ?? []).map((it) => `🛍️ ${it.n} × ${it.q}`),
    `💰 ${money}`,
    `💳 ${methodLabel(req.method ?? "")} · رقم العملية: ${req.ref ?? ""}`,
    ...(req.proof ? ["🧾 صورة الدفع مرفقة"] : []),
  ];
}
