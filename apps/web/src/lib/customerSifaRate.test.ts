// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { customerSifaRateForForm, loadCustomerSifaRate, saveCustomerSifaRate } from "./customerSifaRate";
import { loadCurrencyStore, saveCurrencyStore, setCurrencyRate } from "./currencyStore";

const ratesOf = () => JSON.stringify(Object.values(loadCurrencyStore()).map((c) => [c.code, c.rateFromUsd]));

describe("💱 سعر سيفا للزبائن", () => {
  beforeEach(() => window.localStorage.clear());

  it("is empty until saved; the form then falls back to the registry rate once (copied, not linked)", () => {
    expect(loadCustomerSifaRate()).toBeUndefined();
    expect(customerSifaRateForForm(3600)).toBe(3600);
    expect(customerSifaRateForForm(undefined)).toBeUndefined();
  });

  it("saving it keeps its own number and never touches the العملات registry", () => {
    const before = ratesOf();
    expect(saveCustomerSifaRate(3550)).toBe(true);
    expect(loadCustomerSifaRate()?.mruPer1000).toBe(3550);
    expect(customerSifaRateForForm(3600)).toBe(3550);
    expect(ratesOf()).toBe(before);
  });

  it("rejects an unusable number and writes nothing", () => {
    expect(saveCustomerSifaRate(0)).toBe(false);
    expect(saveCustomerSifaRate(Number.NaN)).toBe(false);
    expect(loadCustomerSifaRate()).toBeUndefined();
  });

  it("changing the registry rate later does not move the customers' rate", () => {
    saveCustomerSifaRate(3550);
    saveCurrencyStore(setCurrencyRate(loadCurrencyStore(), "SIFA", 100));
    expect(loadCustomerSifaRate()?.mruPer1000).toBe(3550);
  });
});
