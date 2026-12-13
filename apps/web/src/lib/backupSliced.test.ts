// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildBackupEnvelope, createEncryptedBackupFileSliced, createEncryptedBackupFile, envelopeParts, readEncryptedBackupFile } from "./accountBackup";
import { bytesToBase64Sliced } from "./backupCrypto";
import { bytesToBase64 } from "./base64";
import type { StarlinkAccountSummary } from "@starnet/shared";

// Fake data only.
const accounts = [{ id: "a1", name: "جهاز تجريبي 1" }, { id: "a2", name: "demo 2" }] as unknown as StarlinkAccountSummary[];
const sessions = { a1: { "https://starlink.com": "_ga=x; token=demo-1" }, a2: { "https://starlink.com": "_ga=y" } };
const data = { starnet_clients_v1: JSON.stringify({ c1: { name: "عميل \"تجريبي\"\n" } }), starnet_cash_entries_v1: "[]" };

describe("🍰 the backup built in slices", () => {
  it("the pieces join into exactly JSON.stringify(envelope), whatever the piece size", () => {
    const envelope = buildBackupEnvelope(accounts, sessions, data);
    for (const size of [1, 40, 256_000]) expect([...envelopeParts(envelope, size)].join("")).toBe(JSON.stringify(envelope));
    const v1 = { version: 1 as const, exportedAt: "2026-12-13T00:00:00Z", accounts: [], sessions: {} };
    expect([...envelopeParts(v1)].join("")).toBe(JSON.stringify(v1));
  });

  it("the sliced file is read back by the normal reader with the same content", async () => {
    let pauses = 0;
    let t = 0;
    const pace = { clock: () => (t += 20), pause: async () => void (pauses += 1) };
    const made = await createEncryptedBackupFileSliced(accounts, sessions, "DemoPass-1", data, pace);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(JSON.parse(made.fileContents)).toMatchObject({ v: 1, z: 1 });
    const read = await readEncryptedBackupFile(made.fileContents, "DemoPass-1");
    expect(read).toMatchObject({ ok: true, accounts, sessions, data });
    expect(pauses).toBeGreaterThan(0);
    // and the normal builder's file reads the same
    const plain = await createEncryptedBackupFile(accounts, sessions, "DemoPass-1", data);
    expect(plain.ok && (await readEncryptedBackupFile(plain.fileContents, "DemoPass-1"))).toMatchObject({ ok: true, accounts, sessions, data });
  });

  it("a wrong password is refused like any other copy", async () => {
    const made = await createEncryptedBackupFileSliced(accounts, sessions, "DemoPass-1", data);
    expect(made.ok && (await readEncryptedBackupFile(made.fileContents, "other"))).toMatchObject({ ok: false });
  });

  it("the sliced base64 equals the plain one", async () => {
    const bytes = new Uint8Array(200_001).map((_, i) => (i * 31) % 251);
    expect(await bytesToBase64Sliced(bytes)).toBe(bytesToBase64(bytes));
    expect(await bytesToBase64Sliced(new Uint8Array(0))).toBe("");
  });
});
