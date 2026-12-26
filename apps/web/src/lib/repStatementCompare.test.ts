import { describe, expect, it } from "vitest";
import { compareStatements, parseTheirStatement, theirSpan, type OurRow, type PdfTextItem, type TheirRow } from "./repStatementCompare";

// header x: الرصيد 60, له 140, عليه 220, details 380, date 520
function line(page: number, y: number, date: string, details: string, debit: string, credit: string, balance: string): PdfTextItem[] {
  return [
    { page, y, x: 520, str: date },
    { page, y, x: 380, str: details },
    { page, y, x: 220, str: debit },
    { page, y, x: 140, str: credit },
    { page, y, x: 60, str: balance },
  ];
}

const header: PdfTextItem[] = [
  { page: 1, y: 700, x: 520, str: "التاريخ" },
  { page: 1, y: 700, x: 380, str: "التفاصيل" },
  { page: 1, y: 700, x: 220, str: "عليه" },
  { page: 1, y: 700, x: 140, str: "له" },
  { page: 1, y: 700, x: 60, str: "الرصيد" },
];

const row = (date: string, details: string, debit: number, credit: number, balance: number, index: number): TheirRow => ({ date, details, debit, credit, balance, index });
const our = (id: string, date: string, debit: number, credit: number, text = "", email?: string): OurRow => ({ id, date, text, email, debit, credit });

describe("parseTheirStatement", () => {
  it("reads rows by the header columns and joins wrapped details", () => {
    const items = [
      ...header,
      ...line(1, 650, "2026-11-25", "رصيد", "100,000", "0", "100,000"),
      ...line(1, 620, "2026-11-26", "تفعيل", "14,000", "0", "114,000"),
      { page: 1, y: 608, x: 380, str: "test.user@starnet-om.c" },
      { page: 1, y: 600, x: 380, str: "om" },
      ...line(2, 650, "2026-11-27", "دفع", "0", "5,000.50", "108,999.50"),
    ];
    const rows = parseTheirStatement(items);
    expect(rows.map((r) => [r.date, r.debit, r.credit, r.balance])).toEqual([
      ["2026-11-25", 100000, 0, 100000],
      ["2026-11-26", 14000, 0, 114000],
      ["2026-11-27", 0, 5000.5, 108999.5],
    ]);
    expect(rows[1]!.details).toContain("test.user@starnet-om.c");
    expect(theirSpan(rows)).toEqual({ from: "2026-11-25", to: "2026-11-27" });
  });
});

describe("compareStatements", () => {
  it("pairs charges, lists what each side lacks, and sums payments per day", () => {
    const theirs = [
      row("2026-11-20", "رصيد سابق", 50000, 0, 50000, 0),
      row("2026-11-25", "a.one@starnet-om.com", 14000, 0, 64000, 1),
      row("2026-11-25", "جهاز", 9000, 0, 73000, 2),
      row("2026-11-26", "جهاز آخر", 3000, 0, 76000, 3),
      row("2026-11-27", "دفع", 0, 10000, 66000, 4),
      row("2026-11-28", "دفع", 0, 2000, 64000, 5),
    ];
    const ours = [
      our("o1", "2026-11-26", 14000, 0, "Device", "a.one@starnet-om.com"), // a day later, same email
      our("o2", "2026-11-25", 10000, 0, "Device 2"), // 9000 in his: amount differs
      our("o3", "2026-11-25", 40000, 0, "Extra"), // only ours
      our("p1", "2026-11-27", 0, 6000),
      our("p2", "2026-11-27", 0, 4000), // his 10000 split in two
      our("p3", "2026-11-29", 0, 2000), // his on 11-28: a day apart
    ];
    const r = compareStatements({ theirs, ours, from: "2026-11-21", to: "2026-11-30", oursOpening: 50000 });
    expect(r.theirs.opening).toBe(50000);
    expect(r.openingGap).toBe(0);
    const kinds = r.lines.map((l) => `${l.date} ${l.kind} ${l.diff}`);
    expect(kinds).toEqual([
      "2026-11-25 amount 1000",
      "2026-11-25 ours 40000",
      "2026-11-26 same 0",
      "2026-11-26 theirs -3000",
      "2026-11-27 pay 0",
      "2026-11-28 payShift 2000",
      "2026-11-29 payShift -2000",
    ]);
    // every gap is explained by the lines
    const sum = r.lines.reduce((s, l) => s + l.diff, 0);
    expect(r.closingGap - r.openingGap).toBeCloseTo(sum);
    expect(r.closingGap).toBe(38000);
  });

  it("takes a first lump line as his opening", () => {
    const theirs = [row("2026-11-25", "رصيد", 100000, 0, 100000, 0), row("2026-11-26", "x", 5000, 0, 105000, 1)];
    const r = compareStatements({ theirs, ours: [our("o", "2026-11-26", 5000, 0)], from: "2026-11-25", to: "2026-11-30", oursOpening: 99000 });
    expect(r.theirs).toEqual({ opening: 100000, closing: 105000, openingFromLump: true });
    expect(r.openingGap).toBe(-1000);
    expect(r.lines.map((l) => l.kind)).toEqual(["same"]);
  });
});
