// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { deleteFollowUp, loadFollowUps, moveDeviceFollowUps, openFollowUps, parseFollowUp, followUpHref, reminderNote, reminderOf, reminderTarget, safeWords, saveFollowUp, setTurn, sortFollowUps, updateFollowUps, whereStopped, type FollowUp } from "./followUps";
import { doneReminder, remindFollowUp } from "./myReminders";

const T = Date.parse("2026-12-31T10:00:00Z");
const made = (list: FollowUp[], input: Parameters<typeof saveFollowUp>[1], now = T) => saveFollowUp(list, input, now, "")!;

beforeEach(() => window.localStorage.clear());

describe("💬 one file per open problem", () => {
  it("keeps what each side said once, and changes only what is given", () => {
    const a = made([], { deviceId: "d1", name: "جهاز تجريبي", problem: "متوقف", goal: "استبدال الطبق", lastUs: "أعدنا التشغيل", turn: "them" });
    expect(a.saved).toMatchObject({ with: "support", turn: "them", goal: "استبدال الطبق" });
    const b = made(a.list, { id: a.saved.id, lastThem: "أرسلوا صورة", lastUs: "أعدنا التشغيل", next: "نرسل الصورة", turn: "us" }, T + 1000);
    expect(b.list).toHaveLength(1);
    expect(b.saved.log!.map((l) => [l.who, l.text])).toEqual([["us", "أعدنا التشغيل"], ["them", "أرسلوا صورة"]]);
    expect(b.saved).toMatchObject({ problem: "متوقف", goal: "استبدال الطبق", name: "جهاز تجريبي" });
    expect(whereStopped(b.saved)).toContain("أرسلوا صورة");
    const c = made(b.list, { id: a.saved.id, goal: "", problem: "" });
    expect(c.saved.goal).toBeUndefined();
    expect(c.saved.problem).toBe("متوقف");
    expect(saveFollowUp(c.list, { id: "gone", problem: "x" })).toBeNull();
    expect(saveFollowUp([], { name: "بلا مشكلة" })).toBeNull();
  });

  it("ours first, the longest waiting on top, the closed last", () => {
    let list = made([], { name: "أ", problem: "1", turn: "them" }, T).list;
    list = made(list, { name: "ب", problem: "2", turn: "us" }, T + 2000).list;
    list = made(list, { name: "ج", problem: "3", turn: "us" }, T + 1000).list;
    list = made(list, { name: "د", problem: "4", turn: "done" }, T).list;
    expect(sortFollowUps(list).map((f) => f.name)).toEqual(["ج", "ب", "أ", "د"]);
    expect(openFollowUps(list)).toHaveLength(3);
    const closed = setTurn(list, list[0]!.id, "done", T + 9000);
    expect(openFollowUps(closed)).toHaveLength(2);
    expect(closed[0]!.updatedAt).toBe(new Date(T + 9000).toISOString());
    expect(deleteFollowUp(list, list[0]!.id)).toHaveLength(3);
  });

  it("no card, login code or password is kept; a ticket's number is", () => {
    expect(safeWords("بطاقتي 4242 4242 4242 4242 شكرًا")).not.toContain("4242");
    expect(safeWords("رمز التحقق هو 482913")).not.toContain("482913");
    expect(safeWords("كلمة المرور: DemoPass-1")).not.toContain("DemoPass-1");
    expect(safeWords("التذكرة 3100000012345")).toContain("3100000012345");
    expect(safeWords("KIT00DEMO001")).toBe("KIT00DEMO001");
  });

  it("follows its device when two are merged, and is stored for the team", () => {
    const { list, saved } = made([], { deviceId: "d2", name: "قديم", problem: "x" });
    expect(moveDeviceFollowUps(list, "d2", { id: "d1", name: "جديد" })[0]).toMatchObject({ id: saved.id, deviceId: "d1", name: "جديد" });
    expect(moveDeviceFollowUps(list, "d9", { id: "d1", name: "جديد" })).toBe(list);
    let told = 0;
    window.addEventListener("starnet:follow-ups", () => told++);
    expect(updateFollowUps(() => list)).toBe(true);
    expect([loadFollowUps().length, told]).toEqual([1, 1]);
    expect(parseFollowUp(new URL(followUpHref(saved.id), "https://x").search)).toBe(saved.id);
  });
});

describe("⏰ its reminder", () => {
  it("is one: a new day takes the place of the old, and null ends it", () => {
    const { saved } = made([], { deviceId: "d1", name: "جهاز", problem: "متوقف", next: "نسألهم عن الشحنة" });
    const target = reminderTarget(saved);
    let list = remindFollowUp([], { ...target, at: T + 1000, note: reminderNote(saved), followId: saved.id }, T);
    list = remindFollowUp(list, { ...target, at: T + 5000, note: reminderNote(saved), followId: saved.id }, T);
    expect(list).toHaveLength(1);
    expect(reminderOf(list, saved.id)).toMatchObject({ at: T + 5000, kind: "device", targetId: "d1", note: "💬 دعم ستارلينك: نسألهم عن الشحنة" });
    const done = doneReminder(list, list[0]!.id);
    expect(reminderOf(done, saved.id)).toBeUndefined();
    expect(remindFollowUp(done, { ...target, at: null, note: "", followId: saved.id }, T)).toBe(done);
    expect(remindFollowUp(list, { ...target, at: null, note: "", followId: saved.id }, T)).toEqual([]);
  });
});
