import { describe, expect, it } from "vitest";
import { addMissing, compareWithBackup, restoreRecord } from "./backupCompare";

const SEP = "\u001f";
const dev = (id: string, over: Record<string, unknown> = {}) => ({ id, name: id.toUpperCase(), clientId: "c1", balanceDue: "1", ...over });
const op = (id: string, over: Record<string, unknown> = {}) => ({ id, kind: "debit", amount: 13500, currency: "SIFA", date: "2026-12-11", createdAt: "2026-12-11T09:00:00.000Z", note: "", ...over });

const backup = {
  starnet_demo_accounts_v1: JSON.stringify([dev("a1"), dev("a2"), dev("a3")]),
  starnet_clients_v1: JSON.stringify({ c1: { id: "c1", name: "Client One" }, c2: { id: "c2", name: "Client Two" } }),
  starnet_customer_ledger_v1: JSON.stringify({
    a1: [op("e1", { starlinkCost: { status: "pending", awaitingBill: { since: "2026-12-11T09:00:00.000Z" } } }), op("e2", { amount: 14000 })],
    a2: [op("e3")],
  }),
  starnet_rep_settlements_v1: JSON.stringify([{ id: "s1", representativeId: "r1", kind: "cashHandover", amount: 5000, currencyCode: "SIFA", date: "2026-12-10" }]),
  starnet_representatives_v1: JSON.stringify({ r1: { id: "r1", name: "Rep A", commissionPercent: 50 } }),
};
const current = {
  // a1 balance read changed (not watched); a2 moved to another customer; a3 gone
  starnet_demo_accounts_v1: JSON.stringify([dev("a1", { balanceDue: "82.43" }), dev("a2", { clientId: "c2" })]),
  starnet_clients_v1: backup.starnet_clients_v1,
  starnet_customer_ledger_v1: JSON.stringify({
    a1: [op("e1", { starlinkCost: { status: "settled", currencyCode: "USD", amount: 82.43, paidAt: "2026-12-11" } })],
    a2: [op("e3")],
  }),
  starnet_rep_settlements_v1: "[]",
  starnet_representatives_v1: backup.starnet_representatives_v1,
};

describe("compareWithBackup", () => {
  const rows = compareWithBackup({
    backup,
    current,
    activity: [{ at: "2026-12-11T10:00:00.000Z", by: "Member B", kind: "del", k: "starnet_customer_ledger_v1", r: `a1${SEP}e2`, label: "", notable: true }],
    origins: {},
    deleted: [{ id: "d", at: "2026-12-12T08:00:00.000Z", store: "settlement", record: { id: "s1" } as never }],
  });
  const by = (rid: string) => rows.find((r) => r.rid === rid);

  it("lists what is gone and what changed in a watched field only", () => {
    expect(by("a1")).toBeUndefined(); // only the balance read moved
    expect(by("a3")?.kind).toBe("gone");
    expect(by("a2")?.changes).toEqual([{ field: "الزبون", was: "Client One", now: "Client Two" }]);
    expect(by(`a1${SEP}e1`)!.changes[0]).toEqual({ field: "حالة D", was: "لم يُدفع", now: "مدفوع" });
    expect(by(`a1${SEP}e2`)).toMatchObject({ kind: "gone", owner: "A1", who: expect.stringContaining("Member B حذفه") });
    const d = by(`a1${SEP}e1`)!;
    expect(d.kind).toBe("changed");
    expect(d.changes.map((c) => c.field)).toEqual(["حالة D", "مبلغ D", "عملة D", "D ينتظر الفاتورة", "D دُفع في"]);
    expect(by("s1")).toMatchObject({ kind: "gone", owner: "Rep A", who: expect.stringContaining("حُذف على هذا الهاتف") });
    expect(by(`a2${SEP}e3`)).toBeUndefined();
  });

  it("puts one record back and leaves every other as it is", () => {
    const next = JSON.parse(restoreRecord(current.starnet_customer_ledger_v1, "ledger", `a1${SEP}e2`, by(`a1${SEP}e2`)!.old));
    expect(next.a1.map((e: { id: string }) => e.id)).toEqual(["e1", "e2"]);
    expect(next.a1[0].starlinkCost.status).toBe("settled");
    expect(next.a2).toHaveLength(1);
    const back = JSON.parse(restoreRecord(current.starnet_customer_ledger_v1, "ledger", `a1${SEP}e1`, by(`a1${SEP}e1`)!.old));
    expect(back.a1[0].starlinkCost.status).toBe("pending");
    const devices = JSON.parse(restoreRecord(current.starnet_demo_accounts_v1, "devices", "a3", by("a3")!.old));
    expect(devices.map((d: { id: string }) => d.id)).toEqual(["a1", "a2", "a3"]);
    const emptied = JSON.parse(restoreRecord(JSON.stringify({ a1: [] }), "ledger", `a1${SEP}e2`, by(`a1${SEP}e2`)!.old));
    expect(emptied.a1).toHaveLength(1);
  });
});

describe("➕ addMissing (his Dec 12 2026 - YOUBE's backup into his phone)", () => {
  const dev = (id: string, name: string) => ({ id, name });
  it("adds only what is missing, never removes or replaces, and leaves what he deleted here", () => {
    const key = "starnet_demo_accounts_v1";
    const led = "starnet_customer_ledger_v1";
    const backup = { [key]: JSON.stringify([dev("a", "A"), dev("b", "B"), dev("c", "C-mine-differs")]), [led]: JSON.stringify({ a: [{ id: "e1", amount: 5 }, { id: "e2", amount: 7 }] }) };
    const current = { [key]: JSON.stringify([dev("a", "A"), dev("c", "C")]), [led]: JSON.stringify({ a: [{ id: "e1", amount: 5 }] }) };
    const rows = compareWithBackup({ backup, current, activity: [], origins: {}, deleted: [{ id: "d", at: "2026-12-10T10:00:00Z", store: "ledger", accountId: "a", record: { id: "e2" } as never }] });
    const plan = addMissing(current, rows);
    expect(plan.added).toBe(1); // device b; e2 was deleted here on purpose
    expect(plan.skippedDeleted).toBe(1);
    const after = JSON.parse(plan.writes[key]!) as { id: string; name: string }[];
    expect(after.map((d) => d.id).sort()).toEqual(["a", "b", "c"]);
    expect(after.find((d) => d.id === "c")!.name).toBe("C");
    expect(plan.writes[led]).toBeUndefined();
  });
});
