import { describe, expect, it } from "vitest";
import { leftText, parseSignInRun, planSignIns, repDevicesToTell, repSignInText, REP_ASK_AGAIN_MS, runCounts, runHoursText, runIsOn, runLine, signedToSend, triedLast, type SignInDevice } from "./signInRun";

// Fake values only.
const DOMAIN = "demo-domain.example";
const dev = (id: string, x: Partial<SignInDevice> = {}): SignInDevice => ({ id, name: `جهاز ${id}`, expectedEmail: `${id}@${DOMAIN}`, starlinkAccountEmail: "", starlinkPassword: "DemoPass-1", ...x });
const all = (list: SignInDevice[]) => new Set(list.map((d) => d.id));

describe("🔑 which devices the run signs in", () => {
  it("only his own with a saved password and an address on his domain; the rest is left and named", () => {
    const list = [
      dev("a"),
      dev("b", { starlinkPassword: "" }),
      dev("c", { expectedEmail: "c@other.example" }),
      dev("d", { representativeId: "r1" }),
      dev("e", { archivedAt: "2026-01-01" }),
      dev("f", { deletedAt: "2026-01-01" }),
      dev("g", { expectedEmail: "", starlinkAccountEmail: `G@${DOMAIN}` }),
      dev("h", { representativeId: "r1", starlinkPassword: "" }),
    ];
    const plan = planSignIns([...list, dev("signed-in")], all(list), DOMAIN, () => null);
    expect(plan.ready.map((j) => j.id)).toEqual(["a", "g"]);
    expect(plan.ready[1]!.email).toBe(`g@${DOMAIN}`);
    expect(plan.noPassword.map((j) => j.id)).toEqual(["b"]);
    expect(plan.otherMail.map((j) => j.id)).toEqual(["c"]);
    expect(plan.reps.r1!.map((j) => j.id)).toEqual(["d", "h"]);
    const text = leftText(plan, () => "سالم");
    expect(text).toContain("بلا كلمة سر محفوظة (1): جهاز b");
    expect(text).toContain("سالم (2)");
    expect(text).not.toContain("DemoPass");
  });

  it("the nearest end first, then the stopped ones, then those without a date", () => {
    const list = [dev("none"), dev("old"), dev("far"), dev("near"), dev("stopped")];
    const days: Record<string, number | null> = { none: null, old: -40, far: 20, near: 1, stopped: -2 };
    expect(planSignIns(list, all(list), DOMAIN, (id) => days[id]!).ready.map((j) => j.id)).toEqual(["near", "far", "stopped", "old", "none"]);
  });

  it("what failed last time comes last", () => {
    const ready = planSignIns([dev("a"), dev("b"), dev("c")], new Set(["a", "b", "c"]), DOMAIN, () => null).ready;
    const run = parseSignInRun(JSON.stringify({ startedAt: 1, total: 1, state: "done", items: [{ id: "a", name: "a", outcome: "wrongPassword", at: 2 }] }));
    expect(triedLast(ready, run).map((j) => j.id)).toEqual(["b", "c", "a"]);
    expect(triedLast(ready, null)).toEqual(ready);
  });

  it("how long it takes", () => {
    expect(runHoursText(3)).toBe("نحو 4 دقيقة");
    expect(runHoursText(212)).toBe("نحو 7 ساعات");
  });
});

describe("🔔 the rep's message", () => {
  it("one device by name; many in one list; the same device not again within three days", () => {
    expect(repSignInText(["جهاز 1"])).toContain("سجّل الدخول في جهازك «جهاز 1»");
    const many = repSignInText(Array.from({ length: 60 }, (_, i) => `جهاز رقم ${i}`));
    expect(many).toContain("(60)");
    expect(many).toContain("و20 غيرها");
    expect(many.length).toBeLessThan(2000);
    const list = [{ id: "a", name: "a" }, { id: "b", name: "b" }];
    const now = 10 * REP_ASK_AGAIN_MS;
    expect(repDevicesToTell(list, { a: now - 1000 }, now).map((d) => d.id)).toEqual(["b"]);
    expect(repDevicesToTell(list, { a: now - REP_ASK_AGAIN_MS }, now)).toHaveLength(2);
    expect(repDevicesToTell(list, undefined, now)).toHaveLength(2);
  });
});

describe("the run as the phone tells it", () => {
  const base = { startedAt: 1, total: 4, trial: false, state: "running", current: "جهاز 3", until: 0, alive: true, items: [{ id: "a", name: "a", outcome: "ok", at: 1 }, { id: "b", name: "b", outcome: "already", at: 1 }, { id: "c", name: "c", outcome: "noCode", at: 1 }], signed: { a: 5 } };
  const clock = () => "02:10";
  it("running, resting, stopped, and ended by the phone", () => {
    const run = parseSignInRun(JSON.stringify(base))!;
    expect(runCounts(run)).toEqual({ good: 2, bad: 1, left: 1 });
    expect(runIsOn(run)).toBe(true);
    expect(runLine(run, clock)).toContain("جهاز 3");
    expect(runLine(parseSignInRun(JSON.stringify({ ...base, state: "rest", until: 9 }))!, clock)).toContain("02:10");
    const cut = parseSignInRun(JSON.stringify({ ...base, alive: false }))!;
    expect(cut.state).toBe("cut");
    expect(runIsOn(cut)).toBe(false);
    expect(runLine(parseSignInRun(JSON.stringify({ ...base, state: "done", stop: "human", alive: false }))!, clock)).toContain("إنسان");
  });
  it("nothing yet, or unreadable", () => {
    expect(parseSignInRun("{}")).toBeNull();
    expect(parseSignInRun("x")).toBeNull();
  });
  it("a sign-in goes to the team once", () => {
    const day = 24 * 60 * 60 * 1000;
    expect(signedToSend({ a: 10 * day, b: 10 * day, c: day }, { b: { at: 10 * day + 1 } }, 10 * day + 5)).toEqual(["a"]);
  });
});
