import { describe, expect, it } from "vitest";
import { computeBalanceByCurrency, type LedgerEntry } from "./ledgerStore";
import { dealsInFranc, francBeside, opMoney, opMoneyLine } from "./opMoney";

// Fake data only. 🟠 His Dec 18 2026 «الفرنك يظهر فرنكًا».
describe("🟠 فرنك يظهر فرنكًا", () => {
  it("15,000F (not 3,000 سيفا) with its equivalent at the operation's own locked rate", () => {
    const m = opMoney({ currency: "SIFA", amount: 3000, paymentMethod: "orange", sifaMruPer1000: 3600 });
    expect(m.text).toBe("15,000F");
    expect(m.franc).toBe(true);
    expect(m.mru).toBe("≈ 10,800 أوقية");
    expect(opMoneyLine({ currency: "SIFA", amount: 3000, paymentMethod: "nita", sifaMruPer1000: 3600 })).toBe("15,000F ≈ 10,800 أوقية");
  });

  it("no locked rate = no أوقية equivalent (never guessed)", () => {
    expect(opMoney({ currency: "SIFA", amount: 3000, paymentMethod: "orange" }).mru).toBeUndefined();
  });

  it("سيفا by cash, أوقية and دولار stay as they are", () => {
    expect(opMoneyLine({ currency: "SIFA", amount: 3000, paymentMethod: "cash", sifaMruPer1000: 3600 })).toBe("3,000 سيفا");
    expect(opMoneyLine({ currency: "MRU", amount: 450 })).toBe("450 أوقية");
    expect(opMoney({ currency: "SIFA", amount: 3000 }).franc).toBe(false);
  });

  it("a balance shows its فرانك beside the سيفا; who deals in فرانك is derived from the operations", () => {
    expect(francBeside(8000)).toBe("(= 40,000F)");
    expect(dealsInFranc([{ currency: "SIFA", amount: 1, paymentMethod: "cash" }])).toBe(false);
    expect(dealsInFranc([{ currency: "MRU", amount: 1 }, { currency: "SIFA", amount: 1, paymentMethod: "orange" }])).toBe(true);
  });

  it("display only: the balances are the same whatever is shown (سيفا = 5F, no mixing with أوقية)", () => {
    const e = (kind: "debit" | "credit", amount: number, extra: Partial<LedgerEntry> = {}): LedgerEntry => ({
      id: `${kind}${amount}`, kind, amount, currency: "SIFA", note: "", email: "", date: "2026-12-18", createdAt: "2026-12-18T10:00:00.000Z", ...extra,
    });
    const entries = [e("debit", 8000), e("credit", 3000, { paymentMethod: "orange", sifaMruPer1000: 3600 })];
    const before = JSON.stringify(computeBalanceByCurrency(entries));
    opMoney(entries[1]!);
    expect(JSON.stringify(computeBalanceByCurrency(entries))).toBe(before);
    expect(computeBalanceByCurrency(entries).SIFA).toBe(5000);
    expect(computeBalanceByCurrency(entries).MRU ?? 0).toBe(0);
  });
});
