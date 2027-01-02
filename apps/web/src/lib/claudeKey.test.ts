// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { hasClaudeKey, readClaudeKey, saveClaudeKey, sealOldClaudeKey, useVault } from "./claudeKey";
import type { Vault } from "./phoneVault";

const KEY = "sk-ant-demo-key";
/** A phone's vault in memory. */
function phone(how: { refuses?: boolean; wrong?: boolean } = {}) {
  const kept = new Map<string, string>();
  const v: Vault = async (op, name, value = "") => {
    if (how.refuses) return { ok: false };
    if (op === "set") kept.set(name, how.wrong ? "?" : value);
    if (op === "remove") kept.delete(name);
    return op === "get" ? { ok: true, value: kept.get(name) ?? null } : { ok: true };
  };
  useVault(v);
  return { kept, how };
}
const onPage = () => JSON.stringify({ ...window.localStorage });

beforeEach(() => window.localStorage.clear());

describe("🔐 the Claude key", () => {
  it("goes in the vault: the app's own storage never holds it", async () => {
    const p = phone();
    await saveClaudeKey(` ${KEY} `);
    expect(onPage()).not.toContain("sk-ant");
    expect(hasClaudeKey()).toBe(true);
    expect(await readClaudeKey()).toBe(KEY);
    await saveClaudeKey("");
    expect(hasClaudeKey()).toBe(false);
    expect(p.kept.size).toBe(0);
  });

  it("an old one moves there once, and is not lost when the phone refuses or gives back something else", async () => {
    for (const how of [{ refuses: true }, { wrong: true }]) {
      window.localStorage.setItem("starnet.claudeKey", KEY);
      phone(how);
      expect(await sealOldClaudeKey()).toBe(false);
      expect(await readClaudeKey()).toBe(KEY);
    }
    phone();
    expect(await sealOldClaudeKey()).toBe(true);
    expect(onPage()).not.toContain("sk-ant");
    expect(await readClaudeKey()).toBe(KEY);
    expect(await sealOldClaudeKey()).toBe(false);
  });

  it("no vault (the computer): kept as before", async () => {
    phone({ refuses: true });
    await saveClaudeKey(KEY);
    expect(await readClaudeKey()).toBe(KEY);
  });

  it("a vault that does not open now: no key this time, and it is not thrown away", async () => {
    const p = phone();
    await saveClaudeKey(KEY);
    p.how.refuses = true;
    expect(await readClaudeKey()).toBe("");
    expect(hasClaudeKey()).toBe(true);
    p.how.refuses = false;
    expect(await readClaudeKey()).toBe(KEY);
  });
});
