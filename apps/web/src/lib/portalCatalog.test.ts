import { describe, expect, it } from "vitest";
import { buildCatalog, catalogFingerprint, CATALOG_MAX_CHARS, CATALOG_MAX_ITEMS } from "./portalCatalog";

const item = (id: string, name: string, price: number | undefined, extra: object = {}) => ({ id, name, unit: "قطعة", defaultSalePrice: price, defaultSaleCurrencyCode: price ? "MRU" : undefined, ...extra });
const label = (c: string) => (c === "MRU" ? "أوقية" : c);
const ways = { bankily: { account: "22227268" } };

describe("🛍️ the shop's catalog (his Nov 30 2026)", () => {
  it("only what has a price and is in stock; the stock is never the exact number; the payment ways come along", () => {
    const cat = buildCatalog(
      [item("a", "راوتر", 5000), item("b", "كابل", undefined), item("c", "حامل", 800), item("d", "جهاز ستارلينك", 90000, { isStarlinkDevice: true })],
      { a: 3, b: 5, c: 0, d: 250 },
      ways,
      label,
      (it) => Boolean((it as { isStarlinkDevice?: boolean }).isStarlinkDevice),
      "2026-11-30T10:00:00.000Z",
    );
    expect(cat.items.map((x) => x.i).sort()).toEqual(["a", "d"]);
    expect(cat.items.map((x) => x.n).sort()).toEqual(["جهاز ستارلينك", "راوتر"].sort());
    expect(cat.items.find((x) => x.i === "d")).toMatchObject({ s: 99, d: 1 });
    expect(cat.items.find((x) => x.i === "a")).toMatchObject({ s: 3, p: 5000, c: "MRU" });
    expect(cat.cur).toEqual({ MRU: "أوقية" });
    expect(cat.pay.map((p) => p.id)).toEqual(["bankily"]);
  });

  it("at most 60 items, and the photos of the last go first when it is too big", () => {
    const many = Array.from({ length: 80 }, (_, i) => item(`i${i}`, `منتج ${String(i).padStart(2, "0")}`, 100, { imageDataUrl: `data:image/jpeg;base64,${"A".repeat(30_000)}` }));
    const stock = Object.fromEntries(many.map((m) => [m.id, 5]));
    const cat = buildCatalog(many, stock, {}, label, () => false, "t");
    expect(cat.items).toHaveLength(CATALOG_MAX_ITEMS);
    expect(JSON.stringify(cat).length).toBeLessThanOrEqual(CATALOG_MAX_CHARS);
    expect(cat.items[0]!.img).toBeDefined();
    expect(cat.items[CATALOG_MAX_ITEMS - 1]!.img).toBeUndefined();
  });

  it("the same catalog has the same fingerprint, whatever the time", () => {
    const a = buildCatalog([item("a", "راوتر", 5000)], { a: 3 }, ways, label, () => false, "t1");
    const b = buildCatalog([item("a", "راوتر", 5000)], { a: 3 }, ways, label, () => false, "t2");
    const c = buildCatalog([item("a", "راوتر", 5100)], { a: 3 }, ways, label, () => false, "t1");
    expect(catalogFingerprint(a)).toBe(catalogFingerprint(b));
    expect(catalogFingerprint(a)).not.toBe(catalogFingerprint(c));
  });
});
