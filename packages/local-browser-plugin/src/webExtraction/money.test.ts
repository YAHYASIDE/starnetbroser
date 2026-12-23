import { describe, expect, it } from "vitest";
import { parseMoney } from "./money";

describe("parseMoney", () => {
  it("parses a $-prefixed amount", () => {
    expect(parseMoney("$0.00")).toEqual({ amount: "0.00", currency: "USD" });
  });

  it("parses an amount-then-USD suffix", () => {
    expect(parseMoney("12.50 USD")).toEqual({ amount: "12.50", currency: "USD" });
  });

  it("normalizes US$ and $US to USD", () => {
    expect(parseMoney("US$5.00")).toEqual({ amount: "5.00", currency: "USD" });
    expect(parseMoney("$US 5.00")).toEqual({ amount: "5.00", currency: "USD" });
  });

  it("does not confuse USDT with USD", () => {
    expect(parseMoney("10 USDT")).toEqual({ amount: "10.00", currency: "USDT" });
  });

  it("treats a zero balance as a real, confirmed value - not 'not found'", () => {
    const result = parseMoney("Outstanding balance: $0.00");
    expect(result).not.toBeNull();
    expect(result?.amount).toBe("0.00");
  });

  it("parses Arabic-Indic digits with a comma decimal separator, per the spec's own example", () => {
    expect(parseMoney("٠,٠٠ USD")).toEqual({ amount: "0.00", currency: "USD" });
  });

  it("parses Arabic-Indic digits with a currency symbol prefix", () => {
    expect(parseMoney("$١٢.٥٠")).toEqual({ amount: "12.50", currency: "USD" });
  });

  it("returns null when there is nothing money-shaped in the text", () => {
    expect(parseMoney("Residential plan")).toBeNull();
  });

  it("recognizes ARS (and other non-USD Starlink billing currencies) - a real, confirmed miss", () => {
    expect(parseMoney("ARS 137861.11")).toEqual({ amount: "137861.11", currency: "ARS" });
    expect(parseMoney("42.00 CLP")).toEqual({ amount: "42.00", currency: "CLP" });
  });

  it("parses a comma-grouped thousands amount with a period decimal point", () => {
    expect(parseMoney("ARS 137,861.11")).toEqual({ amount: "137861.11", currency: "ARS" });
  });

  it("parses a period-grouped thousands amount with a comma decimal point (EU-style)", () => {
    expect(parseMoney("ARS 137.861,11")).toEqual({ amount: "137861.11", currency: "ARS" });
  });

  it("reads a comma-grouped whole number with no fractional part as that whole number", () => {
    expect(parseMoney("ARS 1,234")).toEqual({ amount: "1234.00", currency: "ARS" });
  });

  it("normalizes the real Arabic thousands (٬) and decimal (٫) separator marks", () => {
    expect(parseMoney("ARS ١٣٧٬٨٦١٫١١")).toEqual({ amount: "137861.11", currency: "ARS" });
  });

  it("normalizes € and £ symbols to EUR/GBP", () => {
    expect(parseMoney("€12.50")).toEqual({ amount: "12.50", currency: "EUR" });
    expect(parseMoney("£12.50")).toEqual({ amount: "12.50", currency: "GBP" });
  });

  it("reads the ₱/₹/₦ symbols (real miss: «Balance Due ₱5,999.00» came back as not found)", () => {
    expect(parseMoney("₱5,999.00")).toEqual({ amount: "5999.00", currency: "PHP" });
    expect(parseMoney("Balance Due ₱5,999.00")).toEqual({ amount: "5999.00", currency: "PHP" });
    expect(parseMoney("₹1,499.00")).toEqual({ amount: "1499.00", currency: "INR" });
    expect(parseMoney("₦25,000")).toEqual({ amount: "25000.00", currency: "NGN" });
  });

  it("never takes a Canadian «CA$» for US dollars (his Dec 23 2026 report: CA$91.78 showed as USD 91.78)", () => {
    expect(parseMoney("CA$91.78")).toEqual({ amount: "91.78", currency: "CAD" });
    expect(parseMoney("Balance Due CA$91.78")).toEqual({ amount: "91.78", currency: "CAD" });
    expect(parseMoney("C$ 91.78")).toEqual({ amount: "91.78", currency: "CAD" });
    expect(parseMoney("91,78 $ CA")).toEqual({ amount: "91.78", currency: "CAD" });
    expect(parseMoney("91.78 CA$")).toEqual({ amount: "91.78", currency: "CAD" });
    expect(parseMoney("CA$ ٩١٫٧٨")).toEqual({ amount: "91.78", currency: "CAD" });
  });

  it("reads the other dollars and reais written with a «$» as their own currency", () => {
    const cases: [string, string][] = [
      ["A$139.00", "AUD"],
      ["AU$139.00", "AUD"],
      ["NZ$159.00", "NZD"],
      ["HK$1,000.00", "HKD"],
      ["S$10.00", "SGD"],
      ["MX$1,100.00", "MXN"],
      ["R$235.00", "BRL"],
      ["NT$100", "TWD"],
      ["RD$2,900.00", "DOP"],
      ["J$5,000.00", "JMD"],
      ["TT$500.00", "TTD"],
      ["FJ$100.00", "FJD"],
      ["CL$38,000", "CLP"],
      ["COL$200,000", "COP"],
      ["EC$100.00", "XCD"],
    ];
    for (const [text, currency] of cases) expect([text, parseMoney(text)?.currency]).toEqual([text, currency]);
  });

  it("reads the prefix glued to a button's word («PayCA$91.78»), and no prefix inside a word", () => {
    expect(parseMoney("PayCA$91.78")).toEqual({ amount: "91.78", currency: "CAD" });
    expect(parseMoney("PayA$139.00")).toEqual({ amount: "139.00", currency: "AUD" });
    expect(parseMoney("Extra$5.00")?.currency).toBe("USD");
    expect(parseMoney("EXTRA$5.00")?.currency).toBe("USD");
    expect(parseMoney("PayUS$5.00")?.currency).toBe("USD");
  });

  it("keeps plain and US dollars as USD, also next to words", () => {
    expect(parseMoney("$5.00")?.currency).toBe("USD");
    expect(parseMoney("Balance Due $5.00")?.currency).toBe("USD");
    expect(parseMoney("BALANCE:$5.00")?.currency).toBe("USD");
    expect(parseMoney("U$S 5.00")).toEqual({ amount: "5.00", currency: "USD" });
    expect(parseMoney("5.00 $")?.currency).toBe("USD");
  });
});
