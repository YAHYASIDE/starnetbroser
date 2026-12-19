import { afterEach, describe, expect, it, vi } from "vitest";
import { choiceHref, customerLabel, pendingFromHref, repLabel, runOption, sendOptions, textOptions } from "./sendChoice";

// Fake data only. 📤 His Dec 19 2026 change: a rep's customer's send asks «المندوب أم الزبون» each time.
const withRep = { kind: "rep", repId: "r1", repName: "مندوب-تجريبي", number: "22211223344", customer: { name: "زبون-تجريبي", phone: "+222 99 99 99 99" } } as const;
const noRepPhone = { kind: "repNoPhone", repId: "r2", repName: "مندوب-بلا-رقم", customer: { name: "زبون-تجريبي", phone: "+222 99 99 99 99" } } as const;

afterEach(() => vi.restoreAllMocks());

describe("📤 the two options of a rep's customer", () => {
  it("labels: «إلى المندوب X» and «إلى الزبون نفسه (name)»", () => {
    expect(repLabel(withRep)).toBe("📤 إلى المندوب مندوب-تجريبي");
    expect(customerLabel("زبون-تجريبي")).toBe("📤 إلى الزبون نفسه (زبون-تجريبي)");
    expect(customerLabel()).toBe("📤 إلى الزبون نفسه");
  });

  it("the rep first; each side has its own chat; the explicit customer phone wins over the one on the target", () => {
    const [a, b] = textOptions(withRep, "نص", "+222 55 55 55 55");
    expect([a!.to, b!.to]).toEqual(["rep", "customer"]);
    expect(a!.url).toBe("https://wa.me/22211223344?text=" + encodeURIComponent("نص"));
    expect(b!.url).toBe("https://wa.me/22255555555?text=" + encodeURIComponent("نص"));
  });

  it("a side without a number is disabled with its reason (and has no link); nothing falls back to a number-less wa.me", () => {
    const [rep, customer] = textOptions(noRepPhone, "x", "");
    expect(rep).toMatchObject({ disabledNote: "أضف رقم واتساب للمندوب مندوب-بلا-رقم" });
    expect(rep!.url).toBeUndefined();
    // the explicit empty customer phone falls back to the target's own number
    expect(customer!.url).toContain("22299999999");
    const none = textOptions({ ...withRep, customer: { name: "زبون-تجريبي" } }, "x");
    expect(none[1]).toMatchObject({ disabledNote: "لا رقم للزبون" });
    expect(none[1]!.url).toBeUndefined();
  });

  it("an action option (a picture / PDF) carries the chosen side's number and hint", () => {
    const act = vi.fn();
    const options = sendOptions(withRep, (to, number) => ({ act: () => act(to, number), hint: to === "rep" ? "h" : undefined }));
    expect(options[0]!.hint).toBe("h");
    void options[1]!.act!();
    expect(act).toHaveBeenCalledWith("customer", "22299999999");
  });

  it("nothing opens until a side is picked; a disabled side does nothing; a picked one opens its chat", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    const href = choiceHref(textOptions(noRepPhone, "x"));
    expect(open).not.toHaveBeenCalled();
    const pending = pendingFromHref(href)!;
    expect(runOption(pending.options[0]!)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(runOption(pending.options[1]!)).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("the same content gives the same link id; an unknown or plain link is no choice", () => {
    expect(choiceHref(textOptions(withRep, "a"))).toBe(choiceHref(textOptions(withRep, "a")));
    expect(choiceHref(textOptions(withRep, "a"))).not.toBe(choiceHref(textOptions(withRep, "b")));
    expect(pendingFromHref("https://wa.me/1")).toBeUndefined();
    expect(pendingFromHref("#starnet-send=nope")).toBeUndefined();
    expect(pendingFromHref(null)).toBeUndefined();
  });
});
