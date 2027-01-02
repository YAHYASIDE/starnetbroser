import { describe, expect, it } from "vitest";
import { byName, searchOptions } from "./searchOptions";

const LIST = [
  { id: "1", name: "محمد سالم", hint: "22290000001" },
  { id: "2", name: "سالم أحمد", hint: "22290000002" },
  { id: "3", name: "فاطمة", hint: "23590000003" },
  { id: "4", name: "سالم" },
];
const ids = (q: string, limit?: number) => searchOptions(LIST, q, limit).shown.map((o) => o.id);

describe("searchOptions", () => {
  it("lists all, up to the limit, when nothing is typed", () => {
    expect(ids("")).toEqual(["1", "2", "3", "4"]);
    expect(searchOptions(LIST, " ", 3)).toEqual({ shown: LIST.slice(0, 3), more: 1 });
  });
  it("puts names that start with the words first", () => expect(ids("سالم")).toEqual(["2", "4", "1"]));
  it("finds words in any order and forgives the letters' forms", () => {
    expect(ids("احمد سالم")).toEqual(["2"]);
    expect(ids("فاطمه")).toEqual(["3"]);
  });
  it("finds by a part of the phone", () => expect(ids("90000003")).toEqual(["3"]));
  it("counts what fits but is not shown", () => expect(searchOptions(LIST, "سالم", 1)).toEqual({ shown: [LIST[1]], more: 2 }));
  it("finds nothing for other words", () => expect(searchOptions(LIST, "زينب")).toEqual({ shown: [], more: 0 }));
});

it("byName sorts a copy", () => {
  expect(byName(LIST).map((o) => o.id)).toEqual(["4", "2", "3", "1"]);
  expect(LIST[0]!.id).toBe("1");
});
