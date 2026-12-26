import { describe, expect, it } from "vitest";
import { detectShape } from "./deviceSync";
import { doubleShareGroups, hideDoubles, isDoubleHidden, secondShareIds, showDoubles } from "./repDoubleShares";
import type { RepDeviceCommissionRow } from "./repStore";

// Fake data only.
const row = (id: string, accountId: string, paidAt: string, share: number | undefined, createdAt = `${paidAt}T10:00:00Z`): RepDeviceCommissionRow =>
  ({
    accountId,
    entry: { id, kind: "debit", amount: 15000, currency: "SIFA", note: "", email: "", date: paidAt, createdAt, starlinkCost: { status: "settled", currencyCode: "USD", amount: 25, paidAt } },
    repShareUsd: share,
  }) as unknown as RepDeviceCommissionRow;

describe("⚠️ two shares for one device in a month (his Nov 13 2026 report)", () => {
  it("groups by device and the month the share landed; one share or an expected (D) one is not a double", () => {
    const rows = [
      row("a", "d1", "2026-11-13", 5.9, "2026-11-13T09:00:00Z"),
      row("b", "d1", "2026-11-13", 0.6, "2026-11-13T11:00:00Z"),
      row("c", "d1", "2026-10-13", 5.9),
      row("d", "d2", "2026-11-02", 4),
      row("e", "d2", "2026-11-20", undefined),
    ];
    const groups = doubleShareGroups(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ accountId: "d1", month: "2026-11" });
    expect(groups[0]!.rows.map((r) => r.entry.id)).toEqual(["a", "b"]);
    expect([...secondShareIds(rows)]).toEqual(["b"]);
  });
});

describe("🧹 hiding the old double shares (his Dec 6 2026 «تختفي الحصص القديمة»)", () => {
  it("a cut hides the months before it; this month's double stays", () => {
    const rows = [
      { accountId: "d1", entry: { id: "a", createdAt: "2026-10-03T08:00:00.000Z", date: "2026-10-03" } },
      { accountId: "d1", entry: { id: "b", createdAt: "2026-10-04T08:00:00.000Z", date: "2026-10-04" } },
      { accountId: "d1", entry: { id: "c", createdAt: "2026-12-02T08:00:00.000Z", date: "2026-12-02" } },
      { accountId: "d1", entry: { id: "d", createdAt: "2026-12-03T08:00:00.000Z", date: "2026-12-03" } },
    ].map((r) => ({ ...r, repShareUsd: 5, profit: {}, percent: 10 })) as unknown as Parameters<typeof doubleShareGroups>[0];
    expect(doubleShareGroups(rows).map((g) => g.month)).toEqual(["2026-12", "2026-10"]);
    expect(doubleShareGroups(rows, "2026-12").map((g) => g.month)).toEqual(["2026-12"]);
    expect(secondShareIds(rows, "2026-12")).toEqual(new Set(["d"]));
  });
});

describe("🧹 «إخفاء» hides what he sees (his Dec 24 2026 «لا يعمل»: all of it was of this month)", () => {
  const rows = [row("a", "d1", "2026-12-04", 5), row("b", "d1", "2026-12-05", 4), row("c", "d2", "2026-12-04", 5), row("d", "d2", "2026-12-06", 4)];
  const AT = "2026-12-24T22:45:00.000Z";
  const shown = (seen: Parameters<typeof isDoubleHidden>[0], of = rows, rep = "r1") => doubleShareGroups(of).filter((g) => !isDoubleHidden(seen, rep, g)).map((g) => g.accountId);

  it("this month's too: one device, then all; another rep's list is his own", () => {
    const groups = doubleShareGroups(rows);
    const one = hideDoubles({}, "r1", [groups.find((g) => g.accountId === "d1")!], AT);
    expect(shown(one)).toEqual(["d2"]);
    const all = hideDoubles(one, "r1", groups, AT);
    expect(shown(all)).toEqual([]);
    expect(shown(all, rows, "r2")).toEqual(["d1", "d2"]);
  });

  it("another share on the device shows it again; one deleted does not", () => {
    const all = hideDoubles({}, "r1", doubleShareGroups([...rows, row("a2", "d1", "2026-12-07", 1)]), AT);
    expect(shown(all, rows)).toEqual([]);
    expect(shown(all, [...rows, row("e", "d2", "2026-12-20", 3)])).toEqual(["d2"]);
  });

  it("↩️ brings them back without removing a record (many removed at once would be held by the team link)", () => {
    const all = hideDoubles({}, "r1", doubleShareGroups(rows), AT);
    const back = showDoubles(all, "r1", doubleShareGroups(rows), AT);
    expect(shown(back)).toEqual(["d1", "d2"]);
    expect(Object.keys(back)).toEqual(Object.keys(all));
    expect(detectShape(back)).toBe("map");
  });
});
