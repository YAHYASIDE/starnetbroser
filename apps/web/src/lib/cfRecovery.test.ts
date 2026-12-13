import { describe, expect, it } from "vitest";
import { handle } from "../../../../packages/sync-cloud/src/core";
import { testDb } from "../../../../packages/sync-cloud/src/testDb";
import { collectAppData, createEncryptedBackupFile, readEncryptedBackupFile, restoreAppData } from "./accountBackup";
import { applyRestoredCfRecovery, backupHasCfKey, CF_RECOVERED_KEY, CF_RECOVERY_BACKUP_KEY, cfRecoveryOf, loadCfRecovered, withCfRecovery } from "./cfRecovery";
import { cfCreate, cfJoinRecovered, cfSeed, loadCfConfig, loadCfState, runCfRound } from "./cfSync";
import { isLinkedKey, type LinkStorage } from "./deviceLink";
import type { FetchFn } from "./firestoreRest";

/** 🔑 The team's key inside every encrypted backup, and how a restored phone gets back into the team (fake values only). */

const URL_ = "https://sync-test.example.workers.dev";
const PASSWORD = "DemoPass-1";

class Store {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}
const linkOf = (st: Store): LinkStorage => ({
  readAll: () => Object.fromEntries([...st.data].filter(([k]) => isLinkedKey(k))),
  read: (k) => st.getItem(k),
  write: (k, v) => (v === null ? st.removeItem(k) : st.setItem(k, v)),
  getSetting: (k) => st.getItem(k),
  setSetting: (k, v) => (v === null ? st.removeItem(k) : st.setItem(k, v)),
});

async function fakeCloudflare() {
  const db = await testDb();
  const fetchFn: FetchFn = async (url, init) => {
    const u = new URL(url);
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const out = await handle(db, { method: init?.method ?? "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), bearer: auth.startsWith("Bearer ") ? auth.slice(7) : null, body, size: String(init?.body ?? "").length }, new Date());
    return new Response(JSON.stringify(out.json), { status: out.status });
  };
  return fetchFn;
}

const CASH = "starnet_cash_entries_v1";

async function ownerPhone(fetchFn: FetchFn) {
  const st = new Store();
  st.setItem(CASH, JSON.stringify([{ id: "c1", amount: 5 }, { id: "c2", amount: 6 }]));
  await cfCreate(linkOf(st), URL_, "YAHYA 1", fetchFn);
  await cfSeed(linkOf(st), fetchFn, new Date("2026-12-12T08:00:00Z"));
  return st;
}

describe("🔑 what a backup carries", () => {
  it("an owner's settings give both secrets, a member's one; a phone with none carries nothing", async () => {
    const fetchFn = await fakeCloudflare();
    const owner = await ownerPhone(fetchFn);
    const info = cfRecoveryOf(owner)!;
    const cfg = loadCfConfig(linkOf(owner))!;
    expect(info).toMatchObject({ url: URL_, key: cfg.key, memberSecret: cfg.memberSecret, ownerSecret: cfg.secret });
    expect(withCfRecovery({ [CASH]: "[]" }, new Store())).toEqual({ [CASH]: "[]" });
    expect(backupHasCfKey(withCfRecovery({ [CASH]: "[]" }, owner))).toBe(true);
  });

  it("the key goes into the password-encrypted file and comes out with the password only", async () => {
    const fetchFn = await fakeCloudflare();
    const owner = await ownerPhone(fetchFn);
    const key = loadCfConfig(linkOf(owner))!.key;
    const data = withCfRecovery(collectAppData(owner), owner);
    const made = await createEncryptedBackupFile([], {}, PASSWORD, data);
    expect(made.ok).toBe(true);
    const file = (made as { fileContents: string }).fileContents;
    expect(file).not.toContain(key);
    expect(file).not.toContain("workers.dev");
    expect((await readEncryptedBackupFile(file, "wrong-pass")).ok).toBe(false);
    const read = await readEncryptedBackupFile(file, PASSWORD);
    expect(read.ok && backupHasCfKey(read.data)).toBe(true);
  });

  it("the carrier is never a store the team link would carry", () => {
    expect(isLinkedKey(CF_RECOVERY_BACKUP_KEY)).toBe(false);
  });
});

describe("♻️ a restore brings the key back; the phone joins fresh with it", () => {
  async function restoredPhone(backupFrom: Store, fetchFn: FetchFn) {
    const made = await createEncryptedBackupFile([], {}, PASSWORD, withCfRecovery(collectAppData(backupFrom), backupFrom));
    const read = await readEncryptedBackupFile((made as { fileContents: string }).fileContents, PASSWORD);
    if (!read.ok) throw new Error("unreadable");
    const fresh = new Store();
    restoreAppData(fresh, read.data);
    const waiting = applyRestoredCfRecovery(fresh);
    return { fresh, waiting, fetchFn };
  }

  it("keeps it aside: the carrier is removed, nothing is switched on, no round runs with the old data", async () => {
    const fetchFn = await fakeCloudflare();
    const owner = await ownerPhone(fetchFn);
    const { fresh, waiting } = await restoredPhone(owner, fetchFn);
    expect(waiting).toBe(true);
    expect(fresh.getItem(CF_RECOVERY_BACKUP_KEY)).toBeNull();
    expect(loadCfConfig(linkOf(fresh))).toBeNull();
    expect(loadCfRecovered(fresh)).toMatchObject({ url: URL_ });
    expect((await runCfRound(linkOf(fresh), fetchFn, new Date("2026-12-12T09:00:00Z"))).ok).toBe(false);
  });

  it("joining with it takes the team's CURRENT copy (not the older restored data), and the owner is the owner again", async () => {
    const fetchFn = await fakeCloudflare();
    const owner = await ownerPhone(fetchFn);
    const { fresh } = await restoredPhone(owner, fetchFn);
    // meanwhile the team moved on (a new record from the owner)
    owner.setItem(CASH, JSON.stringify([{ id: "c1", amount: 5 }, { id: "c2", amount: 6 }, { id: "c3", amount: 7 }]));
    await runCfRound(linkOf(owner), fetchFn, new Date("2026-12-12T09:00:00Z"));
    const joined = await cfJoinRecovered(linkOf(fresh), "YAHYA 1", fetchFn, new Date("2026-12-12T10:00:00Z"));
    expect(joined.ok).toBe(true);
    expect((JSON.parse(fresh.getItem(CASH)!) as { id: string }[]).map((r) => r.id)).toEqual(["c1", "c2", "c3"]);
    const cfg = loadCfConfig(linkOf(fresh))!;
    expect(cfg).toMatchObject({ role: "owner", ready: true, enabled: true });
    expect(cfg.secret).toBe(loadCfConfig(linkOf(owner))!.secret);
    expect(loadCfRecovered(fresh)).toBeNull();
    // the round that follows sends nothing back of the old restored copy
    const after = await runCfRound(linkOf(fresh), fetchFn, new Date("2026-12-12T10:05:00Z"));
    expect(after).toMatchObject({ ok: true, sent: 0 });
    expect(loadCfState(linkOf(fresh)).cursor).toBeGreaterThan(0);
  });

  it("a member's backup joins as a member", async () => {
    const fetchFn = await fakeCloudflare();
    const owner = await ownerPhone(fetchFn);
    const { cfJoinCode } = await import("./cfSync");
    const { cfJoin } = await import("./cfSync");
    const member = new Store();
    const joined = await cfJoin(linkOf(member), cfJoinCode({ url: URL_, key: loadCfConfig(linkOf(owner))!.key, memberSecret: loadCfConfig(linkOf(owner))!.memberSecret! }), "Demo member", fetchFn, new Date("2026-12-12T09:00:00Z"));
    expect(joined.ok).toBe(true);
    const { fresh } = await restoredPhone(member, fetchFn);
    const again = await cfJoinRecovered(linkOf(fresh), "", fetchFn, new Date("2026-12-12T10:00:00Z"));
    expect(again.ok).toBe(true);
    expect(loadCfConfig(linkOf(fresh))).toMatchObject({ role: "member", ready: true });
  });

  it("a phone already in that very team has nothing to join (its settings stay)", async () => {
    const fetchFn = await fakeCloudflare();
    const owner = await ownerPhone(fetchFn);
    const made = await createEncryptedBackupFile([], {}, PASSWORD, withCfRecovery(collectAppData(owner), owner));
    const read = await readEncryptedBackupFile((made as { fileContents: string }).fileContents, PASSWORD);
    if (!read.ok) throw new Error("unreadable");
    restoreAppData(owner, read.data);
    expect(applyRestoredCfRecovery(owner)).toBe(false);
    expect(owner.getItem(CF_RECOVERED_KEY)).toBeNull();
    expect(owner.getItem(CF_RECOVERY_BACKUP_KEY)).toBeNull();
  });

  it("a failed join keeps the key for another try", async () => {
    const fetchFn = await fakeCloudflare();
    const owner = await ownerPhone(fetchFn);
    const { fresh } = await restoredPhone(owner, fetchFn);
    const down: FetchFn = async () => new Response("{}", { status: 500 });
    expect((await cfJoinRecovered(linkOf(fresh), "x", down)).ok).toBe(false);
    expect(loadCfRecovered(fresh)).not.toBeNull();
  });
});
