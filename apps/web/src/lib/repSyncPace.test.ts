import { afterEach, describe, expect, it } from "vitest";
import { cfHints, noteCfHints, resetCfHints } from "./cfHints";
import { ALERT_WATCH_CLOUD_EVERY_MS, ALERT_WATCH_CLOUD_REP_EVERY_MS } from "./pollGap";
import {
  dayLimitHit, hintsAgeMs, LINK_AWAY_MS, LINK_BACK_BUSY_MS, LINK_BACK_MS, LINK_BACK_QUIET_MS, LINK_BUSY_MS, linkPaceMs, LOW_NET_MS, noteDayLimit, noteMoved, OLD_TEAM_MS, oldBoxDue, paceMs, quietMs, REP_AWAY_MS, REP_BACK_MS, REP_BACK_QUIET_MS,
  REP_FRONT_MS, resetPace, TEAM_BACK_MS, TEAM_FRONT_MS,
} from "./repSyncPace";

describe("⏱️ how often the reps' link looks", () => {
  it("the open app more often than the closed one; a weak net once a minute, never stopped", () => {
    expect(paceMs({ rep: true, bg: false, lowNet: false })).toBe(REP_FRONT_MS);
    expect(paceMs({ rep: true, bg: true, lowNet: false })).toBe(REP_BACK_MS);
    expect(paceMs({ rep: false, bg: false, lowNet: false })).toBe(TEAM_FRONT_MS);
    expect(paceMs({ rep: false, bg: true, lowNet: false })).toBe(TEAM_BACK_MS);
    for (const rep of [true, false]) for (const bg of [true, false]) expect(paceMs({ rep, bg, lowNet: true })).toBe(LOW_NET_MS);
  });

  it("the team's round: about ten seconds while the app is in use, rarer once nothing moves - and rarest with the app closed", () => {
    const M = 60_000;
    const front = [0, 1.9, 2, 600].map((m) => linkPaceMs({ bg: false, quietMs: m * M }));
    expect(front).toEqual([LINK_BUSY_MS, LINK_BUSY_MS, LINK_AWAY_MS, LINK_AWAY_MS]);
    const back = [0, 2, 29, 30, 600].map((m) => linkPaceMs({ bg: true, quietMs: m * M }));
    expect(back).toEqual([LINK_BACK_BUSY_MS, LINK_BACK_MS, LINK_BACK_MS, LINK_BACK_QUIET_MS, LINK_BACK_QUIET_MS]);
    // what one round told is still believed when the next one comes: the other jobs never ask the server themselves in between
    expect(hintsAgeMs(false)).toBeGreaterThan(LINK_AWAY_MS + LINK_BUSY_MS);
    expect(hintsAgeMs(true)).toBeGreaterThan(LINK_BACK_QUIET_MS + LINK_BUSY_MS);
  });

  it("a rep's phone: in use, lying there, closed and something moved, closed for long", () => {
    const M = 60_000;
    expect([0, 3].map((m) => paceMs({ rep: true, bg: false, lowNet: false, quietMs: m * M }))).toEqual([REP_FRONT_MS, REP_AWAY_MS]);
    expect([0, 9, 10, 600].map((m) => paceMs({ rep: true, bg: true, lowNet: false, quietMs: m * M }))).toEqual([REP_BACK_MS, REP_BACK_MS, REP_BACK_QUIET_MS, REP_BACK_QUIET_MS]);
  });

  it("the clock of what moved; the day's free requests used up: every phone rests, then tries again by itself", () => {
    resetPace(1_000);
    expect([quietMs(1_000), quietMs(61_000)]).toEqual([0, 60_000]);
    noteMoved(61_000);
    expect(quietMs(62_000)).toBe(1_000);
    expect(dayLimitHit(62_000)).toBe(false);
    noteDayLimit(62_000);
    expect([dayLimitHit(62_000), dayLimitHit(62_000 + 9 * 60_000), dayLimitHit(62_000 + 10 * 60_000)]).toEqual([true, true, false]);
    for (const bg of [true, false]) {
      expect(linkPaceMs({ bg, quietMs: 0, limited: true })).toBeGreaterThanOrEqual(5 * 60_000);
      for (const rep of [true, false]) expect(paceMs({ rep, bg, lowNet: false, limited: true })).toBeGreaterThanOrEqual(5 * 60_000);
    }
    resetPace();
  });

  it("a whole day of the team - eight phones of the operator's and twelve reps' - stays well under the 100,000 free requests", () => {
    const HOUR = 3_600_000;
    // a phone's day: hours in his hand, on the table with the screen on, and closed: something just moved / lately / quiet
    const operator = { use: 4, away: 1, busy: 2, lately: 7, quiet: 10 };
    const rep = { use: 2, away: 0.5, busy: 1.5, quiet: 20 };
    const link = (bg: boolean, quiet: number) => HOUR / linkPaceMs({ bg, quietMs: quiet });
    const his = (bg: boolean, quiet: number) => HOUR / paceMs({ rep: true, bg, lowNet: false, quietMs: quiet });
    const closed = operator.busy + operator.lately + operator.quiet;
    const perOperator =
      operator.use * link(false, 0) + operator.away * link(false, HOUR) + operator.busy * link(true, 0) + operator.lately * link(true, 10 * 60_000) + operator.quiet * link(true, 9 * HOUR) + (closed * HOUR) / ALERT_WATCH_CLOUD_EVERY_MS;
    const perRep = rep.use * his(false, 0) + rep.away * his(false, HOUR) + rep.busy * his(true, 0) + rep.quiet * his(true, 9 * HOUR) + ((rep.busy + rep.quiet) * HOUR) / ALERT_WATCH_CLOUD_REP_EVERY_MS;
    // the chat open half an hour a day on each (every 2.5 to 5 seconds), and what is really sent and read: records, sign-ins, sheets
    const chat = 20 * (HOUR / 2 / 4_000);
    const work = 8 * 600 + 12 * 150;
    const day = Math.round(8 * perOperator + 12 * perRep + chat + work);
    expect(day).toBeLessThan(75_000);
    // … at one fast pace day and night it was past it
    const before = 8 * (24 * HOUR) / LINK_BUSY_MS + 12 * ((24 * HOUR) / REP_BACK_MS) + (20 * 20 * HOUR) / ALERT_WATCH_CLOUD_EVERY_MS;
    expect(before).toBeGreaterThan(100_000);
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
