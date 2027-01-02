import { describe, expect, it } from "vitest";
import { EVERY_DEVICE, cleanIdentity, cleanIdentityMap, everyDeviceIdentity, hasIdentity, identityJson, ownIdentityIds, withIdentity } from "./identityStore";

describe("identityStore", () => {
  it("cleans a person: capitals, no spaces in the passport, a real birth date only", () => {
    expect(cleanIdentity({ name: " demo  person ", nationality: "Mauritania", birth: "1990-01-02", passport: " x00 00000 " })).toEqual({
      name: "DEMO PERSON",
      nationality: "Mauritania",
      birth: "1990-01-02",
      passport: "X0000000",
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
  it("one person for every device; a device can have its own", () => {
    const all = withIdentity(withIdentity({}, EVERY_DEVICE, { name: "all" }), "a", { name: "own" });
    expect(everyDeviceIdentity(all)?.name).toBe("ALL");
    expect(ownIdentityIds(all)).toEqual(["a"]);
    expect(Object.keys(cleanIdentityMap(JSON.parse(identityJson(all))))).toEqual([EVERY_DEVICE, "a"]);
  });
  it("the same person saved before for some devices is the one for every device; two people are not", () => {
    const one = withIdentity(withIdentity({}, "a", { name: "x" }), "b", { name: "x" });
    expect(everyDeviceIdentity(one)?.name).toBe("X");
    expect(everyDeviceIdentity(withIdentity(one, "c", { name: "y" }))).toBeUndefined();
    expect(everyDeviceIdentity({})).toBeUndefined();
  });
});
