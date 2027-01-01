import { describe, expect, it } from "vitest";
import type { BankSuggestion } from "./bankNotices";
import { moneyWithReceipts, noticesOf, receiptOuguiya, type ReceiptBooks } from "./receiptMoney";

const REF = "0526123011200512345";
const notice = (o: Partial<BankSuggestion> = {}): BankSuggestion => ({ id: "n1", kind: "in", app: "bankily", at: Date.parse("2026-12-30T11:21:00"), amount: 28_000, currencyCode: "MRU", notices: [], status: "pending", ...o });
const books = (o: Partial<ReceiptBooks>): ReceiptBooks => ({ ledger: {}, incomes: [], expenses: [], adjustments: [], transfers: [], exchanges: [], settlements: [], bank: [], ...o });
const names = { device: () => "جهاز تجريبي", client: () => "زبون تجريبي", rep: () => "مندوب تجريبي" };

describe("💸 money recorded with a receipt", () => {
  it("whatever it became, its number is taken; a deleted record frees it", () => {
    const one = (o: Partial<ReceiptBooks>) => moneyWithReceipts(books(o), names).get(REF);
    const rec = { id: "x", amount: 1, currencyCode: "MRU", date: "2026-12-30", createdAt: "", categoryId: "other", receiptRef: "0526 1230 1120 0512 345" };
    expect(one({ incomes: [{ ...rec, toCash: false }] })).toEqual({ id: "x", text: "سُجّل به دخل فقط يوم 30/12، ولم ينقص به دين زبون", route: "/money?place=cash" });
    expect(one({ settlements: [{ ...rec, kind: "cashHandover", representativeId: "r" }] })!.text).toBe("سُجّل به ما سلّمه المندوب «مندوب تجريبي» يوم 30/12");
    expect(one({ expenses: [{ ...rec, fromCash: false }] })!.text).toContain("مصروف");
    expect(one({ adjustments: [{ ...rec, partyKind: "client", partyId: "c", direction: "owesUs" }] })!.text).toBe("سُجّل به دين على «زبون تجريبي» يوم 30/12");
    expect(one({ bank: [notice({ txId: REF, status: "done", outcome: "🧾 مصروف: أكل" })] })!.text).toContain("أكل");
    expect(one({ bank: [notice({ txId: REF, status: "rejected" })] })).toBeUndefined();
    expect(one({})).toBeUndefined();
  });

  it("the bank's own notification of it: by its number, else the only one like it", () => {
    const op = { ref: REF, bank: "bankily", on: "2026-12-30T11:20:05", amount: 28_000, out: false };
    expect(noticesOf(op, [notice({ txId: REF }), notice({ id: "n2" })])).toEqual(["n1"]);
    const sedad = { ...op, ref: "TR07000000900", bank: "sedad", out: true };
    const said = notice({ app: "sedad", kind: "out" });
    expect(noticesOf(sedad, [said])).toEqual(["n1"]);
    expect(noticesOf(sedad, [said, { ...said, id: "n2" }])).toEqual([]);
    expect(noticesOf(sedad, [{ ...said, kind: "in" }])).toEqual([]);
    expect(noticesOf(sedad, [{ ...said, at: said.at + 3_600_000 }])).toEqual([]);
    expect(noticesOf({ ...sedad, on: "2026-12-30" }, [said])).toEqual([]);
    // a notification with another number is another transfer
    expect(noticesOf(op, [notice({ txId: "0526123011200599999" })])).toEqual([]);
  });

  it("the bank's MRU is ten of the app's أوقية", () => expect(receiptOuguiya(2800)).toBe(28_000));
});
