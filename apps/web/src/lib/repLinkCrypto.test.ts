import { beforeEach, describe, expect, it, vi } from "vitest";
import { contentHash, deriveRepLinkKeys, LinkOpenError, openRec, recKey, repLinkKeys, sealRec } from "./repLinkCrypto";

// Fake codes and tokens only.
const CODE = "DEMO-CODE-2345";
const TOKEN = "f".repeat(64);

function storage() {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}

describe("🔐 the reps' link: keys and seals", () => {
  let ls: ReturnType<typeof storage>;
  beforeEach(() => {
    ls = storage();
    vi.stubGlobal("window", { localStorage: ls });
  });

  it("both phones make the same keys from the code and the token; another rep, code or token makes others", async () => {
    const a = await deriveRepLinkKeys("rep-1", CODE, TOKEN);
    expect(await deriveRepLinkKeys("rep-1", CODE, TOKEN)).toEqual(a);
    expect(a.aes).toMatch(/^[0-9a-f]{64}$/);
    expect(a.aes).not.toBe(a.mac);
    for (const other of [await deriveRepLinkKeys("rep-2", CODE, TOKEN), await deriveRepLinkKeys("rep-1", "DEMO-CODE-9999", TOKEN), await deriveRepLinkKeys("rep-1", CODE, "e".repeat(64))]) {
      expect(other.aes).not.toBe(a.aes);
      expect(other.mac).not.toBe(a.mac);
    }
  });

  it("the slow derivation runs once per link, and again only for a new code or token", async () => {
    const slow = vi.spyOn(crypto.subtle, "deriveBits");
    const first = await repLinkKeys("rep-1", CODE, TOKEN);
    expect(await repLinkKeys("rep-1", CODE, TOKEN)).toEqual(first);
    expect(slow).toHaveBeenCalledTimes(1);
    expect(await repLinkKeys("rep-1", "DEMO-CODE-9999", TOKEN)).not.toEqual(first);
    expect(slow).toHaveBeenCalledTimes(2);
    // neither the code nor the token is written again by it
    const kept = ls.data.get("starnet.repLinkKeys")!;
    expect(kept).not.toContain(CODE);
    expect(kept).not.toContain(TOKEN);
    slow.mockRestore();
  });

  it("a record opens with the same keys only, and only as the record it is", async () => {
    const keys = await deriveRepLinkKeys("rep-1", CODE, TOKEN);
    const other = await deriveRepLinkKeys("rep-1", "DEMO-CODE-9999", TOKEN);
    const value = { device: { id: "d1", name: "demoDeviceName" }, n: 3 };
    const data = await sealRec(keys, "dev:d1", value);
    // (a long word: two letters turn up in random text by chance)
    expect(data).not.toContain("demoDeviceName");
    expect(await openRec(keys, data, await recKey(keys, "dev:d1"))).toEqual({ name: "dev:d1", value });
    await expect(openRec(other, data)).rejects.toBeInstanceOf(LinkOpenError);
    // the server hands the record of one device out as another's
    await expect(openRec(keys, data, await recKey(keys, "dev:d2"))).rejects.toBeInstanceOf(LinkOpenError);
    await expect(openRec(keys, data.slice(0, -4) + "AAAA")).rejects.toBeInstanceOf(LinkOpenError);
    await expect(openRec(keys, "nonsense")).rejects.toBeInstanceOf(LinkOpenError);
  });

  it("places and fingerprints are 32 hex characters, the same on both phones, and don't mix", async () => {
    const keys = await deriveRepLinkKeys("rep-1", CODE, TOKEN);
    expect(await recKey(keys, "dev:d1")).toMatch(/^[0-9a-f]{32}$/);
    expect(await recKey(keys, "dev:d1")).toBe(await recKey(keys, "dev:d1"));
    expect(await contentHash(keys, "dev:d1")).not.toBe(await recKey(keys, "dev:d1"));
    expect(await contentHash(keys, "a")).not.toBe(await contentHash(keys, "b"));
  });

  it("a session read at thirty addresses travels many times smaller than it is", async () => {
    const keys = await deriveRepLinkKeys("rep-1", CODE, TOKEN);
    // a random ticket (does not compress by itself), the same line at every address
    const ticket = Array.from(crypto.getRandomValues(new Uint8Array(1500)), (b) => (b % 36).toString(36)).join("");
    const cookies = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`https://demo${i}.example.com/`, `Demo.Ticket=${ticket}; a=${i}`]));
    const raw = JSON.stringify(cookies).length;
    const data = await sealRec(keys, "ses:d1", cookies);
    expect(data.length * 12).toBeLessThan(raw);
    expect((await openRec(keys, data)).value).toEqual(cookies);
  });
});
