// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KLAS_LESSONS_KEY, lessonsRound, loadKeptLessons, planLessons, type Lesson } from "./klasLessons";

const lesson = (id: string, name = id): Lesson => ({ id, name, createdAt: 1, steps: [{ kind: "tap", label: "Next" }] });
const NOW = "2027-01-02T10:00:00.000Z";

describe("📚 a lesson and its copy", () => {
  it("a new one goes in the store; one from another phone goes in the files", () => {
    const plan = planLessons([lesson("a")], [{ id: "b", lesson: lesson("b") }], ["a"], NOW);
    expect(plan.kept.map((k) => k.id)).toEqual(["b", "a"]);
    expect(plan.put.map((l) => l.id)).toEqual(["b"]);
    expect(plan.remove).toEqual([]);
  });
  it("deleted here: written down as deleted; deleted there: removed here", () => {
    expect(planLessons([], [{ id: "a", lesson: lesson("a") }], ["a"], NOW).kept).toEqual([{ id: "a", deletedAt: NOW }]);
    expect(planLessons([lesson("a")], [{ id: "a", deletedAt: NOW }], ["a"], NOW)).toMatchObject({ remove: ["a"], changed: false });
  });
  it("an older backup that lacks it does not delete it", () => {
    const plan = planLessons([lesson("a")], [], ["a"], NOW);
    expect(plan.remove).toEqual([]);
    expect(plan.kept.map((k) => k.id)).toEqual(["a"]);
  });
  it("one that is there and cannot be read is not taken for deleted", () => {
    expect(planLessons([], [{ id: "a", lesson: lesson("a") }], ["a"], NOW, ["a"])).toMatchObject({ changed: false, put: [], remove: [] });
  });
  it("nothing changed = nothing written", () => {
    expect(planLessons([lesson("a")], [{ id: "a", lesson: lesson("a") }], ["a"], NOW).changed).toBe(false);
  });
});

describe("🔗 with the phone's files", () => {
  let files: Map<string, Lesson>;
  const phone = (broken = false) =>
    ((window as unknown as Record<string, unknown>).StarnetLinkBg = {
      klasScreen: (arg: string) => {
        const ask = (JSON.parse(arg) as { lessons: { do: string; id?: string; lesson?: Lesson } }).lessons;
        if (ask.do === "put") files.set(ask.lesson!.id, ask.lesson!);
        if (ask.do === "remove") files.delete(ask.id!);
        return JSON.stringify({ on: true, lessons: ask.do === "list" ? (broken ? {} : { list: [...files.values()], ids: [...files.keys()] }) : { ok: true } });
      },
    });
  beforeEach(() => {
    window.localStorage.clear();
    files = new Map();
    phone();
  });

  it("a new phone with the backup gets his lessons; deleting one there takes it off the first", async () => {
    files.set("a", lesson("a"));
    await lessonsRound();
    const shared = window.localStorage.getItem(KLAS_LESSONS_KEY)!;
    // the other phone
    window.localStorage.clear();
    files = new Map();
    window.localStorage.setItem(KLAS_LESSONS_KEY, shared);
    await lessonsRound();
    expect([...files.keys()]).toEqual(["a"]);
    files.delete("a");
    await lessonsRound();
    expect(loadKeptLessons()).toMatchObject([{ id: "a", deletedAt: expect.any(String) }]);
    await lessonsRound();
    expect(files.size).toBe(0);
  });

  it("files that cannot be read now: nothing changes", async () => {
    files.set("a", lesson("a"));
    await lessonsRound();
    const before = window.localStorage.getItem(KLAS_LESSONS_KEY);
    phone(true);
    await lessonsRound();
    expect(window.localStorage.getItem(KLAS_LESSONS_KEY)).toBe(before);
  });

  it("never on a rep's phone", async () => {
    const mode = await import("./repMode");
    const spy = vi.spyOn(mode, "isRepWorkspace").mockReturnValue(true);
    files.set("a", lesson("a"));
    await lessonsRound();
    expect(window.localStorage.getItem(KLAS_LESSONS_KEY)).toBeNull();
    spy.mockRestore();
  });
});
