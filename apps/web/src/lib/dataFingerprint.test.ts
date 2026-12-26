import { describe, expect, it } from "vitest";
import { dataFingerprint, getDriveDataHash, Hasher, setDriveDataHash } from "./dataFingerprint";

function store(entries: Record<string, string>) {
  const keys = Object.keys(entries);
  return { length: keys.length, key: (i: number) => keys[i] ?? null, getItem: (k: string) => entries[k] ?? null };
}

describe("🔎 «فقط إن تغيّرت البيانات» - the data fingerprint (his Dec 14 2026)", () => {
  it("the same data gives the same fingerprint, whatever the order of the keys", async () => {
    const a = await dataFingerprint(store({ starnet_a_v1: "1", starnet_b_v1: "2" }));
    const b = await dataFingerprint(store({ starnet_b_v1: "2", starnet_a_v1: "1" }));
    expect(a).toBe(b);
  });

  it("a changed value, a removed key or a new key changes it; settings (starnet.) do not count", async () => {
    const base = await dataFingerprint(store({ starnet_a_v1: "1", starnet_b_v1: "2" }));
    expect(await dataFingerprint(store({ starnet_a_v1: "1", starnet_b_v1: "3" }))).not.toBe(base);
    expect(await dataFingerprint(store({ starnet_a_v1: "1" }))).not.toBe(base);
    expect(await dataFingerprint(store({ starnet_a_v1: "1", starnet_b_v1: "2", starnet_c_v1: "" }))).not.toBe(base);
    expect(await dataFingerprint(store({ starnet_a_v1: "1", starnet_b_v1: "2", "starnet.theme": "light" }))).toBe(base);
  });

  it("the devices' list is part of it, and a moved character is seen", async () => {
    const s = store({ starnet_a_v1: "x" });
    expect(await dataFingerprint(s, ["devices-1"])).not.toBe(await dataFingerprint(s, ["devices-2"]));
    expect(await dataFingerprint(store({ starnet_a_v1: "ab" }))).not.toBe(await dataFingerprint(store({ starnet_a_v1: "ba" })));
  });

  it("a big value is read in pieces and lets the screen draw between them", async () => {
    let pauses = 0;
    let clock = 0;
    const pace = { clock: () => (clock += 20), pause: async () => void (pauses += 1) };
    await dataFingerprint(store({ starnet_big_v1: "x".repeat(300_000) }), [], pace);
    expect(pauses).toBeGreaterThan(2);
  });

  it("the Hasher is deterministic", () => {
    const h1 = new Hasher();
    h1.update("abc");
    const h2 = new Hasher();
    h2.update("a");
    h2.update("bc");
    expect(h1.hex()).toBe(h2.hex());
  });

  it("the saved fingerprint is kept apart and can be cleared", () => {
    const mem: Record<string, string> = {};
    const st = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => void (mem[k] = v), removeItem: (k: string) => void delete mem[k] };
    expect(getDriveDataHash(st)).toBeNull();
    setDriveDataHash("2:abc", st);
    expect(getDriveDataHash(st)).toBe("2:abc");
    setDriveDataHash(null, st);
    expect(getDriveDataHash(st)).toBeNull();
  });
});
