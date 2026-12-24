import { describe, expect, it } from "vitest";
import { repAttention, repHeadline, repPageHref, repPageOf } from "./repCards";

describe("🤝 the card's one number", () => {
  it("what he owes you, each currency alone", () => {
    expect(repHeadline({ MRU: -45000, SIFA: -200 }, { MRU: 12300 })).toEqual({ tone: "due", label: "عليه لك", values: { MRU: 45000, SIFA: 200 } });
  });
  it("two currencies on two sides: told apart, never set off", () => {
    expect(repHeadline({ MRU: -45000, SIFA: 8000 }, {})).toEqual({ tone: "due", label: "عليه لك", values: { MRU: 45000 }, other: { SIFA: 8000 } });
  });
  it("he paid more than he owed", () => {
    expect(repHeadline({ MRU: 8200 }, { MRU: 500 })).toEqual({ tone: "credit", label: "له عندك", values: { MRU: 8200 } });
  });
  it("nothing on his account: his profit, and it says so", () => {
    expect(repHeadline({ MRU: 0.001 }, { MRU: 900 })).toEqual({ tone: "credit", label: "له عندك من ربحه", values: { MRU: 900 }, fromProfit: true });
    expect(repHeadline({}, { MRU: -300 })).toEqual({ tone: "due", label: "عليه لك من ربحه", values: { MRU: 300 }, fromProfit: true });
  });
  it("even", () => {
    expect(repHeadline({ MRU: 0 }, {})).toEqual({ tone: "even", label: "الحساب", values: {} });
  });
});

describe("🔔 what needs him", () => {
  const rep = (over: object) => ({ repId: "r", name: "سالم", renewals: 0, requests: 0, phone: null, ...over });
  it("the ones who wait for an answer first, then the phones; nothing for a rep who is fine", () => {
    const got = repAttention([rep({ repId: "a", name: "حامد", phone: "لم يتصل هاتفه منذ 3 أيام" }), rep({ repId: "b" }), rep({ repId: "c", renewals: 2, requests: 1 })]);
    expect(got.map((x) => `${x.repId} ${x.go} ${x.text}`)).toEqual(["c requests طلبا تجديد ينتظران", "c requests تسجيل ينتظر موافقتك", "a phone لم يتصل هاتفه منذ 3 أيام"]);
    expect(repAttention([rep({ renewals: 3 }), rep({ requests: 12 })]).map((x) => x.text)).toEqual(["3 طلبات تجديد تنتظر", "12 تسجيلًا ينتظر موافقتك"]);
  });
});

describe("📄 the page's address", () => {
  it("rep, tab and month; an unknown tab is «الحساب», a bad month is left out", () => {
    expect(repPageOf(new URLSearchParams(""))).toBeNull();
    expect(repPageOf(new URLSearchParams("rep=r1&month=2026-11"))).toEqual({ repId: "r1", tab: "account", month: "2026-11" });
    expect(repPageOf(new URLSearchParams("rep=r1&tab=nope&month=11"))).toEqual({ repId: "r1", tab: "account" });
    expect(repPageOf(new URLSearchParams(repPageHref("مندوب 1", "devices")))).toEqual({ repId: "مندوب 1", tab: "devices" });
  });
});
