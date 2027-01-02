// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { closeLostTasks, endTask, keepTask, loadTasks, newTask, startStep, stepWords, taskAdvice, taskWords, whyOf } from "./klasTasks";

beforeEach(() => window.localStorage.clear());

describe("🧾 the record of a job", () => {
  it("keeps no secret, no whole number", () => {
    expect(taskWords("كلمة المرور: DemoPass-9 للزبون 22000001")).toBe("كلمة المرور: ••• للزبون …001");
    expect(taskWords("المفتاح sk-ant-demo-abcdefgh123")).not.toContain("demo-abc");
    expect(taskWords("4111 1111 1111 1111")).toBe("•••");
    expect(taskWords("أ".repeat(500))).toHaveLength(90);
    expect(whyOf(new TypeError("x is not a function"))).toBe("TypeError: x is not a function");
  });

  it("a record seen again = saved, safe to go on; not seen = look first", () => {
    const t = newTask("j1", "سجّل");
    const s = startStep(t, "record_payment")!;
    Object.assign(s, { state: "ok", record: { kind: "payment", id: "p1" }, saved: true });
    expect(endTask(t, "done")).toMatchObject({ state: "done", check: "saved" });
    expect(endTask(t, "failed", "لا اتصال")).toMatchObject({ why: "لا اتصال", resume: { after: 1, safe: true } });
    s.saved = false;
    const bad = endTask(t, "failed");
    expect(bad).toMatchObject({ check: "unsure", resume: { safe: false } });
    expect(taskAdvice(bad)).toContain("راجع");
    expect(stepWords(s)).toContain("لم يتأكد");
  });

  it("money left open by a closed phone is never called safe", () => {
    const t = newTask("j1", "سجّل");
    startStep(t, "phone_look")!.state = "ok";
    startStep(t, "record_payment");
    keepTask(t);
    closeLostTasks();
    expect(loadTasks()[0]).toMatchObject({ state: "interrupted", check: "unsure", resume: { after: 1, safe: false } });
  });

  it("nothing recorded = nothing to check; a refused payment too", () => {
    const t = newTask("j1", "اقرأ");
    startStep(t, "read_data")!.state = "ok";
    startStep(t, "record_payment")!.state = "ok"; // he said it is the same one
    expect(endTask(t, "done").check).toBe("none");
  });

  it("keeps the last 50 jobs, and a change is kept even in a very long one", () => {
    for (let i = 0; i < 60; i++) keepTask(newTask(`j${i}`, "x"));
    expect(loadTasks()).toHaveLength(50);
    expect(loadTasks()[0]!.id).toBe("j59");
    const t = newTask("long", "x");
    for (let i = 0; i < 45; i++) startStep(t, "phone_look");
    expect(startStep(t, "add_expense")).not.toBeNull();
    expect(t.steps).toHaveLength(40);
    expect(t.more).toBe(6);
  });
});
