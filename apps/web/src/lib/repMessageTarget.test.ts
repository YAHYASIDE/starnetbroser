import { describe, expect, it } from "vitest";
import { noLinkText, routeLink, resolveClientTarget, goesToRep, missingRepPhoneAlert, repChat, resolveMessageTarget, targetLabel } from "./repMessageTarget";
import type { RepresentativeStore } from "./repStore";

// Fake data only. 🤝 His Dec 16 2026 decision: a rep's customer's messages go to the rep's WhatsApp.
const reps = {
  r1: { id: "r1", name: "مندوب-تجريبي", phone: "+222 11 22 33 44", commissionPercent: 5 },
  r2: { id: "r2", name: "مندوب-بلا-رقم", commissionPercent: 5 },
} as unknown as RepresentativeStore;
const clientOf = (repId?: string) => ({ repSegments: repId ? [{ repId, from: "2026-01-01", carry: false }] : undefined });

describe("🤝 who a customer's message goes to", () => {
  it("a customer with no rep: unchanged (the customer himself)", () => {
    expect(resolveMessageTarget({}, clientOf(), reps)).toEqual({ kind: "customer" });
    expect(resolveMessageTarget(undefined, undefined, reps)).toEqual({ kind: "customer" });
    expect(repChat({ kind: "customer" }, "x")).toBeNull();
    expect(goesToRep({ kind: "customer" })).toBe(false);
  });

  it("the device's rep, else the customer's current rep, goes to that rep's saved number", () => {
    const own = resolveMessageTarget({ representativeId: "r1" }, clientOf(), reps);
    expect(own).toEqual({ kind: "rep", repId: "r1", repName: "مندوب-تجريبي", number: "222112233 44".replace(" ", "") });
    expect(resolveMessageTarget({}, clientOf("r1"), reps).kind).toBe("rep");
    // the device's own rep wins over the customer's
    expect(resolveMessageTarget({ representativeId: "r1" }, clientOf("r2"), reps).kind).toBe("rep");
  });

  it("the button says to whom; a customer keeps his old words", () => {
    const rep = resolveMessageTarget({}, clientOf("r1"), reps);
    expect(targetLabel(rep, "📤 إلى الزبون")).toBe("📤 إلى المندوب مندوب-تجريبي");
    expect(targetLabel({ kind: "customer" }, "📤 إلى الزبون")).toBe("📤 إلى الزبون");
  });

  it("opens the rep's chat with the text ready (never the customer's number)", () => {
    const rep = resolveMessageTarget({}, clientOf("r1"), reps);
    const chat = repChat(rep, "كشف الحساب");
    expect(chat).toEqual({ url: "https://wa.me/22211223344?text=" + encodeURIComponent("كشف الحساب") });
  });

  it("a rep with no saved number: an alert, and no link at all", () => {
    const rep = resolveMessageTarget({}, clientOf("r2"), reps);
    expect(rep.kind).toBe("repNoPhone");
    expect(repChat(rep, "x")).toEqual({ alert: "أضف رقم واتساب للمندوب مندوب-بلا-رقم" });
    expect(missingRepPhoneAlert(rep as never)).toContain("مندوب-بلا-رقم");
    expect(goesToRep(rep)).toBe(true);
  });

  it("a rep that was deleted leaves the customer his own messages", () => {
    expect(resolveMessageTarget({ representativeId: "gone" }, clientOf(), reps)).toEqual({ kind: "customer" });
  });

  it("a customer's own page: his current rep, else the rep of one of his devices", () => {
    expect(resolveClientTarget(clientOf("r1"), [], reps).kind).toBe("rep");
    expect(resolveClientTarget(clientOf(), [{}, { representativeId: "r2" }], reps).kind).toBe("repNoPhone");
    expect(resolveClientTarget(clientOf(), [{}], reps)).toEqual({ kind: "customer" });
  });

  it("a plain anchor: the rep's chat, never the customer's number; a customer keeps his own", () => {
    const rep = resolveMessageTarget({}, clientOf("r1"), reps);
    expect(routeLink(rep, "+222 99 99 99 99", "نص")).toBe("https://wa.me/22211223344?text=" + encodeURIComponent("نص"));
    const none = resolveMessageTarget({}, clientOf("r2"), reps);
    expect(routeLink(none, "+222 99 99 99 99", "نص")).toBeNull();
    expect(noLinkText(none, "بلا هاتف")).toBe("أضف رقم واتساب للمندوب مندوب-بلا-رقم");
    expect(routeLink({ kind: "customer" }, "+222 99 99 99 99", "نص")).toBe("https://wa.me/22299999999?text=" + encodeURIComponent("نص"));
    expect(routeLink({ kind: "customer" }, undefined, "نص")).toBeNull();
    expect(noLinkText({ kind: "customer" }, "بلا هاتف")).toBe("بلا هاتف");
  });
});
