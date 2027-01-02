import { describe, expect, it } from "vitest";
import { archiveOf, cleanPics, picKey, receiptsWord } from "./receiptArchive";
import type { ReceiptCheck } from "./receiptChecks";

const check = (id: string, at: Date, ref: string): ReceiptCheck => ({ id, at: at.toISOString(), ref, bank: "bankily", level: "ok", why: [], phone: "p1" });

describe("🗂️ the receipts by month and day", () => {
  it("newest first, a receipt under the day of its first check", () => {
    const list = archiveOf([
      check("a", new Date(2026, 11, 31, 23, 50), "REF000001"),
      check("b", new Date(2027, 0, 1, 0, 10), "REF000002"),
      check("c", new Date(2027, 0, 1, 9, 0), "REF000003"),
      // looked at again the next day, on another phone
      check("d", new Date(2027, 0, 2, 9, 0), "ref-000001"),
    ]);
    expect(list.map((m) => [m.month, m.label, m.count])).toEqual([
      ["2027-01", "يناير 2027", 2],
      ["2026-12", "ديسمبر 2026", 1],
    ]);
    expect(list[0]!.days.map((d) => [d.day, d.label, d.items.map((i) => i.id)])).toEqual([["2027-01-01", "الجمعة 1 يناير", ["c", "b"]]]);
    expect(list[1]!.days[0]!.items[0]!.again).toHaveLength(1);
    expect(archiveOf([])).toEqual([]);
  });
  it("the picture's name is the number, as the phone writes it", () => {
    expect(picKey("tr-0700 000a.9")).toBe("TR0700000A9");
    expect(picKey("A+B:1/2")).toBe("A_B_12");
  });
  it("how many, and a strange answer", () => {
    expect([1, 2, 5, 12].map(receiptsWord)).toEqual(["إيصال واحد", "إيصالان", "5 إيصالات", "12 إيصالًا"]);
    expect(cleanPics(undefined)).toBeNull();
    expect(cleanPics({ files: { A: "/x/A.jpg", B: 3 }, wait: ["C", 1], why: { D: "لا إنترنت" }, drive: true })).toEqual({ files: { A: "/x/A.jpg" }, wait: ["C"], why: { D: "لا إنترنت" }, drive: true });
  });
});
