import { describe, expect, it } from "vitest";
import { bgWroteAfterLoad, isLinkBgPath, linkBackgroundWanted } from "./linkBackground";
import { partRunsIn } from "./safeMode";

describe("the background team link (lib/linkBackground.ts)", () => {
  it("recognises the background page's path however the static export names it", () => {
    expect(isLinkBgPath("/linkbg.html")).toBe(true);
    expect(isLinkBgPath("/linkbg/")).toBe(true);
    expect(isLinkBgPath("/linkbg")).toBe(true);
    expect(isLinkBgPath("/linkbgx")).toBe(false);
    expect(isLinkBgPath("/clients")).toBe(false);
  });

  it("is off unless he turned it on", () => {
    expect(linkBackgroundWanted("1")).toBe(true);
    expect(linkBackgroundWanted(null)).toBe(false);
    expect(linkBackgroundWanted("0")).toBe(false);
  });

  it("the background page runs only the team link, whatever the safe mode says", () => {
    const bg = { safe: true, ask: true, allowed: [], off: ["link", "telegram"], bg: true };
    expect(partRunsIn(bg, "link")).toBe(true);
    expect(partRunsIn(bg, "telegram")).toBe(false);
    expect(partRunsIn(bg, "reps")).toBe(false);
  });

  it("the app in front reloads only when the background page wrote after it was loaded", () => {
    const loaded = Date.parse("2026-12-09T10:00:00Z");
    expect(bgWroteAfterLoad(Date.parse("2026-12-09T10:05:00Z"), loaded)).toBe(true);
    expect(bgWroteAfterLoad(Date.parse("2026-12-09T09:55:00Z"), loaded)).toBe(false);
    expect(bgWroteAfterLoad(0, loaded)).toBe(false);
    expect(bgWroteAfterLoad(Number.NaN, loaded)).toBe(false);
  });
});
