import { describe, expect, it } from "vitest";
import { addFact, addWay, forgetFact, forgetWay } from "./klasMemory";
import { klasSystem } from "./klasKnowledge";

// Fake names only.
describe("facts he teaches", () => {
  it("adds once, forgets by id", () => {
    const list = addFact(addFact([], "سعر الشهر 4500 أوقية"), "سعر الشهر 4500 أوقية");
    expect(list).toHaveLength(1);
    expect(forgetFact(list, list[0]!.id)).toEqual([]);
  });
});

describe("🧠 how a job is done", () => {
  const at = new Date("2026-12-29T10:00:00Z");
  it("kept once per job; what he showed himself is not replaced by what it worked out alone; and it goes with every message", () => {
    let list = addWay([], "إضافة زبون", ["👆 إضافة زبون", " ", "✍️ الاسم"], false, at);
    list = addWay(list, "اضافة زبون", ["📄 /clients", "👆 إضافة زبون"], true, at);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ shown: true, steps: ["📄 /clients", "👆 إضافة زبون"] });
    expect(addWay(list, "إضافة زبون", ["👆 غيره"], false, at)).toBe(list);
    expect(addWay(list, " ", ["👆 غيره"])).toBe(list);
    const system = klasSystem([], "2026-12-29", list);
    expect(system).toContain("★ اضافة زبون: 📄 /clients ← 👆 إضافة زبون");
    expect(forgetWay(list, list[0]!.id)).toEqual([]);
  });
});
