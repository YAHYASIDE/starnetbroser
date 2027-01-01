import { describe, expect, it } from "vitest";
import {
  AssistantRecipe,
  describeStep,
  isMoneyLabel,
  phraseProblem,
  recipeForCommand,
  recipeNeedsApproval,
  RecipeStep,
  stepNeedsApproval,
  stepsProblem,
  withoutSecretKeys,
} from "./assistantRecipes";

const tap = (text: string, desc = ""): RecipeStep => ({ kind: "tap", text, desc, x: null, y: null });

function recipe(id: string, phrase: string, steps: RecipeStep[] = [tap("ok")]): AssistantRecipe {
  return { id, name: id, phrase, packageName: "com.example.app", appLabel: "التطبيق", steps, createdAt: "2026-12-07" };
}

describe("money words", () => {
  it("flags payment and sending labels in Arabic and English", () => {
    expect(isMoneyLabel("تأكيد الدفع")).toBe(true);
    expect(isMoneyLabel("ادفع الآن")).toBe(true);
    expect(isMoneyLabel("Confirm")).toBe(true);
    expect(isMoneyLabel("Send money")).toBe(true);
    expect(isMoneyLabel("حوّل")).toBe(true);
  });

  it("does not flag ordinary labels", () => {
    expect(isMoneyLabel("الزبائن")).toBe(false);
    expect(isMoneyLabel("فتح")).toBe(false);
    expect(isMoneyLabel("بحث")).toBe(false);
  });

  it("asks approval for a money tap, not for other taps", () => {
    expect(stepNeedsApproval(tap("تأكيد"))).toBe(true);
    expect(stepNeedsApproval(tap("الصفحة"))).toBe(false);
    expect(stepNeedsApproval({ kind: "wait", ms: 500 })).toBe(false);
    expect(recipeNeedsApproval(recipe("a", "بيع", [tap("الزبائن"), tap("ادفع")]))).toBe(true);
    expect(recipeNeedsApproval(recipe("a", "عرض", [tap("الزبائن")]))).toBe(false);
  });
});

describe("describeStep", () => {
  it("reads each step as a short Arabic line", () => {
    expect(describeStep(tap("تأكيد"))).toBe("اضغط «تأكيد»");
    expect(describeStep(tap("", "زر الإغلاق"))).toBe("اضغط «زر الإغلاق»");
    expect(describeStep({ kind: "wait", ms: 1500 })).toBe("انتظر 1.5 ثانية");
    expect(describeStep({ kind: "paste", value: "x" })).toBe("الصق النص المحفوظ");
    expect(describeStep({ kind: "copy", value: "x" })).toBe("انسخ النص المحفوظ");
  });
});

describe("withoutSecretKeys", () => {
  it("keeps no key of a secret number, and leaves the other taps", () => {
    const pin = ["4", "0", "0", "4"].map((d) => tap(d));
    expect(withoutSecretKeys([tap("Cards"), ...pin, tap("Freeze"), tap("1")])).toEqual([tap("Cards"), { kind: "hand" }, tap("Freeze"), tap("1")]);
    expect(withoutSecretKeys([tap("2"), tap("3")])).toEqual([tap("2"), tap("3")]);
  });
});

describe("stepsProblem", () => {
  it("accepts a sensible recipe", () => {
    expect(stepsProblem([tap("الزبائن"), { kind: "copy", value: "رقم" }])).toBeNull();
  });

  it("refuses an empty recipe, too many steps, bad waits and empty text", () => {
    expect(stepsProblem([])).not.toBeNull();
    expect(stepsProblem(Array.from({ length: 61 }, () => tap("x")))).not.toBeNull();
    expect(stepsProblem([{ kind: "wait", ms: 50 }])).not.toBeNull();
    expect(stepsProblem([{ kind: "wait", ms: 20000 }])).not.toBeNull();
    expect(stepsProblem([{ kind: "copy", value: "   " }])).not.toBeNull();
    expect(stepsProblem([{ kind: "tap", text: "", desc: "", x: null, y: null }])).not.toBeNull();
  });

  it("accepts a tap by position alone", () => {
    expect(stepsProblem([{ kind: "tap", text: "", desc: "", x: 0.5, y: 0.9 }])).toBeNull();
  });
});

describe("phraseProblem", () => {
  it("refuses a word that is already a command of the app or of another recipe", () => {
    expect(phraseProblem("الزبائن", [])).not.toBeNull();
    expect(phraseProblem("بيع", [recipe("r1", "بيع")])).not.toBeNull();
    expect(phraseProblem("بيع", [recipe("r1", "بيع")], "r1")).toBeNull();
    expect(phraseProblem("ب", [])).not.toBeNull();
    expect(phraseProblem("بيع منتج", [])).toBeNull();
  });
});

describe("recipeForCommand", () => {
  it("finds the recipe a spoken word names", () => {
    const recipes = [recipe("r1", "بيع"), recipe("r2", "بيع الكروت")];
    expect(recipeForCommand("بيع", recipes)?.id).toBe("r1");
    expect(recipeForCommand("نفذ بيع الكروت الآن", recipes)?.id).toBe("r2");
    expect(recipeForCommand("ما الفلوس", recipes)).toBeNull();
    expect(recipeForCommand("", recipes)).toBeNull();
  });
});
