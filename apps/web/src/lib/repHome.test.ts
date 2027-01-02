import { describe, expect, it } from "vitest";
import { byNearestEnd, inRepTile, repTileCounts, type RepHomeFacts } from "./repHome";

const days: Record<string, number | null> = { tonight: 1, soon: 3, later: 12, today: 0, week: -7, old: -40, older: -90, none: null, broken: 2 };
const facts: RepHomeFacts = {
  daysLeft: (id) => days[id] ?? null,
  owed: (id) => (({ later: { MRU: 3000, SIFA: -5 }, today: { MRU: 0 }, soon: { MRU: -200 } }) as Record<string, Record<string, number>>)[id],
  signedOut: new Set(["old", "later"]),
  resting: (id) => id === "broken",
};
const all = Object.keys(days);

describe("🏠 أجهزتي", () => {
  it("«تنتهي قريبًا»: just ended or ending within 3 days - not what ended long ago, nor a broken one", () => {
    expect(all.filter((id) => inRepTile(id, "soon", facts))).toEqual(["tonight", "soon", "today", "week"]);
  });

  it("«عليها دين»: one currency still owed is enough; paid more is not a debt", () => {
    expect(all.filter((id) => inRepTile(id, "debt", facts))).toEqual(["later"]);
  });

  it("counts what a tap on each tile shows", () => {
    expect(repTileCounts(all, facts)).toEqual({ soon: 4, debt: 1, login: 2 });
    expect(repTileCounts([], facts)).toEqual({ soon: 0, debt: 0, login: 0 });
  });

  it("the nearest end first, and the long ended, undated and broken under them", () => {
    expect(byNearestEnd(all.map((id) => ({ id })), facts).map((x) => x.id)).toEqual(["week", "today", "tonight", "soon", "later", "none", "old", "older", "broken"]);
  });
});
