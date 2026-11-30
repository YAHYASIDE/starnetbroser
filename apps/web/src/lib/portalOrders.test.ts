import { describe, expect, it } from "vitest";
import { checkOrder } from "./portalOrders";
import type { PortalRequest } from "../../public/c/portal.js";

const items = {
  a: { id: "a", name: "كابل", defaultSalePrice: 500, defaultSaleCurrencyCode: "MRU" },
  b: { id: "b", name: "راوتر", defaultSalePrice: 20, defaultSaleCurrencyCode: "USD" },
};
const req = (over: Partial<PortalRequest> = {}): PortalRequest => ({
  kind: "order", name: "x", phone: "22200000", items: [{ i: "a", n: "كابل", q: 2, p: 500 }], currency: "MRU", total: 1000, method: "bankily", ref: "ABC12345", ...over,
});
const no = () => false;

describe("checkOrder", () => {
  it("re-prices from the store and accepts a clean order", () => {
    const c = checkOrder(req(), items, { a: 5 }, no, [], []);
    expect(c.problems).toEqual([]);
    expect(c.total).toBe(1000);
    expect(c.currencyCode).toBe("MRU");
    expect(c.refProblem).toBeNull();
  });
  it("never trusts the customer's price", () => {
    const c = checkOrder(req({ items: [{ i: "a", n: "كابل", q: 1, p: 1 }], total: 1 }), items, { a: 5 }, no, [], []);
    expect(c.total).toBe(500);
    expect(c.notes.length).toBeGreaterThan(0);
  });
  it("blocks missing items, low stock and mixed currencies", () => {
    expect(checkOrder(req({ items: [{ i: "zzz", n: "ش", q: 1, p: 1 }] }), items, {}, no, [], []).problems.length).toBe(1);
    expect(checkOrder(req(), items, { a: 1 }, no, [], []).problems.length).toBe(1);
    expect(checkOrder(req({ items: [{ i: "a", n: "كابل", q: 1, p: 500 }, { i: "b", n: "راوتر", q: 1, p: 20 }] }), items, { a: 5, b: 5 }, no, [], []).problems).toContain("الطلب فيه عملتان مختلفتان");
  });
  it("flags a transfer number already used or waiting in another order", () => {
    const used = [{ key: "bankily|ABC12345", method: "bankily", ref: "ABC12345", at: "2026-11-01", who: "س" }];
    expect(checkOrder(req(), items, { a: 5 }, no, used as never, []).refProblem).toBeTruthy();
    expect(checkOrder(req(), items, { a: 5 }, no, [], [{ id: "other", method: "bankily", ref: "abc12345" }]).refProblem).toBeTruthy();
    expect(checkOrder(req(), items, { a: 5 }, no, [], [{ id: "me", method: "bankily", ref: "abc12345" }], "me").refProblem).toBeNull();
  });
});

import { cleanRequest } from "../../public/c/portal.js";
describe("cleanRequest (order)", () => {
  const base = { kind: "order", name: "أحمد", phone: "22233344", items: [{ i: "a", n: "كابل", q: 2, p: 500 }], currency: "MRU", total: 1000, method: "bankily", ref: "TX123456" };
  it("keeps a valid order", () => {
    expect(cleanRequest(base)).toMatchObject({ kind: "order", method: "bankily", ref: "TX123456", total: 1000, proof: "" });
  });
  it("rejects a bad method, an empty cart, a missing ref or phone", () => {
    expect(cleanRequest({ ...base, method: "paypal" })).toBeNull();
    expect(cleanRequest({ ...base, items: [] })).toBeNull();
    expect(cleanRequest({ ...base, ref: "" })).toBeNull();
    expect(cleanRequest({ ...base, phone: "12" })).toBeNull();
  });
  it("drops a proof that is not an image or is too big", () => {
    expect(cleanRequest({ ...base, proof: "http://x" })?.proof).toBe("");
    expect(cleanRequest({ ...base, proof: "data:image/jpeg;base64," + "A".repeat(700000) })?.proof).toBe("");
    expect(cleanRequest({ ...base, proof: "data:image/jpeg;base64,AAAA" })?.proof).toBe("data:image/jpeg;base64,AAAA");
  });
});
