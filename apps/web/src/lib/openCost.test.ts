// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { loadLiveAccountIds } from "./demoAccountStore";
import { loadOpRatings, saveOpRatings, EMPTY_OP_RATINGS } from "./repOpRatings";
import { ensureStatementSent } from "./statementSent";

// Fake data only.
const dev = (id: string, extra: Partial<StarlinkAccountSummary> = {}) => ({ id, name: id, ...extra }) as StarlinkAccountSummary;

describe("🎨 what opening the app (and the background rounds) read, kept cheap", () => {
  beforeEach(() => window.localStorage.clear());

  it("the devices' ids come without parsing the devices' text again until it changes", () => {
    window.localStorage.setItem("starnet_demo_accounts_v1", JSON.stringify([dev("a"), dev("b", { deletedAt: "2026-12-01T00:00:00Z" }), dev("c")]));
    const parse = vi.spyOn(JSON, "parse");
    expect(loadLiveAccountIds([])).toEqual(["a", "c"]);
    const first = parse.mock.calls.length;
    expect(loadLiveAccountIds([])).toEqual(["a", "c"]);
    expect(parse.mock.calls.length).toBe(first); // the second call parsed nothing
    window.localStorage.setItem("starnet_demo_accounts_v1", JSON.stringify([dev("a")]));
    expect(loadLiveAccountIds([])).toEqual(["a"]);
    parse.mockRestore();
  });

  it("the ids list is a copy: changing it does not change the next answer", () => {
    window.localStorage.setItem("starnet_demo_accounts_v1", JSON.stringify([dev("a")]));
    loadLiveAccountIds([]).push("zzz");
    expect(loadLiveAccountIds([])).toEqual(["a"]);
  });

  it("the rep ratings (up to 3 MB) are parsed once per change, not once per read", () => {
    const sent: Record<string, unknown> = {};
    for (let i = 0; i < 50; i++) sent[`t${i}`] = { token: `t${i}`, repId: "r1", opId: `l:${i}`, account: "demo", text: "x".repeat(500), at: i };
    window.localStorage.setItem("starnet_rep_op_ratings_v1", JSON.stringify({ sent, ratings: {} }));
    const parse = vi.spyOn(JSON, "parse");
    const a = loadOpRatings();
    const afterFirst = parse.mock.calls.length;
    const b = loadOpRatings();
    expect(parse.mock.calls.length).toBe(afterFirst);
    expect(b).toBe(a);
    saveOpRatings({ ...EMPTY_OP_RATINGS, sent: {}, ratings: {} });
    expect(Object.keys(loadOpRatings().sent)).toEqual([]);
    parse.mockRestore();
  });

  it("the statement marks read the ledger only when there is something to seed", () => {
    const ledger = vi.fn(() => ({}));
    window.localStorage.setItem("starnet_statement_sent_v1", JSON.stringify({ a: "2026-12-09T12:00:00Z" }));
    expect(ensureStatementSent(ledger, "2026-12-13T10:00:00Z")).toEqual({ a: "2026-12-09T12:00:00Z" });
    expect(ledger).not.toHaveBeenCalled();
    window.localStorage.clear();
    ensureStatementSent(ledger, "2026-12-13T10:00:00Z");
    expect(ledger).toHaveBeenCalledTimes(1);
  });
});
