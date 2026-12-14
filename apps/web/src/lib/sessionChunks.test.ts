import { describe, expect, it } from "vitest";
import { chunkIds, exportInChunks } from "./sessionChunks";

describe("🍰 the sessions export in chunks", () => {
  it("cuts the ids into chunks of the size, keeping the order", () => {
    expect(chunkIds(["a", "b", "c", "d", "e"], 2)).toEqual([["a", "b"], ["c", "d"], ["e"]]);
    expect(chunkIds([], 2)).toEqual([]);
  });

  it("a short list is one call with no pause", async () => {
    const calls: string[][] = [];
    let pauses = 0;
    const r = await exportInChunks(["a", "b"], async (c) => (calls.push(c), Object.fromEntries(c.map((id) => [id, id.toUpperCase()]))), async () => void (pauses += 1), 5);
    expect(calls).toEqual([["a", "b"]]);
    expect(pauses).toBe(0);
    expect(r).toEqual({ a: "A", b: "B" });
  });

  it("943 devices come in ~24 calls of at most 40, the same sessions, a pause between calls", async () => {
    const ids = Array.from({ length: 943 }, (_, i) => `d${i}`);
    let biggest = 0;
    let calls = 0;
    let pauses = 0;
    const r = await exportInChunks(
      ids,
      async (c) => {
        calls += 1;
        biggest = Math.max(biggest, c.length);
        return Object.fromEntries(c.map((id) => [id, { c: id }]));
      },
      async () => void (pauses += 1),
    );
    expect(Object.keys(r)).toHaveLength(943);
    expect(biggest).toBe(40);
    expect(calls).toBe(24);
    expect(pauses).toBe(23);
  });

  it("a chunk that fails is an empty answer for its devices only when the caller says so - here it just propagates", async () => {
    await expect(exportInChunks(["a", "b", "c"], async (c) => { if (c[0] === "c") throw new Error("x"); return {}; }, async () => undefined, 2)).rejects.toThrow("x");
  });
});

describe("🍰 the progress of the export (his Dec 14 2026: «تجهيز الجلسات… 0%» must advance)", () => {
  it("tells how many devices are done after each call, ending at the total", async () => {
    const ids = Array.from({ length: 95 }, (_, i) => `d${i}`);
    const seen: [number, number][] = [];
    await exportInChunks(ids, async (c) => Object.fromEntries(c.map((id) => [id, 1])), async () => undefined, 40, (done, total) => seen.push([done, total]));
    expect(seen).toEqual([[40, 95], [80, 95], [95, 95]]);
  });

  it("a short list reports once, complete", async () => {
    const seen: [number, number][] = [];
    await exportInChunks(["a", "b"], async () => ({}), async () => undefined, 40, (done, total) => seen.push([done, total]));
    expect(seen).toEqual([[2, 2]]);
  });
});
