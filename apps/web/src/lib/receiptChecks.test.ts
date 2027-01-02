import { describe, expect, it } from "vitest";
import { bankilyStamp, refAgainstDate, refDay } from "./bankilyRef";
import { homePaymentHref, parseHomePayment, parseHomePaymentPrefill } from "./homeActions";
import type { LedgerByAccount } from "./ledgerStore";
import { moneyWithReceipts } from "./receiptMoney";
import { parseReceipt } from "./receiptCheck";
import { addChecks, checkedText, cleanChecks, firstChecks, knownRefs, parseReceiptPay, trimChecks, type KnownInput, type ReceiptCheck } from "./receiptChecks";
import { bankOf, makeJudge, shapeSigns, type WaReceipt } from "./waReceipts";

// every number here is invented
const TRUE = "0526123011200512345";
const FORGED = "0526122911200512345";
const NOW = Date.parse("2026-12-30T18:00:00Z");

const check = (over: Partial<ReceiptCheck> = {}): ReceiptCheck => ({ id: "c1", at: "2026-12-30T17:50:00.000Z", ref: TRUE, bank: "bankily", amount: 1500, unit: "MRU", level: "ok", why: [], by: "عضو أ", phone: "p1", ...over });
const input = (over: Partial<KnownInput> = {}): KnownInput => ({ checks: [], money: new Map(), whatsapp: [], reps: {}, repName: () => "مندوب تجريبي", refs: [], bank: [], phone: "p1", now: NOW, ...over });
const wa = (over: Partial<WaReceipt> = {}): WaReceipt => ({ id: "w1", at: "2026-12-30T17:45:00.000Z", hash: "h1", bank: "bankily", ref: TRUE, amount: 1500, unit: "MRU", on: "2026-12-30T11:20", from: { name: "مرسل" }, ...over });

describe("the day inside a Bankily number", () => {
  it("reads it, and compares it with the printed one", () => {
    expect(bankilyStamp(TRUE)).toBe("2026-12-30T11:20:05");
    expect(refDay(FORGED)).toBe("26-12-29");
    expect(refAgainstDate(TRUE, "2026-12-30T11:20:09")).toBe("same");
    expect(refAgainstDate(TRUE, "2026-12-30")).toBe("same");
    expect(refAgainstDate(FORGED, "2026-12-30T11:20:09")).toBe("day");
    expect(refAgainstDate("0599999911200512345", "2026-12-30")).toBe("day");
    expect(refAgainstDate(TRUE, "2026-12-30T09:10")).toBe("hour");
    // midnight between the two, and a sender one hour ahead
    expect(refAgainstDate("0526122923595812345", "2026-12-30T00:00:02")).toBe("same");
    expect(refAgainstDate("0526122923300012345", "2026-12-30T00:30:04")).toBe("hour");
    // a digit the phone missed, no date: nothing is said
    expect(refAgainstDate(TRUE.slice(1), "2026-12-30")).toBe("unknown");
    expect(refAgainstDate(TRUE, undefined)).toBe("unknown");
  });

  it("the app reads Bankily's newer page", () => {
    const text = `Transfert réussi!\nReceveur : 22000001\nMontant envoyé: 1 500 MRU\nDate et heure : 30-12-26 11:20:09\nTrs ID : ${TRUE}`;
    expect(parseReceipt(text)).toEqual({ ref: TRUE, amount: 1500, unit: "MRU", at: "2026-12-30T11:20", to: "22000001" });
    expect(bankOf(text)).toBe("bankily");
  });

  it("«لقطات التحويل» doubts a forged one from the first day", () => {
    const j = makeJudge([], { reps: {}, refs: [], repName: () => "" });
    expect(shapeSigns(wa(), j.lessons.bankily)).toEqual([]);
    const signs = shapeSigns(wa({ ref: FORGED }), j.lessons.bankily);
    expect(signs).toHaveLength(1);
    expect(signs[0]!.text).toContain("26-12-29");
  });
});

describe("the checks", () => {
  it("cleans what the phone hands over and keeps it once", () => {
    const raw = [{ id: "a", iso: "2026-12-30T17:50:00.000Z", ref: TRUE, bank: "bankily", level: "fake", why: ["سبب", 5], amount: 1500, unit: "MRU" }, { id: "b" }, null, { id: "c", iso: "no", ref: TRUE }];
    const got = cleanChecks(raw, "عضو أ", "p1");
    expect(got).toEqual([{ id: "a", at: "2026-12-30T17:50:00.000Z", ref: TRUE, bank: "bankily", level: "fake", why: ["سبب"], amount: 1500, unit: "MRU", by: "عضو أ", phone: "p1" }]);
    expect(addChecks(got, got)).toHaveLength(1);
    expect(cleanChecks("x", "", "p1")).toEqual([]);
  });

  it("two phones checked one receipt: the first one counts, the other is told", () => {
    const rows = firstChecks([check({ id: "late", at: "2026-12-30T17:55:00.000Z", by: "عضو ب", phone: "p2" }), check()]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe("c1");
    expect(rows[0]!.again.map((a) => a.id)).toEqual(["late"]);
    expect(checkedText(rows[0]!, false)).toContain("فحصه عضو أ");
    expect(checkedText(rows[0]!, true)).toContain("فحصته أنت");
  });

  it("old ones go", () => {
    expect(trimChecks([check(), check({ id: "old", at: "2026-01-01T00:00:00.000Z" })], NOW).map((c) => c.id)).toEqual(["c1"]);
  });
});

describe("what the phone is told of a number", () => {
  const ledger = { d1: [{ id: "e1", kind: "credit", amount: 1500, currency: "MRU", note: "", email: "", date: "2026-12-30", createdAt: "", receiptRef: TRUE }] } as LedgerByAccount;

  it("a payment, a rep's request, a check, the bank", () => {
    const money = moneyWithReceipts({ ledger, incomes: [], expenses: [], adjustments: [], transfers: [], exchanges: [], settlements: [], bank: [] }, { device: () => "جهاز تجريبي", client: () => "", rep: () => "" });
    expect(knownRefs(input({ money }))).toEqual([{ r: TRUE, k: "p", t: "سُجّلت به دفعة على «جهاز تجريبي» يوم 30/12", g: "/?pay=d1" }]);
    expect(knownRefs(input({ reps: { [`ref:${TRUE}`]: { requestId: "q", repId: "r", at: "2026-12-30T10:00:00Z" }, "img:x": { requestId: "q", repId: "r", at: "2026-12-30T10:00:00Z" } } }))[0]!.t).toContain("مندوب تجريبي");
    expect(knownRefs(input({ checks: [check({ phone: "p2" })] }))[0]).toMatchObject({ k: "c", i: "c1" });
    expect(knownRefs(input({ bank: [{ id: "n", app: "bankily", at: NOW, amount: 1500, unit: "MRU", ref: TRUE }] }))[0]).toMatchObject({ k: "b", a: 1500, u: "MRU" });
  });

  it("only what is recorded refuses it: a request that waits warns, one he refused says nothing", () => {
    const reps = { [`ref:${TRUE}`]: { requestId: "q", repId: "r", at: "2026-12-30T10:00:00Z" } };
    const said = (status?: "pending" | "approved" | "rejected") => knownRefs(input({ reps, requests: new Map(status ? [["q", status]] : []) })).map((k) => k.k);
    expect([said("pending"), said("approved"), said("rejected"), said()]).toEqual([["r"], ["p"], [], ["p"]]);
  });

  it("a check says what the bank's statement must show, a forged one does not", () => {
    const c = check({ amount: 1500, unit: "MRU", on: "2026-12-30T10:00:05", to: "22000001" });
    expect(knownRefs(input({ checks: [c] }))[0]).toMatchObject({ b: "bankily", a: 1500, u: "MRU", o: "2026-12-30T10:00:05", to: "22000001" });
    expect(knownRefs(input({ checks: [{ ...c, level: "fake" }] }))[0]!.b).toBeUndefined();
  });

  it("Sedad's go with their time, to be put in order", () => {
    const c = check({ ref: "TR07000000900", bank: "sedad", on: "2026-12-20T10:00:05" });
    expect(knownRefs(input({ checks: [c] }))[0]!.d).toBe("2026-12-20T10:00:05");
    expect(knownRefs(input({ checks: [{ ...c, level: "fake" }] }))[0]!.d).toBeUndefined();
    expect(knownRefs(input({ checks: [check()] }))[0]!.d).toBeUndefined();
    expect(knownRefs(input({ whatsapp: [wa({ ref: "TR07000000900", bank: "sedad", on: "2026-12-20T10:00" })] }))[0]!.d).toBe("2026-12-20T10:00:00");
  });

  it("one WhatsApp picture is only told, the same number twice is a repeat", () => {
    expect(knownRefs(input({ whatsapp: [wa()] })).map((k) => k.k)).toEqual(["w"]);
    expect(knownRefs(input({ whatsapp: [wa({ guess: true })] }))).toEqual([]);
    const twice = knownRefs(input({ whatsapp: [wa(), wa({ id: "w2", hash: "h2", at: "2026-12-30T17:55:00.000Z", from: { name: "آخر" } })] }));
    expect(twice.map((k) => k.k)).toEqual(["w", "m"]);
    expect(twice[1]!.t).toContain("آخر");
  });
});

describe("«سجّل دفعة زبون»", () => {
  it("the receipt comes to the page, then to the payment form", () => {
    expect(parseReceiptPay(`?pay=${TRUE}&bank=bankily&amount=1500&unit=MRU`)).toEqual({ ref: TRUE, bank: "bankily", amount: 1500, unit: "MRU" });
    expect(parseReceiptPay(`?pay=${TRUE}&bank=bankily`)).toEqual({ ref: TRUE, bank: "bankily" });
    expect(parseReceiptPay(`?pay=${TRUE}&bank=orange&who=client%3Ac1`)).toEqual({ ref: TRUE, bank: "orange", who: "client:c1" });
    expect(parseReceiptPay("?q=x")).toBeNull();
    const href = homePaymentHref("d 1", { amount: 1500, currency: "MRU", method: "bankily", ref: TRUE });
    expect(parseHomePayment(href.slice(1))).toBe("d 1");
    expect(parseHomePaymentPrefill(href.slice(1))).toEqual({ amount: 1500, currency: "MRU", method: "bankily", ref: TRUE });
    // the amount was not read: the number still goes with it
    expect(parseHomePaymentPrefill(homePaymentHref("d1", { amount: 0, currency: "MRU", ref: TRUE }).slice(1))).toEqual({ amount: 0, currency: "MRU", ref: TRUE });
  });
});
