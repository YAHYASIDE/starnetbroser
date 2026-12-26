import { describe, expect, it } from "vitest";
import { duplicateMark, duplicatesByDevice, duplicatesSummary, findDuplicates, normalizeName } from "./duplicateDevices";

const dev = (id: string, name: string, email = "", extra: object = {}) => ({ id, name, expectedEmail: email, ...extra });

describe("🔁 the duplicated devices (his Nov 28 2026)", () => {
  const accounts = [
    dev("a", "Hamatni", "hammatni3010@gmail.com"),
    dev("b", "حماتني", "HAMMATNI3010@gmail.com "),
    dev("c", "أبو زيد", "agabouzayd@gmail.com"),
    dev("d", "ابو زيد", "other@gmail.com"),
    dev("e", "Alone", "alone@gmail.com"),
    dev("f", "Hamatni", "gone@gmail.com", { deletedAt: "2026-11-01" }),
    dev("g", "x", "x@gmail.com"),
    dev("h", "x", "y@gmail.com"),
  ];

  it("the same email (any case / spaces) and the same name (Arabic forms joined) - deleted devices and one-letter names ignored", () => {
    const groups = findDuplicates(accounts as never);
    expect(groups.filter((g) => g.kind === "email").map((g) => g.ids)).toEqual([["a", "b"]]);
    expect(groups.filter((g) => g.kind === "name").map((g) => g.ids)).toEqual([["c", "d"]]);
    expect(normalizeName("أبو  زيد!")).toBe("ابوزيد");
  });

  it("the mark says where else, the summary counts", () => {
    const groups = findDuplicates(accounts as never);
    const by = duplicatesByDevice(groups);
    const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? "";
    expect(duplicateMark("a", by, nameOf)).toBe("🔁 مكرر · نفس الإيميل في: حماتني");
    expect(duplicateMark("c", by, nameOf)).toBe("🔁 مكرر · نفس الاسم في: ابو زيد");
    expect(duplicateMark("e", by, nameOf)).toBeNull();
    expect(duplicateMark(undefined, by, nameOf)).toBeNull();
    expect(duplicatesSummary(groups)).toBe("🔁 1 إيميل مكرر · 1 اسم مكرر");
    expect(duplicatesSummary([])).toBeNull();
  });
});
