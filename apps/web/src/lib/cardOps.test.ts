import { describe, expect, it } from "vitest";
import { byMonth, cardOpKind, cardOpsByMonth } from "./cardOps";
import { buildCardStatement, type CardPayment, type CardTopUp } from "./starlinkDebt";

const topUp = (id: string, date: string, amountUsd: number, more: Partial<CardTopUp> = {}): CardTopUp => ({ id, date, amountUsd, paidAmount: amountUsd, paidCurrency: "USD", createdAt: `${date}T10:00:00Z`, ...more });
const payment = (id: string, date: string, amountUsd: number) => ({ accountId: "dev-1", amountUsd, date, entry: { id, createdAt: `${date}T11:00:00Z`, starlinkCost: {} } }) as unknown as CardPayment;

describe("🧾 the KAST card's operations by month", () => {
  it("one line a month, newest first, each kind with its own total", () => {
    const { rows } = buildCardStatement(
      [topUp("t1", "2026-11-02", 200), topUp("t2", "2026-12-03", 300), topUp("w", "2026-12-04", 50, { direction: "out" }), topUp("f", "2026-12-05", 20, { via: "reset", direction: "out", fix: true })],
      [payment("p1", "2026-11-20", 80), payment("p2", "2026-12-06", 90), payment("p3", "2026-12-07", 10)],
    );
    const months = cardOpsByMonth(rows);
    expect(months.map((m) => m.month)).toEqual(["2026-12", "2026-11"]);
    expect(months[0]!.totals).toEqual({ topup: 300, payment: 100, withdraw: 50, fix: -20 });
    expect(months[1]!.totals).toEqual({ topup: 200, payment: 80, withdraw: 0, fix: 0 });
    expect(months.reduce((n, m) => n + m.rows.length, 0)).toBe(rows.length);
    expect(months[0]!.rows.map(cardOpKind)).toEqual(["payment", "payment", "fix", "withdraw", "topup"]);
  });

  it("groups notices by month, newest first, one without a time last", () => {
    const at = (iso: string) => new Date(iso).getTime();
    const groups = byMonth([{ at: 0 }, { at: at("2026-11-10T12:00:00") }, { at: at("2026-12-01T12:00:00") }, { at: at("2026-12-20T12:00:00") }]);
    expect(groups.map((g) => [g.month, g.items.length])).toEqual([["2026-12", 2], ["2026-11", 1], ["", 1]]);
    expect(groups[0]!.items[0]!.at).toBe(at("2026-12-20T12:00:00"));
  });
});
