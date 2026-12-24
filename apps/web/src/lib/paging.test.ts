import { describe, expect, it } from "vitest";
import { pageCountFor } from "./paging";

const items = Array.from({ length: 100 }, (_, i) => ({ id: `d${i}` }));
const idOf = (x: { id: string }) => x.id;

describe("pageCountFor", () => {
  it("starts at one page and keeps what was shown for the same list", () => {
    expect(pageCountFor({ key: "a", count: 40 }, "a", 40, items, idOf)).toBe(40);
    expect(pageCountFor({ key: "a", count: 80 }, "a", 40, items, idOf)).toBe(80);
    expect(pageCountFor({ key: "a", count: 200 }, "a", 40, items, idOf)).toBe(100);
  });
  it("a new search or filter starts again at one page", () => {
    expect(pageCountFor({ key: "a", count: 80 }, "b", 40, items, idOf)).toBe(40);
  });
  it("grows until a picked item is built", () => {
    expect(pageCountFor({ key: "a", count: 40 }, "a", 40, items, idOf, "d57")).toBe(80);
    expect(pageCountFor({ key: "a", count: 40 }, "a", 40, items, idOf, "d3")).toBe(40);
    expect(pageCountFor({ key: "a", count: 40 }, "a", 40, items, idOf, "missing")).toBe(40);
  });
});
