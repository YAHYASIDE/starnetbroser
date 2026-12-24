import { describe, expect, it } from "vitest";
import { findDuplicateOps, opDuplicateMarks, opSignature } from "./repDuplicateOps";
import type { RepStatementRow } from "./repStore";

const settlement = (id: string, at: string, over: object = {}): RepStatementRow =>
  ({ type: "settlement", id, date: "2026-11-28", createdAt: at, settlement: { id, representativeId: "r", kind: "debit", amount: 14000, currencyCode: "SIFA", date: "2026-11-28", ...over } }) as unknown as RepStatementRow;
const customer = (id: string, at: string, over: object = {}): RepStatementRow =>
  ({ type: "customer", id, date: "2026-11-28", createdAt: at, op: { entryId: id, accountId: "a1", date: "2026-11-28", at, amount: 14000, currency: "SIFA", byRep: false, ...over } }) as unknown as RepStatementRow;
const device = (id: string, at: string, over: object = {}): RepStatementRow =>
  ({ type: "device", id, date: "2026-11-28", createdAt: at, row: { accountId: "a1", entry: { id, kind: "debit", amount: 5000, currency: "MRU", date: "2026-11-28" }, ...over } }) as unknown as RepStatementRow;

describe("🔁 the same operation twice on a rep's account (his Nov 29 2026)", () => {
  it("rows that agree on everything but the id are one group, the others stay out", () => {
    const rows = [
      settlement("s1", "2026-11-28T10:05:00Z"),
      settlement("s2", "2026-11-28T10:02:00Z"),
      settlement("s3", "2026-11-28T10:03:00Z", { amount: 15000 }),
      settlement("s4", "2026-11-28T10:03:00Z", { note: "تلفون" }),
      customer("c1", "2026-11-28T11:00:00Z"),
      customer("c2", "2026-11-28T11:01:00Z"),
      customer("c3", "2026-11-28T11:01:00Z", { accountId: "a2" }),
      device("d1", "2026-11-28T12:00:00Z"),
      device("d2", "2026-11-28T12:00:30Z"),
      device("d3", "2026-11-28T12:00:30Z", { accountId: "a9" }),
      { type: "deleted", id: "x1", date: "2026-11-28", createdAt: "2026-11-28T09:00:00Z" } as unknown as RepStatementRow,
      { type: "deleted", id: "x2", date: "2026-11-28", createdAt: "2026-11-28T09:00:00Z" } as unknown as RepStatementRow,
    ];
    const groups = findDuplicateOps(rows);
    expect(groups.map((g) => g.rows.map((r) => r.id).sort()).sort()).toEqual([["c1", "c2"], ["d1", "d2"], ["s1", "s2"]]);
    // the oldest recorded first inside a group
    expect(groups.find((g) => g.rows[0]!.id === "s2")?.rows.map((r) => r.id)).toEqual(["s2", "s1"]);
    expect(opSignature(rows[10]!)).toBeNull();
  });

  it("the marks say how many and when they were recorded", () => {
    const groups = findDuplicateOps([settlement("s1", "2026-11-28T10:05:00"), settlement("s2", "2026-11-28T10:02:00")]);
    const marks = opDuplicateMarks(groups);
    expect(marks.get("s1")).toBe("🔁 تتكرر ×2 · نفس المبلغ واليوم · سُجلت 10:02 و 10:05");
    expect(marks.get("s2")).toBe(marks.get("s1"));
    expect(marks.size).toBe(2);
  });

  it("no duplicates, no marks", () => {
    expect(findDuplicateOps([settlement("s1", "a"), customer("c1", "b")])).toEqual([]);
  });
});
