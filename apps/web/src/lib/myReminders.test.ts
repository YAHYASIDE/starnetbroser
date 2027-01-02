// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addReminder,
  asDeviceReminder,
  dayFromNow,
  deleteReminder,
  doneReminder,
  dueReminders,
  editReminder,
  isMyReminder,
  loadMyReminders,
  MAX_ALARMS,
  moveDeviceReminders,
  MY_REMINDERS_CHANGED,
  MY_REMINDERS_KEY,
  openReminders,
  putOffReminder,
  reminderAlarms,
  reminderAt,
  reminderFields,
  reminderProblem,
  remindersOf,
  reminderTargetHref,
  reopenReminder,
  updateMyReminders,
  wantsDueReminders,
  type MyReminder,
} from "./myReminders";

const NOW = new Date(2026, 11, 28, 10, 0).getTime();
const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).getTime();
const one = (over: Partial<MyReminder> = {}): MyReminder => ({ id: "mr-1", kind: "device", targetId: "d1", name: "DEMO 1", at: at(30, 9), note: "اتصل", createdAt: "2026-12-28T10:00:00.000Z", ...over });

describe("the form", () => {
  it("reads the date and the hour on this phone's clock, both ways", () => {
    expect(reminderAt("2026-12-30", "09:00")).toBe(at(30, 9));
    expect(reminderFields(at(30, 9))).toEqual({ date: "2026-12-30", time: "09:00" });
    expect(reminderAt("2026-02-31", "09:00")).toBeNull();
    expect(reminderAt("", "09:00")).toBeNull();
    expect(dayFromNow(1, NOW)).toBe("2026-12-29");
    expect(dayFromNow(7, NOW)).toBe("2027-01-04");
  });
  it("says what is missing: the date, the hour (he picks it each time), a past time, the note", () => {
    expect(reminderProblem({ date: "", time: "09:00", note: "x" }, NOW)).toBe("اختر التاريخ");
    expect(reminderProblem({ date: "2026-12-30", time: "", note: "x" }, NOW)).toBe("اختر الساعة");
    expect(reminderProblem({ date: "2026-12-28", time: "09:00", note: "x" }, NOW)).toMatch(/مضى/);
    expect(reminderProblem({ date: "2026-12-30", time: "09:00", note: "  " }, NOW)).toBe("اكتب الملاحظة");
    expect(reminderProblem({ date: "2026-12-28", time: "10:01", note: "x" }, NOW)).toBeNull();
  });
});

describe("the records", () => {
  it("adds one with who wrote it, edits, puts off, ends and brings it back", () => {
    let list = addReminder([], { kind: "client", targetId: "c1", name: " زبون ", at: at(30, 9), note: " يدفع " }, NOW, "هاتف 1");
    const id = list[0]!.id;
    expect(list[0]).toMatchObject({ kind: "client", targetId: "c1", name: "زبون", note: "يدفع", by: "هاتف 1" });
    expect(isMyReminder(id)).toBe(true);
    expect(isMyReminder("rem-1")).toBe(false);
    list = editReminder(list, id, { at: at(31, 17), note: "غدًا" });
    expect(list[0]).toMatchObject({ at: at(31, 17), note: "غدًا" });
    list = putOffReminder(list, id, NOW);
    expect(list[0]!.at).toBe(at(29, 17));
    list = doneReminder(list, id, NOW, "هاتف 2");
    expect(list[0]).toMatchObject({ doneBy: "هاتف 2" });
    // a second phone tapping later does not rewrite who did it
    expect(doneReminder(list, id, NOW + 5000, "هاتف 3")[0]).toMatchObject({ doneBy: "هاتف 2" });
    expect(reopenReminder(list, id)[0]).not.toHaveProperty("doneAt");
    expect(deleteReminder(list, id)).toEqual([]);
  });
  it("lists one target's reminders only", () => {
    const list = [one(), one({ id: "mr-2", doneAt: "2026-12-28T11:00:00.000Z" }), one({ id: "mr-3", kind: "client" }), one({ id: "mr-4", targetId: "d2" })];
    const mine = remindersOf(list, "device", "d1");
    expect(mine.open.map((r) => r.id)).toEqual(["mr-1"]);
    expect(mine.done.map((r) => r.id)).toEqual(["mr-2"]);
  });
  it("goes with a merged device, and only a device", () => {
    const list = [one(), one({ id: "mr-2", kind: "client" })];
    const moved = moveDeviceReminders(list, "d1", { id: "d9", name: "DEMO 9" });
    expect(moved.map((r) => [r.targetId, r.name])).toEqual([["d9", "DEMO 9"], ["d1", "DEMO 1"]]);
    expect(moveDeviceReminders(list, "d5", { id: "d9", name: "DEMO 9" })).toBe(list);
  });
});

describe("where it shows", () => {
  const list = [one({ id: "mr-late", at: at(26, 9) }), one({ id: "mr-tonight", at: at(28, 21) }), one({ id: "mr-tomorrow", at: at(29, 0) }), one({ id: "mr-done", at: at(27, 9), doneAt: "2026-12-27T10:00:00.000Z" })];
  it("waits on the home page from the start of its day until it is done", () => {
    expect(dueReminders(list, NOW).map((r) => r.id)).toEqual(["mr-late", "mr-tonight"]);
    expect(dueReminders(list, at(29, 0)).map((r) => r.id)).toEqual(["mr-late", "mr-tonight", "mr-tomorrow"]);
  });
  it("is a line on the device's card, never a customer's on a device", () => {
    expect(asDeviceReminder(one())).toMatchObject({ accountId: "d1", device: "DEMO 1", fired: false });
    expect(asDeviceReminder(one({ kind: "client" })).accountId).toBe("");
  });
  it("opens the right page", () => {
    expect(wantsDueReminders("?reminders=1")).toBe(true);
    expect(wantsDueReminders("?q=1")).toBe(false);
    expect(reminderTargetHref("client", "زبون 1")).toBe(`/clients?q=${encodeURIComponent("زبون 1")}`);
    expect(reminderTargetHref("device", "DEMO 1")).toBe("/?q=DEMO%201");
  });
  it("sets the phone's alarms for the open ones, soonest first, not too many", () => {
    expect(reminderAlarms(list).map((a) => a.id)).toEqual(["mr-late", "mr-tonight", "mr-tomorrow"]);
    expect(reminderAlarms(list)[0]).toEqual({ id: "mr-late", at: at(26, 9), device: "DEMO 1", note: "اتصل", route: "/?reminders=1" });
    expect(reminderAlarms(Array.from({ length: 150 }, (_, i) => one({ id: `mr-${i}` })))).toHaveLength(MAX_ALARMS);
  });
});

describe("the store", () => {
  beforeEach(() => window.localStorage.clear());
  it("changes what is stored now, and tells the screens", () => {
    const heard = vi.fn();
    window.addEventListener(MY_REMINDERS_CHANGED, heard);
    window.localStorage.setItem(MY_REMINDERS_KEY, JSON.stringify([one({ id: "mr-other" })]));
    expect(updateMyReminders((l) => [...l, one()])).toBe(true);
    expect(loadMyReminders().map((r) => r.id)).toEqual(["mr-other", "mr-1"]);
    updateMyReminders((l) => l);
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(MY_REMINDERS_CHANGED, heard);
  });
  it("starts again from a broken store", () => {
    window.localStorage.setItem(MY_REMINDERS_KEY, "{oops");
    expect(loadMyReminders()).toEqual([]);
    expect(openReminders(loadMyReminders())).toEqual([]);
  });
});
