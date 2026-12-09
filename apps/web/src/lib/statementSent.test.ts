import { describe, expect, it } from "vitest";
import { operationsSinceSent, parseStatementSent, seedStatementSent, unsentAccountIds } from "./statementSent";
import type { LedgerByAccount } from "./ledgerStore";

const entry = (createdAt: string) => ({ createdAt }) as unknown as LedgerByAccount[string][number];

describe("the unsent statements box (lib/statementSent.ts)", () => {
  const ledger: LedgerByAccount = {
    a: [entry("2026-12-08T10:00:00Z")],
    b: [entry("2026-12-08T10:00:00Z"), entry("2026-12-09T09:00:00Z")],
    c: [],
  };

  it("a device is unsent when an operation came after its last statement", () => {
    const marks = { a: "2026-12-08T11:00:00Z", b: "2026-12-08T11:00:00Z" };
    expect([...unsentAccountIds(ledger, marks, ["a", "b", "c"])]).toEqual(["b"]);
  });

  it("a device never sent is unsent, but an empty device is never listed", () => {
    expect([...unsentAccountIds(ledger, {}, ["a", "b", "c"])]).toEqual(["a", "b"]);
  });

  it("the first use seeds today's devices as sent, so the box starts empty", () => {
    const seeded = seedStatementSent(ledger, {}, "2026-12-09T12:00:00Z");
    expect(seeded).toEqual({ a: "2026-12-09T12:00:00Z", b: "2026-12-09T12:00:00Z" });
    expect([...unsentAccountIds(ledger, seeded, ["a", "b", "c"])]).toEqual([]);
    // an operation after the seeding shows up again
    const later = { ...ledger, a: [...ledger.a, entry("2026-12-09T13:00:00Z")] };
    expect([...unsentAccountIds(later, seeded, ["a", "b"])]).toEqual(["a"]);
  });

  it("a broken or foreign value is read as no marks", () => {
    expect(parseStatementSent(null)).toEqual({});
    expect(parseStatementSent("not json")).toEqual({});
    expect(parseStatementSent('["x"]')).toEqual({});
    expect(parseStatementSent('{"a":"2026-12-09T10:00:00Z","b":5,"c":"nope"}')).toEqual({ a: "2026-12-09T10:00:00Z" });
  });
});

describe("operationsSinceSent", () => {
  const entries = [{ createdAt: "2026-12-01T10:00:00.000Z" }, { createdAt: "2026-12-05T10:00:00.000Z" }, { createdAt: "2026-12-06T10:00:00.000Z" }];
  it("counts all when never sent, and only the newer ones after a mark", () => {
    expect(operationsSinceSent(entries, undefined)).toBe(3);
    expect(operationsSinceSent(entries, "2026-12-05T10:00:00.000Z")).toBe(1);
    expect(operationsSinceSent(entries, "2026-12-07T00:00:00.000Z")).toBe(0);
  });
});
