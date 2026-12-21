import { describe, expect, it } from "vitest";
import { mayRun, OWNER_STALE_MS, readLinkOwner } from "./linkOwner";
import { isLinkBgPath, linkBackgroundWanted } from "./linkBackground";

describe("🔒 who runs the team link on a phone", () => {
  const now = 1_000_000;
  it("the app in front always runs, even over a fresh background lock", () => {
    expect(mayRun({ who: "bg", at: now - 1000 }, "app", now)).toBe(true);
    expect(mayRun({ who: "app", at: now - 1000 }, "app", now)).toBe(true);
  });
  it("the background page yields to a fresh app lock", () => {
    expect(mayRun({ who: "app", at: now - 8000 }, "bg", now)).toBe(false);
  });
  it("the background page takes over when the app has not refreshed for a minute", () => {
    expect(mayRun({ who: "app", at: now - OWNER_STALE_MS - 1 }, "bg", now)).toBe(true);
  });
  it("the background page keeps its own lock and runs when none is held", () => {
    expect(mayRun({ who: "bg", at: now - 8000 }, "bg", now)).toBe(true);
    expect(mayRun(null, "bg", now)).toBe(true);
  });
  it("a broken lock is treated as free", () => {
    expect(readLinkOwner("not json")).toBeNull();
    expect(readLinkOwner('{"who":"x","at":1}')).toBeNull();
    expect(readLinkOwner('{"who":"bg","at":5}')).toEqual({ who: "bg", at: 5 });
  });
});

describe("🔔 the background page's path and the setting", () => {
  it("recognises the background page in all its spellings, and nothing else", () => {
    expect(isLinkBgPath("/linkbg.html")).toBe(true);
    expect(isLinkBgPath("/linkbg")).toBe(true);
    expect(isLinkBgPath("/linkbg/")).toBe(true);
    expect(isLinkBgPath("/linkbgx")).toBe(false);
    expect(isLinkBgPath("/clients/")).toBe(false);
  });
  it("is off unless it was turned on", () => {
    expect(linkBackgroundWanted(null)).toBe(false);
    expect(linkBackgroundWanted("0")).toBe(false);
    expect(linkBackgroundWanted("1")).toBe(true);
  });
});

describe("🔄 the reps' sync lock (its own key, the same rule)", () => {
  it("the background page stays out while the app's beat is fresh, and takes over after a minute", async () => {
    const { claimOwner, REP_SYNC_OWNER_KEY } = await import("./linkOwner");
    const store = new Map<string, string>();
    const prev = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } };
    try {
      const now = 1_000_000;
      expect(claimOwner(REP_SYNC_OWNER_KEY, "app", now)).toBe(true);
      expect(claimOwner(REP_SYNC_OWNER_KEY, "bg", now + 20_000)).toBe(false);
      expect(claimOwner(REP_SYNC_OWNER_KEY, "bg", now + 61_000)).toBe(true);
      expect(store.has("starnet.linkOwner")).toBe(false);
    } finally {
      (globalThis as { window?: unknown }).window = prev;
    }
  });
});
