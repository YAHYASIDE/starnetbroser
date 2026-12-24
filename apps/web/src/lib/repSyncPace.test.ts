import { afterEach, describe, expect, it } from "vitest";
import { cfHints, noteCfHints, resetCfHints } from "./cfHints";
import { LOW_NET_MS, OLD_TEAM_MS, oldBoxDue, paceMs, REP_BACK_MS, REP_FRONT_MS, TEAM_BACK_MS, TEAM_FRONT_MS } from "./repSyncPace";

describe("⏱️ how often the reps' link looks", () => {
  it("the open app more often than the closed one; a weak net once a minute, never stopped", () => {
    expect(paceMs({ rep: true, bg: false, lowNet: false })).toBe(REP_FRONT_MS);
    expect(paceMs({ rep: true, bg: true, lowNet: false })).toBe(REP_BACK_MS);
    expect(paceMs({ rep: false, bg: false, lowNet: false })).toBe(TEAM_FRONT_MS);
    expect(paceMs({ rep: false, bg: true, lowNet: false })).toBe(TEAM_BACK_MS);
    for (const rep of [true, false]) for (const bg of [true, false]) expect(paceMs({ rep, bg, lowNet: true })).toBe(LOW_NET_MS);
  });

  it("the first version's box: at once when something moved in it, every minute while a rep still uses it, else a safety net", () => {
    expect(oldBoxDue({ hint: 5, seen: 4, sinceMs: 0, oldReps: false })).toBe(true);
    expect(oldBoxDue({ hint: 5, seen: 5, sinceMs: OLD_TEAM_MS, oldReps: true })).toBe(true);
    expect(oldBoxDue({ hint: 5, seen: 5, sinceMs: OLD_TEAM_MS, oldReps: false })).toBe(false);
    expect(oldBoxDue({ hint: 5, seen: 5, sinceMs: 60 * 60_000, oldReps: false })).toBe(true);
    expect(oldBoxDue({ hint: null, seen: null, sinceMs: 9 * 60_000, oldReps: false })).toBe(false);
    expect(oldBoxDue({ hint: null, seen: null, sinceMs: 10 * 60_000, oldReps: false })).toBe(true);
  });
});

describe("🔔 «anything new?» without asking", () => {
  afterEach(() => resetCfHints());

  it("the last numbers, while they are fresh; an older server's answer says nothing", () => {
    expect(cfHints(60_000, 1_000)).toBeNull();
    noteCfHints(undefined, 1_000);
    noteCfHints({ u: 1 }, 1_000);
    noteCfHints({ u: "1", d: 2, b: 3 }, 1_000);
    expect(cfHints(60_000, 1_000)).toBeNull();
    noteCfHints({ u: 1, w: 2, d: 3, b: 4 }, 1_000);
    expect(cfHints(60_000, 61_000)).toEqual({ u: 1, w: 2, d: 3, b: 4 });
    expect(cfHints(60_000, 61_001)).toBeNull();
  });
});
