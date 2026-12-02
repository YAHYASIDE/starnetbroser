import { describe, expect, it } from "vitest";
import { addLongTask, parseLongTasks, worstTasks } from "./longTasks";

describe("longTasks", () => {
  it("ignores short ones and keeps the newest 40", () => {
    expect(addLongTask([], { at: 1, ms: 50, page: "/" })).toEqual([]);
    let list = [] as ReturnType<typeof parseLongTasks>;
    for (let i = 0; i < 50; i++) list = addLongTask(list, { at: i, ms: 300, page: "/" });
    expect(list).toHaveLength(40);
    expect(list[0]!.at).toBe(49);
  });
  it("orders the worst first with their share", () => {
    const w = worstTasks([{ at: 1, ms: 300, page: "/a" }, { at: 2, ms: 900, page: "/b" }]);
    expect(w[0]!.task.page).toBe("/b");
    expect(Math.round(w[0]!.share * 100)).toBe(75);
  });
  it("parses a damaged value as empty", () => {
    expect(parseLongTasks("nope")).toEqual([]);
    expect(parseLongTasks('[{"at":1,"ms":2,"page":"/"},5]')).toHaveLength(1);
  });
});
