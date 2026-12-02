import { describe, expect, it } from "vitest";
import { cleanIdentity, cleanIdentityMap, hasIdentity, identityJson, withIdentity } from "./identityStore";

describe("identityStore", () => {
  it("cleans a person: capitals, no spaces in the passport, a real birth date only", () => {
    expect(cleanIdentity({ name: " demo  person ", nationality: "Mauritania", birth: "1990-01-02", passport: " a12 345678 " })).toEqual({
      name: "DEMO PERSON",
      nationality: "Mauritania",
      birth: "1990-01-02",
      passport: "A12345678",
    });
    expect(cleanIdentity({ birth: "02/01/1990" }).birth).toBe("");
    expect(cleanIdentity(null)).toEqual({ name: "", nationality: "", birth: "", passport: "" });
  });
  it("keeps only devices with a name or a passport number", () => {
    const map = cleanIdentityMap({ a: { name: "x" }, b: { nationality: "Mauritania" }, c: "junk" });
    expect(Object.keys(map)).toEqual(["a"]);
    expect(hasIdentity(map.b)).toBe(false);
  });
  it("sets and removes one device", () => {
    const one = withIdentity({}, "a", { name: "x", passport: "P1" });
    expect(one.a?.passport).toBe("P1");
    expect(withIdentity(one, "a", {})).toEqual({});
    expect(JSON.parse(identityJson(one)).a.name).toBe("X");
  });
});
