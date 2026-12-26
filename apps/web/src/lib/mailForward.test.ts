import { describe, expect, it } from "vitest";
import { forwardMenuLabel, markRouted, removeMailForward, routingReminder, routingRule, setMailForward } from "./mailForward";

// Fake addresses only. 📨 His Dec 16 2026 «حوّل بريده إلى…».
const NOW = "2026-12-16T10:00:00.000Z";

describe("📨 a device's mail forwarded to the customer's personal address", () => {
  it("saves a personal address (trimmed, lower case)", () => {
    const r = setMailForward({}, "d1", "  Demo.User@Gmail.com ", NOW);
    expect(r).toEqual({ ok: true, store: { d1: { to: "demo.user@gmail.com", at: NOW } } });
  });

  it("refuses what is not an address, and an address on his own domain (a loop)", () => {
    expect(setMailForward({}, "d1", "not-an-email", NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(setMailForward({}, "d1", "", NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(setMailForward({}, "d1", "x@starnet-om.com", NOW)).toEqual({ ok: false, reason: "own" });
  });

  it("the same address again keeps its date and its «done» tick; a new one starts over", () => {
    const first = setMailForward({}, "d1", "a@gmail.com", NOW);
    if (!first.ok) throw new Error("expected ok");
    let store = first.store;
    store = markRouted(store, "d1", true, "2026-12-17T00:00:00.000Z");
    const same = setMailForward(store, "d1", "A@gmail.com", "2026-12-18T00:00:00.000Z");
    expect(same.ok && same.store.d1).toEqual({ to: "a@gmail.com", at: NOW, routedAt: "2026-12-17T00:00:00.000Z" });
    const other = setMailForward(store, "d1", "b@gmail.com", "2026-12-18T00:00:00.000Z");
    expect(other.ok && other.store.d1).toEqual({ to: "b@gmail.com", at: "2026-12-18T00:00:00.000Z" });
  });

  it("marks and unmarks the Cloudflare rule as done; removing drops the entry", () => {
    const store = { d1: { to: "a@gmail.com", at: NOW } };
    const done = markRouted(store, "d1", true, NOW);
    expect(done.d1!.routedAt).toBe(NOW);
    expect(markRouted(done, "d1", false, NOW).d1).toEqual({ to: "a@gmail.com", at: NOW });
    expect(markRouted(store, "missing", true, NOW)).toBe(store);
    expect(removeMailForward(done, "d1")).toEqual({});
    expect(removeMailForward(store, "missing")).toBe(store);
  });

  it("says the rule to add in Cloudflare and never a secret", () => {
    const f = { to: "a@gmail.com", at: NOW };
    expect(routingRule(" Dev@Starnet-OM.com ", f)).toBe("dev@starnet-om.com ← a@gmail.com");
    const text = routingReminder("dev@starnet-om.com", f).join("\n");
    expect(text).toContain("Email Routing");
    expect(text).toContain("dev@starnet-om.com");
    expect(text).toContain("a@gmail.com");
    expect(text.toLowerCase()).not.toContain("password");
  });

  it("the menu label: ask, then to-do, then done", () => {
    expect(forwardMenuLabel(undefined)).toBe("حوّل بريده إلى…");
    expect(forwardMenuLabel({ to: "a@gmail.com", at: NOW })).toContain("أضف التحويل");
    expect(forwardMenuLabel({ to: "a@gmail.com", at: NOW, routedAt: NOW })).toContain("✓");
  });
});
