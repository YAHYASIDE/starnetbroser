import { describe, expect, it } from "vitest";
import { isMasrviMark, readMasrvi, refText } from "./masrviPage";
import { addMyName, okName, parseMineAsk } from "./myNumbers";
import { readWalletPage } from "./walletPage";

const NOW = Date.parse("2027-01-01T13:20:00");
const PAGE = ["67  VOLTE  13:20", "01 00 00 22 222+  ay MRU 5,00", "MRU 5.000,00  pgw MRU 6,25  -5.012,50 MRU", "ay MRU 1,25"];
const WINDOW = ["MD HK", "10:05 ,2025/10/14", "MRU 3000.00 Jlwl", "Demo Personne JI (MRU 3005.00", "gzyoJI) Masrvi S", "14/10/2025 &L (160000123", ".09:20:31", "+222"];

describe("🏛️ Masrvi's receipts (invented)", () => {
  it("the page without a number: the amount, not the tax; the phone turned round", () => {
    expect(readWalletPage(PAGE, NOW)).toEqual({ bank: "masrvi", amount: 5000, unit: "MRU", to: "22222000001" });
    expect(readMasrvi(["+222 22 00 00 01  MRU 700,00", "-700,00 MRU"], false)).toEqual({ amount: 700, to: "22222000001" });
  });
  it("a fee is never the payment, whatever was not read", () => {
    const to = "01 00 00 22 222+  MRU 6,40";
    for (const amount of ["MRU 6.400,00", "MRU 6.4OO,00", "MRU 6.400, 00", "MRU", "MRU 400,00"]) expect(readMasrvi([to, amount, "MRU 7,50  -6.415,40 MRU", "MRU 1,50"], false)?.amount).toBe(6400);
    expect(readMasrvi([to, "MRU 7,50  -6.415,40 MRU"], false)?.amount).toBe(6400);
    expect(readMasrvi([to, "MRU 6.400,00  MRU 7,50", "MRU 1,50"], false)?.amount).toBe(6400);
    expect(readMasrvi(["01 00 00 22 222+", "MRU 7,50  -6.415,40 MRU", "MRU 1,50"], false)).toEqual({ to: "22222000001" });
    expect(readMasrvi(["+222 22 00 00 01", "MRU 6.400,00", "MRU 20,00"], false)).toBeNull();
  });
  it("the window: its reference, its day, and not the whole with the fees", () => {
    expect(readWalletPage(WINDOW, NOW)).toEqual({ bank: "masrvi", ref: "160000123", amount: 3000, unit: "MRU", at: "2025-10-14T09:20" });
  });
  it("a chat or another bank is not it", () => {
    expect(readWalletPage(["+222 22 00 00 01", "MRU 2000,00", "MRU 3000,00"], NOW)).toBeNull();
    expect(readMasrvi(PAGE, true)).toBeNull();
  });
  it("its mark is not shown as a number", () => {
    expect(isMasrviMark("MV500000T501250R0001D2701011215")).toBe(true);
    expect(refText("MV500000T501250R0001D2701011215")).toBe("بلا رقم عملية");
    expect(refText("160000123")).toBe("160000123");
  });
});

describe("his names", () => {
  it("a name and a family name, once", () => {
    expect(["Demo Personne", "DEMO", "22000001", "محل تجريبي", "D P"].map(okName)).toEqual([true, false, false, false, false]);
    const one = addMyName([], " Demo  Personne ", { at: "2027-01-01T00:00:00Z" });
    expect(one.map((n) => n.id)).toEqual(["Demo Personne"]);
    expect(addMyName(one, "DEMO PERSONNE", { at: "x" })).toBe(one);
    expect([parseMineAsk("?mine=Demo%20Personne"), parseMineAsk("?mine=22000001"), parseMineAsk("?mine=x")]).toEqual(["Demo Personne", "22000001", null]);
  });
});
