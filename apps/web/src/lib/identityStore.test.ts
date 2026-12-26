import { describe, expect, it } from "vitest";
import { cleanIdentity, cleanIdentityMap, hasIdentity, identityJson, withIdentity } from "./identityStore";

describe("identityStore", () => {
  it("cleans a person: capitals, no spaces in the passport, a real birth date only", () => {
    expect(cleanIdentity({ name: " yahya  hamady ", nationality: "Mauritania", birth: "2002-05-26", passport: " b03 428947 " })).toEqual({
      name: "YAHYA HAMADY",
      nationality: "Mauritania",
      birth: "2002-05-26",
      passport: "B03428947",
    });
    expect(cleanIdentity({ birth: "26/05/2002" }).birth).toBe("");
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
