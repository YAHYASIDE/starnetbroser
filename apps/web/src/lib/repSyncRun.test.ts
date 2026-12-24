import { describe, expect, it } from "vitest";
import { linkMark, stateForLink, type RepSyncState } from "./repSyncRun";

// Fake tokens and codes only.
describe("🔑 a new link from the operator (token or code) brings the rep's sync back", () => {
  const sent = { d1: "x" } as unknown as RepSyncState["sent"];

  it("a cancelled phone opening a copy with a NEW token is no longer cancelled, and sends everything once more", () => {
    const old: RepSyncState = { sent, revoked: true, tokenFor: linkMark("demo-token-1", "1234"), sessAt: "2026-12-20T10:00:00Z" };
    const next = stateForLink(old, "demo-token-2", "1234");
    expect(next.revoked).toBeUndefined();
    expect(next.sent).toEqual({});
    expect(next.sessAt).toBeUndefined();
    expect(next.tokenFor).toBe(linkMark("demo-token-2", "1234"));
  });

  it("a NEW code (what he sent with the old one could not be opened) sends everything once more, sessions included", () => {
    const old: RepSyncState = { sent, tokenFor: linkMark("demo-token-1", "1234"), sessAt: "2026-12-20T10:00:00Z" };
    const next = stateForLink(old, "demo-token-1", "5678");
    expect(next.sent).toEqual({});
    expect(next.sessAt).toBeUndefined();
  });

  it("the same token and code keep their state (cancelled stays cancelled)", () => {
    const st: RepSyncState = { sent, revoked: true, tokenFor: linkMark("demo-token-1", "1234") };
    expect(stateForLink(st, "demo-token-1", "1234")).toBe(st);
  });

  it("neither the token nor the code is kept in the state", () => {
    const text = JSON.stringify(stateForLink({ sent: {} }, "demo-token-3", "9876"));
    expect(text).not.toContain("demo-token-3");
    expect(text).not.toContain("9876");
  });
});
