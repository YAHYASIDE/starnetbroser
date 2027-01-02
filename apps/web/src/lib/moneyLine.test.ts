import { describe, expect, it } from "vitest";
import type { BankSuggestion } from "./bankNotices";
import type { CardDeposit } from "./kastCards";
import { markDirty, writeCount } from "./linkDirty";
import type { AccountsBook, MoneyAccount } from "./moneyAccounts";
import { cleanLineSettings, firstPicks, LINE_MOST, lineChoices, lineRows, notInBooks, openMoves, pickKey, type OpenMove } from "./moneyLine";
import { CARD_PLACE, CASH_PLACE, type Movement } from "./moneyMovements";

const NOON = Date.parse("2026-12-30T12:00:00Z");
const SINCE = "2026-12-30T00:00:00Z";
const account = (o: Partial<MoneyAccount>): MoneyAccount => ({ id: "b", name: "بنكيلي", icon: "🟢", currencyCode: "MRU", method: "bankily", openingBalance: 1000, openingDate: "2026-12-01", createdAt: "", ...o });
const book: AccountsBook = { accounts: [account({}), account({ id: "o", name: "أورانج", icon: "🟠", currencyCode: "SIFA", method: "orange", openingBalance: 100 }), account({ id: "s", name: "سداد", method: "sedad", openingBalance: 0, balanceSet: false })], adjustments: [] };
const said = (o: Partial<BankSuggestion>): BankSuggestion => ({ id: "n1", kind: "in", app: "bankily", at: NOON, amount: 500, currencyCode: "MRU", notices: [], status: "pending", ...o });
const card = (o: Partial<CardDeposit>): CardDeposit => ({ id: "k1", kind: "spent", amountUsd: 50, sender: "", at: NOON, status: "pending", ...o });
const wrote = (o: Partial<Movement>): Movement => ({ id: "m1", kind: "collection", place: "b", direction: "in", amount: 500, currency: "MRU", date: "2026-12-30", createdAt: new Date(NOON + 60_000).toISOString(), ref: { kind: "x", id: "x" }, label: "", ...o });
const rowOf = (moves: OpenMove[], movements: Movement[] = [], id = pickKey("b", "MRU")) => lineChoices({ book, movements, moves }).find((r) => r.id === id);

describe("خط الرصيد: what the bank said", () => {
  it("in, out, a transfer between his own, the card", () => {
    const moves = openMoves([said({}), said({ id: "n2", kind: "out", amount: 200 }), said({ id: "n3", kind: "transfer", fromApp: "bankily", toApp: "sedad", amount: 30 })], [card({}), card({ id: "k2", kind: "received", amountUsd: 20 })], book);
    expect(moves.map((m) => [m.place, m.signed])).toEqual([["b", 500], ["b", -200], ["b", -30], ["s", 30], [CARD_PLACE, -50], [CARD_PLACE, 20]]);
  });
  it("money he put in the bank himself leaves الكاش", () => {
    expect(openMoves([said({ cashDeposit: true })], [], book).map((m) => [m.place, m.signed])).toEqual([["b", 500], [CASH_PLACE, -500]]);
  });
  it("a decided one, one not understood and one without an amount never move the number", () => {
    expect(openMoves([said({ status: "accepted" as BankSuggestion["status"] }), said({ kind: "unknown" as BankSuggestion["kind"] }), said({ amount: undefined })], [card({ status: "recorded" })], book)).toEqual([]);
  });
});

describe("خط الرصيد: never counted twice", () => {
  const moves = openMoves([said({})], [], book);
  it("moves the number at once, and marks it", () => {
    expect(rowOf(notInBooks(moves, [], SINCE))).toMatchObject({ value: 1500, text: "1,500", open: "+500" });
  });
  it("he wrote it by hand: the book's number only", () => {
    const books = [wrote({})];
    const row = rowOf(notInBooks(moves, books, SINCE), books)!;
    expect(row.value).toBe(1500);
    expect(row.open).toBeUndefined();
  });
  it("one written payment answers one of two equal notifications", () => {
    const two = openMoves([said({}), said({ id: "n2", at: NOON + 1000 })], [], book);
    expect(notInBooks(two, [wrote({})], SINCE)).toHaveLength(1);
  });
  it("another amount, another place, the other direction or an old record is not it", () => {
    for (const o of [{ amount: 400 }, { place: "s" }, { direction: "out" as const }, { createdAt: "2026-12-29T12:00:00Z" }, { currency: "USD" }]) expect(notInBooks(moves, [wrote(o)], SINCE)).toHaveLength(1);
  });
  it("«تصحيح الرصيد» after it already holds it; before it does not", () => {
    expect(notInBooks(moves, [wrote({ kind: "correction", amount: 77 })], SINCE)).toEqual([]);
    expect(notInBooks(moves, [wrote({ kind: "correction", amount: 77, createdAt: new Date(NOON - 60_000).toISOString() })], SINCE)).toHaveLength(1);
  });
  it("a renewal recorded some hours before the card was charged is the same payment", () => {
    const paid = openMoves([], [card({})], book);
    const cost = wrote({ place: CARD_PLACE, direction: "out", amount: 50, currency: "USD", createdAt: new Date(NOON - 5 * 3_600_000).toISOString() });
    expect(notInBooks(paid, [cost], SINCE)).toEqual([]);
  });
  it("what came before he turned it on is left alone", () => {
    expect(notInBooks(moves, [], "2026-12-30T13:00:00Z")).toEqual([]);
  });
});

describe("خط الرصيد: the rows", () => {
  it("currencies stay apart; the unit is the one he reads", () => {
    const rows = lineChoices({ book, movements: [wrote({ amount: 7, currency: "USD" })], moves: [] });
    expect(rows.find((r) => r.id === pickKey("b", "MRU"))?.value).toBe(1000);
    expect(rows.find((r) => r.id === pickKey("b", "USD"))).toMatchObject({ value: 7, unit: "$" });
    // أورانج is read in فرانك (5 = 1 سيفا)
    expect(rows.find((r) => r.id === pickKey("o", "SIFA"))).toMatchObject({ value: 500, unit: "فرانك" });
  });
  it("a minus stays before the number, and an unknown balance says so", () => {
    expect(rowOf([], [wrote({ direction: "out", amount: 1200 })])?.text).toBe("-200");
    expect(rowOf([], [], pickKey("s", "MRU"))?.untyped).toBe(true);
    expect(rowOf([])?.untyped).toBeUndefined();
  });
  it("his order, his places only, a deleted one is skipped, never more than fit", () => {
    const all = lineChoices({ book, movements: [], moves: [] });
    expect(lineRows(all, [pickKey("o", "SIFA"), "gone|MRU", pickKey("b", "MRU")]).map((r) => r.name)).toEqual(["🟠 أورانج", "🟢 بنكيلي"]);
    expect(lineRows(all, Array(9).fill(pickKey("b", "MRU")) as string[])).toHaveLength(LINE_MOST);
  });
  it("first time: the card, then the banks that have something", () => {
    const all = lineChoices({ book, movements: [wrote({ place: CARD_PLACE, currency: "USD", amount: 9 })], moves: [] });
    expect(firstPicks(all)).toEqual([pickKey(CARD_PLACE, "USD"), pickKey("b", "MRU"), pickKey("o", "SIFA")]);
  });
  it("settings that can't be read are none", () => {
    expect(cleanLineSettings(null)).toBeNull();
    expect(cleanLineSettings({ picks: "x" })).toBeNull();
    expect(cleanLineSettings({ line: true, picks: ["a", 3], since: "t", secure: true })).toEqual({ line: true, notice: false, picks: ["a"], since: "t", size: 1, glass: 1, total: true });
  });
  it("only a write to the books counts as a change", () => {
    const before = writeCount(["starnet_t1"]);
    markDirty("starnet_t2");
    expect(writeCount(["starnet_t1"])).toBe(before);
    markDirty("starnet_t1");
    expect(writeCount(["starnet_t1"])).toBe(before + 1);
  });
});
