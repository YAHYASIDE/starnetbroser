import { describe, expect, it } from "vitest";
import { homeActionHref, homePaymentHref, parseHomeAction, parseHomePayment } from "./homeActions";

describe("homeActions", () => {
  it("round-trips an action through the home URL", () => {
    expect(parseHomeAction(homeActionHref("add-account").slice(1))).toBe("add-account");
    expect(parseHomeAction("?action=sync")).toBe("sync");
    expect(parseHomeAction("?action=clients&x=1")).toBe("clients");
  });

  it("ignores anything that isn't a known action", () => {
    expect(parseHomeAction("")).toBeNull();
    expect(parseHomeAction("?action=delete-everything")).toBeNull();
    expect(parseHomeAction("?rep=1")).toBeNull();
  });

  it("carries a payment for one device (the clients page's دفعة من زبون)", () => {
    expect(homePaymentHref("acc 1")).toBe("/?pay=acc%201");
    expect(parseHomePayment("?pay=acc%201")).toBe("acc 1");
    expect(parseHomePayment("?action=sync")).toBeNull();
  });
});

describe("the assistant's prefilled payment link", () => {
  it("carries the amount and currency, and reads them back safely", async () => {
    const { homePaymentHref, parseHomePayment, parseHomePaymentPrefill } = await import("./homeActions");
    const href = homePaymentHref("d1", { amount: 5000, currency: "MRU" });
    expect(href).toBe("/?pay=d1&amount=5000&cur=MRU");
    const search = href.slice(1);
    expect(parseHomePayment(search)).toBe("d1");
    expect(parseHomePaymentPrefill(search)).toEqual({ amount: 5000, currency: "MRU" });
    expect(homePaymentHref("d1")).toBe("/?pay=d1");
    expect(parseHomePaymentPrefill("?pay=d1")).toBeNull();
    expect(parseHomePaymentPrefill("?pay=d1&amount=-3")).toBeNull();
    expect(parseHomePaymentPrefill("?pay=d1&amount=20&cur=EUR")).toEqual({ amount: 20, currency: undefined });
  });
});

describe("«حساب جديد» from the floating «كلاص»", () => {
  it("says how the lesson finishes it, and waits for the home page", async () => {
    const { askHomeAction, lessonOfAction, takeHomeAction } = await import("./homeActions");
    expect(parseHomeAction("?action=new-account-do")).toBe("new-account-do");
    expect(parseHomeAction("?action=new-account-pay")).toBeNull();
    expect(lessonOfAction("new-account-teach")).toBe("teach");
    expect(lessonOfAction("new-account")).toBeNull();
    expect(lessonOfAction("add-account")).toBeUndefined();
    const g = globalThis as { window?: unknown };
    const before = g.window;
    g.window ??= { dispatchEvent: () => true };
    askHomeAction("recipes", "?action=recipes&recipe=r1");
    expect(takeHomeAction()).toEqual({ action: "recipes", recipe: "r1" });
    expect(takeHomeAction()).toBeNull();
    if (before === undefined) delete g.window;
  });
});
