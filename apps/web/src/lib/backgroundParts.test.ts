import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALWAYS_ON_PARTS, BACKGROUND_PARTS, OLD_SAFE_MODE_KEYS, partRunsIn, PARTS_OFF_KEY, retireSafeMode } from "./backgroundParts";

function fakeStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, removeItem: (k: string) => void data.delete(k) };
}

describe("🧩 background parts - the safe mode is gone (his Dec 12 2026 decision)", () => {
  it("a phone stuck in the old safe mode runs everything again after the update", () => {
    const s = fakeStorage({
      "starnet.safeMode": "1",
      "starnet.safeAllowed": '["link"]',
      "starnet.safeAsk": "1",
      "starnet.safeAuto": "1",
      "starnet.boots": "[1,2,3]",
      "starnet.somethingElse": "keep",
    });
    expect(retireSafeMode(s)).toBe(true);
    for (const key of OLD_SAFE_MODE_KEYS) expect(s.getItem(key)).toBeNull();
    expect(s.getItem("starnet.somethingElse")).toBe("keep");
    // with nothing stopped, every part runs
    for (const p of BACKGROUND_PARTS) expect(partRunsIn({ off: [] }, p.id)).toBe(true);
  });

  it("is harmless on a clean phone and when run again", () => {
    const s = fakeStorage({});
    expect(retireSafeMode(s)).toBe(false);
    expect(retireSafeMode(s)).toBe(false);
  });

  it("never touches the parts HE stopped himself", () => {
    const s = fakeStorage({ [PARTS_OFF_KEY]: '["reps"]', "starnet.safeMode": "1" });
    retireSafeMode(s);
    expect(s.getItem(PARTS_OFF_KEY)).toBe('["reps"]');
  });

  it("the team link (Cloudflare's sync too) and the bots can never be stopped", () => {
    expect([...ALWAYS_ON_PARTS].sort()).toEqual(["link", "telegram"]);
    const everythingStopped = { off: BACKGROUND_PARTS.map((p) => p.id) };
    expect(partRunsIn(everythingStopped, "link")).toBe(true);
    expect(partRunsIn(everythingStopped, "telegram")).toBe(true);
    expect(partRunsIn(everythingStopped, "reps")).toBe(false);
    expect(partRunsIn({ off: ["reps"] }, "chat")).toBe(true);
  });

  it("the background page runs only the link", () => {
    expect(partRunsIn({ off: [], bg: true }, "link")).toBe(true);
    expect(partRunsIn({ off: [], bg: true }, "chat")).toBe(false);
  });

  it("nothing in the app counts opens, enters a safe mode, or shows its banner any more", () => {
    const root = join(__dirname, "..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(full);
      }
    };
    walk(root);
    const offenders = files.filter((f) => {
      if (f.endsWith("backgroundParts.ts") || f.endsWith("bigStorage.ts")) return false; // the clean-up list and the native-only key list
      return /safeMode|SAFE_MODE|SafeMode|starnet\.boots|safe-mode-banner/.test(readFileSync(f, "utf8").replaceAll("retireSafeMode", ""));
    });
    expect(offenders).toEqual([]);
  });
});
