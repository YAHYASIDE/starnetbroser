import { describe, expect, it } from "vitest";
import { businessSignature, sameSignature, type StorageView } from "./changeSignal";

function view(data: Record<string, string>): StorageView {
  const keys = Object.keys(data);
  return { length: keys.length, key: (i) => keys[i] ?? null, getItem: (k) => data[k] ?? null };
}

describe("🔎 the change signal", () => {
  it("is the same while nothing is written, and only business stores count", () => {
    const data = { starnet_a_v1: "[1]", starnet_b_v1: "[2]", "starnet.setting": "x" };
    const a = businessSignature(view(data));
    expect([...a.keys()].sort()).toEqual(["starnet_a_v1", "starnet_b_v1"]);
    data["starnet.setting"] = "y";
    expect(sameSignature(a, businessSignature(view(data)))).toBe(true);
  });

  it("changes when a store changes, appears or goes", () => {
    const data: Record<string, string> = { starnet_a_v1: "[1]" };
    const a = businessSignature(view(data));
    expect(sameSignature(a, businessSignature(view({ starnet_a_v1: "[1,2]" })))).toBe(false);
    expect(sameSignature(a, businessSignature(view({ ...data, starnet_b_v1: "[]" })))).toBe(false);
    expect(sameSignature(a, businessSignature(view({})))).toBe(false);
  });

  it("an extra text (which reps are eligible, the display currency) counts too", () => {
    const data = { starnet_a_v1: "[1]" };
    const a = businessSignature(view(data), { reps: "r1" });
    expect(sameSignature(a, businessSignature(view(data), { reps: "r1" }))).toBe(true);
    expect(sameSignature(a, businessSignature(view(data), { reps: "r1,r2" }))).toBe(false);
  });

  it("nothing known yet is never 'the same'", () => {
    expect(sameSignature(null, businessSignature(view({})))).toBe(false);
  });
});
