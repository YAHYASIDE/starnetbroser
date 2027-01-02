// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { collectAppData, restoreAppData } from "./accountBackup";
import { isLinkedKey } from "./deviceLink";
import { addFact, addWay, factByCode, factCode, factsFull, forgetFact, forgetWay, KLAS_FACTS_KEY, KLAS_WAYS_KEY, loadFacts, loadWays, MAX_FACTS, updateFacts, type KlasFact } from "./klasMemory";

beforeEach(() => window.localStorage.clear());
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

describe("☁️ what he taught is not lost with the phone", () => {
  const old = [{ id: "f1", text: "سعر الشهر 4500", at: "2026-12-30T10:00:00Z" }];

  it("what was taught before comes in once, and a forgotten one does not come back", () => {
    window.localStorage.setItem("starnet.klasFacts", JSON.stringify(old));
    window.localStorage.setItem("starnet.klasWays", JSON.stringify([{ id: "w1", task: "تجربة", steps: ["👆 زر"], at: "" }]));
    expect(loadFacts().map((f) => f.text)).toEqual(["سعر الشهر 4500"]);
    expect(loadWays()).toHaveLength(1);
    updateFacts((l) => forgetFact(l, "f1"));
    expect(loadFacts()).toEqual([]);
    expect(window.localStorage.getItem("starnet.klasFacts")).toContain("f1"); // the older build still reads its own
  });

  it("is joined to what the team's phone sent first", () => {
    window.localStorage.setItem(KLAS_FACTS_KEY, JSON.stringify([{ id: "f2", text: "من هاتف آخر", at: "" }]));
    window.localStorage.setItem("starnet.klasFacts", JSON.stringify(old));
    expect(loadFacts().map((f) => f.id)).toEqual(["f1", "f2"]);
  });

  it("is in the backup and comes back on a new phone; the link carries it", () => {
    updateFacts((l) => addFact(l, "سالم يفضّل بنكيلي"));
    const backup = collectAppData(window.localStorage);
    window.localStorage.clear();
    restoreAppData(window.localStorage, backup);
    expect(loadFacts().map((f) => f.text)).toEqual(["سالم يفضّل بنكيلي"]);
    expect([KLAS_FACTS_KEY, KLAS_WAYS_KEY].every(isLinkedKey)).toBe(true);
  });

  it("full: nothing is dropped alone, and a fact is found by its code", () => {
    let list: KlasFact[] = [];
    for (let i = 0; i < MAX_FACTS; i++) list = addFact(list, `معلومة ${i}`);
    expect(factsFull(list)).toBe(true);
    expect(addFact(list, "جديدة")).toBe(list);
    const f = { id: "f1234567ab1c2", text: "x", at: "" };
    expect(factByCode([f], `#${factCode(f)}`)).toBe(f);
    expect(factByCode([f], "")).toBeUndefined();
  });
});
