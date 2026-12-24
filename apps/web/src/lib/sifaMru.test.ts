import { describe, expect, it } from "vitest";
import { isUsableSifaRate, parseSifaMruRate, sifaToMru } from "./sifaMru";

describe("sifaToMru", () => {
  it("1000 سيفا = 3600 أوقية, so 10000 سيفا = 36000 أوقية", () => {
    expect(sifaToMru(1000, 3600)).toBe(3600);
    expect(sifaToMru(10000, 3600)).toBe(36000);
  });

  it("rounds to two decimals and keeps the rate it was given", () => {
    expect(sifaToMru(333, 3600)).toBe(1198.8);
    expect(sifaToMru(1, 3600)).toBe(3.6);
  });
});

describe("isUsableSifaRate", () => {
  it("accepts only a positive finite number", () => {
    expect(isUsableSifaRate(3600)).toBe(true);
    expect(isUsableSifaRate(0)).toBe(false);
    expect(isUsableSifaRate(-1)).toBe(false);
    expect(isUsableSifaRate(Number.NaN)).toBe(false);
    expect(isUsableSifaRate(undefined)).toBe(false);
    expect(isUsableSifaRate("3600")).toBe(false);
  });
});

describe("parseSifaMruRate", () => {
  it("empty input means no rate recorded (not an error)", () => {
    expect(parseSifaMruRate("")).toEqual({ ok: true, value: undefined });
    expect(parseSifaMruRate("   ")).toEqual({ ok: true, value: undefined });
  });

  it("reads a typed rate, with a comma or a dot", () => {
    expect(parseSifaMruRate("3600")).toEqual({ ok: true, value: 3600 });
    expect(parseSifaMruRate("3,6")).toEqual({ ok: true, value: 3.6 });
  });

  it("refuses a rate that is not a positive number", () => {
    expect(parseSifaMruRate("abc")).toMatchObject({ ok: false });
    expect(parseSifaMruRate("0")).toMatchObject({ ok: false });
  });
});
