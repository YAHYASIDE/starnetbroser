/**
 * 🛍️ The shop on the customers' page (his Nov 30 2026 «أبيع منتجات تعرض ويشتري منها الزبون، والمنتجات مربوطة بالمتجر في التطبيق»): the
 * products of the app's store that have a sale price and are in stock, with a small photo, published as ONE public document
 * (`portal/{space}/catalog/items`, readable by anyone with the link, written only by his phones), together with the payment ways
 * he filled in. Nothing private goes there: no cost, no stock count beyond «متوفر», no customer. Pure - tested in portalCatalog.test.ts.
 */

import type { PayWays } from "./paymentRefs";
import { payWayList } from "./paymentRefs";

export const CATALOG_MAX_ITEMS = 60;
/** The document stays well under Firestore's 1 MiB. */
export const CATALOG_MAX_CHARS = 700_000;

export interface CatalogItem {
  /** The store item's id. */
  i: string;
  n: string;
  /** The unit («قطعة»). */
  u: string;
  /** The sale price and its currency code. */
  p: number;
  c: string;
  /** How many are in stock (capped at 99 - never the exact number). */
  s: number;
  /** A Starlink device: he completes its sale by hand (a KIT per piece). */
  d?: 1;
  /** A small JPEG data URL. */
  img?: string;
}

export interface Catalog {
  at: string;
  items: CatalogItem[];
  /** currency code → its label («أوقية»). */
  cur: Record<string, string>;
  pay: { id: string; label: string; icon: string; account: string; name?: string }[];
}

interface ItemLike {
  id: string;
  name: string;
  unit: string;
  imageDataUrl?: string;
  defaultSalePrice?: number;
  defaultSaleCurrencyCode?: string;
  isStarlinkDevice?: boolean;
}

/** The items he sells: a price, a currency, and at least one in stock; cheapest-first inside the name order; at most 60. */
export function buildCatalog(
  items: ItemLike[],
  stock: Record<string, number>,
  ways: PayWays,
  labelOf: (code: string) => string,
  isDevice: (item: ItemLike) => boolean,
  now: string,
): Catalog {
  const sellable = items
    .filter((it) => (it.defaultSalePrice ?? 0) > 0 && it.defaultSaleCurrencyCode && (stock[it.id] ?? 0) > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "ar"))
    .slice(0, CATALOG_MAX_ITEMS);
  let list: CatalogItem[] = sellable.map((it) => ({
    i: it.id,
    n: it.name.trim().slice(0, 80),
    u: (it.unit || "قطعة").slice(0, 20),
    p: it.defaultSalePrice!,
    c: it.defaultSaleCurrencyCode!,
    s: Math.min(99, Math.floor(stock[it.id] ?? 0)),
    ...(isDevice(it) ? { d: 1 as const } : {}),
    ...(it.imageDataUrl && it.imageDataUrl.startsWith("data:image/") ? { img: it.imageDataUrl } : {}),
  }));
  const build = (l: CatalogItem[]): Catalog => ({
    at: now,
    items: l,
    cur: Object.fromEntries([...new Set(l.map((x) => x.c))].map((c) => [c, labelOf(c)])),
    pay: payWayList(ways),
  });
  let cat = build(list);
  // too big: the photos of the last items go first
  let keep = list.length;
  while (JSON.stringify(cat).length > CATALOG_MAX_CHARS && keep > 0) {
    keep -= 1;
    list = list.map(({ img, ...rest }, k) => (k < keep && img ? { ...rest, img } : rest));
    cat = build(list);
  }
  return cat;
}

/** Unchanged = not sent again (the time is not part of it). */
export function catalogFingerprint(c: Catalog): string {
  const { at: _at, ...rest } = c;
  let h = 0x811c9dc5;
  const text = JSON.stringify(rest);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}:${text.length}`;
}
