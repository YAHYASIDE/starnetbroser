import { describe, expect, it } from "vitest";
import { amountIn, foldCommand, parseIntent } from "./assistantIntents";

// Fake names only.
describe("parseIntent: questions understood on the phone, no AI", () => {
  it.each([
    ["كم على محمد", { kind: "owe", name: "محمد" }],
    ["شحال اعل سيدي", { kind: "owe", name: "سيدي" }],
    ["دين أحمد", { kind: "owe", name: "احمد" }],
    ["رصيد سالم", { kind: "owe", name: "سالم" }],
    ["كم في الكاش", { kind: "till" }],
    ["الكاش", { kind: "till" }],
    ["شحال عندي", { kind: "till" }],
    ["كم دخل اليوم", { kind: "todayIn" }],
    ["المدينين", { kind: "debtors" }],
    ["من ينتهي اليوم", { kind: "devices", which: "today" }],
    ["من ينتهي غدا", { kind: "devices", which: "tomorrow" }],
    ["التجديدات هذا الأسبوع", { kind: "devices", which: "week" }],
    ["الأجهزة المنتهية", { kind: "devices", which: "expired" }],
    ["الأجهزة الموقوفة", { kind: "devices", which: "stopped" }],
    ["من خرج من الحساب", { kind: "devices", which: "signedOut" }],
    ["الأجهزة المقيدة", { kind: "devices", which: "restricted" }],
    ["أجهزة حسين", { kind: "repDevices", name: "حسين" }],
    ["افتح محمد", { kind: "find", name: "محمد" }],
    ["وين جهاز النخيل", { kind: "find", name: "النخيل" }],
    ["ابحث عن 0012", { kind: "find", name: "0012" }],
  ])("«%s»", (text, intent) => {
    expect(parseIntent(text)).toEqual(intent);
  });

  it("a payment needs an amount AND a pay word, and keeps the name (even «علي»)", () => {
    expect(parseIntent("دفعة 5000 من محمد")).toEqual({ kind: "payment", amount: 5000, currency: undefined, name: "محمد" });
    expect(parseIntent("استلمت ٥ آلاف أوقية من علي")).toEqual({ kind: "payment", amount: 5000, currency: "MRU", name: "علي" });
    expect(parseIntent("محمد دفع 20 دولار")).toEqual({ kind: "payment", amount: 20, currency: "USD", name: "محمد" });
    expect(parseIntent("سدد 10,000 سيفا عمر")).toEqual({ kind: "payment", amount: 10000, currency: "SIFA", name: "عمر" });
    expect(parseIntent("دفعة من محمد")?.kind).not.toBe("payment"); // no amount: nothing to fill
  });

  it("leaves page commands and plain words to the page matcher", () => {
    expect(parseIntent("المخزن")).toBeNull();
    expect(parseIntent("مزامنة الآن")).toBeNull();
    expect(parseIntent("")).toBeNull();
  });
});

describe("amounts and digits", () => {
  it("reads Arabic and Indian digits, thousands marks, decimals and «الف»", () => {
    expect(foldCommand("٣٠٠٠")).toBe("3000");
    expect(foldCommand("۴۵")).toBe("45");
    expect(amountIn(foldCommand("5.000"))).toBe(5000);
    expect(amountIn(foldCommand("2.5 دولار"))).toBe(2.5);
    expect(amountIn(foldCommand("3 مليون"))).toBe(3_000_000);
    expect(amountIn(foldCommand("الفين"))).toBe(2000);
    expect(amountIn(foldCommand("لا شيء"))).toBeUndefined();
  });
});
