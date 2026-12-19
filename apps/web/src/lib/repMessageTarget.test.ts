import { describe, expect, it } from "vitest";
import { noLinkText, routeLink, resolveClientTarget, goesToRep, missingRepPhoneAlert, repChoices, resolveMessageTarget, targetLabel } from "./repMessageTarget";
import { pendingFromHref } from "./sendChoice";
import type { RepresentativeStore } from "./repStore";

// Fake data only. 🤝 His Dec 16 2026 decision (a rep's customer's messages go to the rep) was changed on Dec 19 2026:
// the send is optional each time - «إلى المندوب» or «إلى الزبون نفسه», nothing sent before he picks.
const reps = {
  r1: { id: "r1", name: "مندوب-تجريبي", phone: "+222 11 22 33 44", commissionPercent: 5 },
  r2: { id: "r2", name: "مندوب-بلا-رقم", commissionPercent: 5 },
} as unknown as RepresentativeStore;
const clientOf = (repId?: string) => ({ repSegments: repId ? [{ repId, from: "2026-01-01", carry: false }] : undefined });

describe("🤝 who a customer's message goes to", () => {
  it("a customer with no rep: unchanged (the customer himself, no choice at all)", () => {
    expect(resolveMessageTarget({}, clientOf(), reps)).toEqual({ kind: "customer" });
    expect(resolveMessageTarget(undefined, undefined, reps)).toEqual({ kind: "customer" });
    expect(repChoices({ kind: "customer" }, "x")).toBeNull();
    expect(goesToRep({ kind: "customer" })).toBe(false);
  });

  it("the device's rep, else the customer's current rep; the customer's own name and number ride along", () => {
    const own = resolveMessageTarget({ representativeId: "r1", phone: "+222 99 99 99 99", name: "جهاز-تجريبي" }, { ...clientOf(), name: "زبون-تجريبي" }, reps);
    expect(own).toEqual({ kind: "rep", repId: "r1", repName: "مندوب-تجريبي", number: "22211223344", customer: { name: "زبون-تجريبي", phone: "+222 99 99 99 99" } });
    expect(resolveMessageTarget({}, clientOf("r1"), reps).kind).toBe("rep");
    // the device's own rep wins over the customer's
    expect(resolveMessageTarget({ representativeId: "r1" }, clientOf("r2"), reps).kind).toBe("rep");
  });

  it("the button no longer names one side; a customer keeps his old words", () => {
    const rep = resolveMessageTarget({}, clientOf("r1"), reps);
    expect(targetLabel(rep, "📤 إلى الزبون")).toBe("📤 المندوب أو الزبون");
    expect(targetLabel({ kind: "customer" }, "📤 إلى الزبون")).toBe("📤 إلى الزبون");
  });

  it("a rep's customer: two options, the rep first, each with its own chat and the text ready", () => {
    const rep = resolveMessageTarget({ phone: "+222 99 99 99 99" }, { ...clientOf("r1"), name: "زبون-تجريبي" }, reps);
    const options = repChoices(rep, "كشف الحساب")!;
    expect(options.map((o) => o.to)).toEqual(["rep", "customer"]);
    expect(options[0]).toMatchObject({ label: "📤 إلى المندوب مندوب-تجريبي", url: "https://wa.me/22211223344?text=" + encodeURIComponent("كشف الحساب") });
    expect(options[1]).toMatchObject({ label: "📤 إلى الزبون نفسه (زبون-تجريبي)", url: "https://wa.me/22299999999?text=" + encodeURIComponent("كشف الحساب") });
  });

  it("a rep with no saved number: his option is disabled with the reason; the customer's still works", () => {
    const rep = resolveMessageTarget({ phone: "+222 99 99 99 99" }, clientOf("r2"), reps);
    expect(rep.kind).toBe("repNoPhone");
    const [repOption, customerOption] = repChoices(rep, "x")!;
    expect(repOption).toMatchObject({ to: "rep", disabledNote: "أضف رقم واتساب للمندوب مندوب-بلا-رقم" });
    expect(repOption!.url).toBeUndefined();
    expect(customerOption!.url).toContain("22299999999");
    expect(missingRepPhoneAlert(rep as never)).toContain("مندوب-بلا-رقم");
    expect(goesToRep(rep)).toBe(true);
  });

  it("a customer with no number: his option is disabled «لا رقم للزبون»; the rep's still works", () => {
    const rep = resolveMessageTarget({}, clientOf("r1"), reps);
    const [repOption, customerOption] = repChoices(rep, "x")!;
    expect(repOption!.url).toContain("22211223344");
    expect(customerOption).toMatchObject({ to: "customer", disabledNote: "لا رقم للزبون" });
    expect(customerOption!.url).toBeUndefined();
  });

  it("a rep that was deleted leaves the customer his own messages", () => {
    expect(resolveMessageTarget({ representativeId: "gone" }, clientOf(), reps)).toEqual({ kind: "customer" });
  });

  it("a customer's own page: his current rep, else the rep of one of his devices (the page uses his own number)", () => {
    expect(resolveClientTarget(clientOf("r1"), [], reps).kind).toBe("rep");
    expect(resolveClientTarget(clientOf(), [{}, { representativeId: "r2" }], reps).kind).toBe("repNoPhone");
    expect(resolveClientTarget(clientOf(), [{}], reps)).toEqual({ kind: "customer" });
    const own = resolveClientTarget({ ...clientOf("r1"), phone: "+222 55 55 55 55", name: "زبون-تجريبي" }, [{ phone: "+222 77 77 77 77" }], reps);
    expect(own).toMatchObject({ customer: { name: "زبون-تجريبي", phone: "+222 55 55 55 55" } });
  });

  it("a plain anchor: a rep's customer's link opens the choice (never a chat by itself); a customer keeps his own", () => {
    const rep = resolveMessageTarget({}, clientOf("r1"), reps);
    const href = routeLink(rep, "+222 99 99 99 99", "نص")!;
    expect(href.startsWith("#starnet-send=")).toBe(true);
    const pending = pendingFromHref(href)!;
    expect(pending.options.map((o) => o.to)).toEqual(["rep", "customer"]);
    expect(pending.options[1]!.url).toBe("https://wa.me/22299999999?text=" + encodeURIComponent("نص"));
    // a rep with no number still gets the choice (the customer's side works)
    expect(routeLink(resolveMessageTarget({}, clientOf("r2"), reps), "+222 99 99 99 99", "نص")).toMatch(/^#starnet-send=/);
    expect(noLinkText(rep, "بلا هاتف")).toBe("بلا هاتف");
    expect(routeLink({ kind: "customer" }, "+222 99 99 99 99", "نص")).toBe("https://wa.me/22299999999?text=" + encodeURIComponent("نص"));
    expect(routeLink({ kind: "customer" }, undefined, "نص")).toBeNull();
    expect(noLinkText({ kind: "customer" }, "بلا هاتف")).toBe("بلا هاتف");
  });
});
