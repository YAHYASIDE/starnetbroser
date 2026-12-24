import { describe, expect, it } from "vitest";
import { addUsedRef, cleanPayWays, DEFAULT_PAY_WAYS, findUsedRef, isUsableRef, normalizeRef, payWayList, refKey, refProblem, usedRefText } from "./paymentRefs";

describe("🔁 no payment number twice (his Nov 30 2026)", () => {
  it("a number is compared by what it says, not how it was typed", () => {
    expect(normalizeRef(" tx-123 456 ")).toBe("TX123456");
    expect(normalizeRef("١٢٣٤٥٦")).toBe("123456");
    expect(normalizeRef("۱۲۳۴۵۶")).toBe("123456");
    expect(refKey("bankily", "tx 1234")).toBe("bankily|TX1234");
    expect(isUsableRef("12")).toBe(false);
    expect(isUsableRef("1234")).toBe(true);
  });

  it("a used number is found - the same way only, however it is written", () => {
    const list = addUsedRef([], { method: "bankily", ref: "TX-1234", at: "2026-11-28T10:00:00.000Z", by: "أحمد", amount: 12000, currency: "MRU" });
    expect(findUsedRef(list, "bankily", "tx 1234")?.by).toBe("أحمد");
    expect(findUsedRef(list, "sedad", "TX1234")).toBeUndefined();
    // the same number is never added twice
    expect(addUsedRef(list, { method: "bankily", ref: "tx1234", at: "2026-11-29T00:00:00.000Z" })).toHaveLength(1);
    expect(usedRefText(list[0]!)).toContain("سبق استعماله لـ أحمد (12000 MRU)");
  });

  it("the problem in words: too short, already used, or another order waiting with it", () => {
    const used = addUsedRef([], { method: "bankily", ref: "TX1234", at: "2026-11-28T10:00:00.000Z", by: "أحمد" });
    const pending = [{ id: "w1", method: "sedad", ref: "S-9999" }];
    expect(refProblem(used, pending, "bankily", "12")).toBe("رقم العملية قصير جدًا");
    expect(refProblem(used, pending, "bankily", "tx-1234")).toContain("رقم العملية مكرر: سبق استعماله لـ أحمد");
    expect(refProblem(used, pending, "sedad", "s 9999")).toBe("رقم العملية مكرر: طلب آخر ينتظرك بالرقم نفسه");
    // the order itself is not «another order»
    expect(refProblem(used, pending, "sedad", "S9999", "w1")).toBeNull();
    expect(refProblem(used, pending, "bankily", "NEW5678")).toBeNull();
  });

  it("the payment ways: only the six, only with a number", () => {
    const ways = cleanPayWays({ bankily: { account: " 22227268 ", name: "نيتا" }, sedad: { account: "" }, evil: { account: "1" }, orange: { account: "74646158" } });
    expect(ways).toEqual({ bankily: { account: "22227268", name: "نيتا" }, orange: { account: "74646158" } });
    expect(payWayList(ways).map((w) => w.id)).toEqual(["bankily", "orange"]);
    expect(payWayList(DEFAULT_PAY_WAYS)).toHaveLength(2);
    expect(cleanPayWays(null)).toEqual({});
  });
});
