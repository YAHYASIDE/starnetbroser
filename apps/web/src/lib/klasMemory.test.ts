import { describe, expect, it } from "vitest";
import { addFact, foldKlas, forgetFact, learnSkill, matchSkill, skillFrom, wantsKlas } from "./klasMemory";

// Fake names only.
describe("«كلاص» learns a command's shape from what Claude did, then runs it without Claude", () => {
  it("turns the command's words into slots and fills them for a new command", () => {
    const skill = skillFrom("كم على محمد", [{ tool: "find_customer", args: { name: "محمد" } }])!;
    expect(skill.template).toBe("كم علي {1}");
    const got = matchSkill([skill], "يا كلاص كم على سالم")!;
    expect(got.calls).toEqual([{ tool: "find_customer", args: { name: "سالم" } }]);
    expect(matchSkill([skill], "كم في الكاش")).toBeNull();
  });

  it("amounts become slots too, and come back as numbers", () => {
    const skill = skillFrom("سجل دفعة 5000 من محمد", [{ tool: "record_payment", args: { who: "محمد", amount: 5000, currency: "MRU" } }])!;
    const got = matchSkill([skill], "سجل دفعة 12000 من علي")!;
    expect(got.calls[0]!.args).toEqual({ who: "علي", amount: 12000, currency: "MRU" });
  });

  it("does not learn an answer that depended on words the command doesn't have", () => {
    expect(skillFrom("كم عليه", [{ tool: "find_customer", args: { name: "محمد" } }])).toBeNull();
    expect(skillFrom("الكاش", [])).toBeNull();
  });

  it("a newer skill of the same shape replaces the old one", () => {
    const a = skillFrom("كم على محمد", [{ tool: "find_customer", args: { name: "محمد" } }]);
    const b = skillFrom("كم على علي", [{ tool: "records_question", args: { kind: "owe", name: "علي" } }]);
    const list = learnSkill(learnSkill([], a), b);
    expect(list).toHaveLength(1);
    expect(list[0]!.calls[0]!.tool).toBe("records_question");
  });

  it("drops his calling name", () => {
    expect(foldKlas("يا كلاص افتح الزبائن")).toBe("افتح الزبائن");
    expect(foldKlas("كلاس، المدينين")).toBe("المدينين");
  });
});

describe("facts he teaches", () => {
  it("adds once, forgets by id", () => {
    const list = addFact(addFact([], "سعر الشهر 4500 أوقية"), "سعر الشهر 4500 أوقية");
    expect(list).toHaveLength(1);
    expect(forgetFact(list, list[0]!.id)).toEqual([]);
  });
});

describe("an order to do something goes to «كلاص», a question does not", () => {
  it("reads the first word", () => {
    expect(wantsKlas("اكتب لسالم أن اشتراكه ينتهي غدا")).toBe(true);
    expect(wantsKlas("يا كلاص أرسل لمحمد تذكيرًا")).toBe(true);
    expect(wantsKlas("سجّل دفعة 5000 من علي")).toBe(true);
    expect(wantsKlas("ذكرني غدا بسالم")).toBe(true);
    expect(wantsKlas("من ينتهي غدا")).toBe(false);
    expect(wantsKlas("كم على محمد")).toBe(false);
    expect(wantsKlas("سجلات")).toBe(false);
  });
});

import { addWay, forgetWay } from "./klasMemory";
import { klasSystem, withScreen } from "./klasKnowledge";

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
    expect(withScreen("سجّل", "صفحة /")).toContain("<his_screen_now>");
    expect(forgetWay(list, list[0]!.id)).toEqual([]);
  });
});
