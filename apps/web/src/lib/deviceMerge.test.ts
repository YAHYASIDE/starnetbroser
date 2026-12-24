import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { deviceTwins, isMarkedNotDuplicate, mergeDevices, replaceWithNew } from "./deviceMerge";
import { deviceFingerprint, findDeviceDuplicates, knownDevicesOf, sameDeviceAs, sameDishAs, shortPrint } from "./duplicates";
import type { LedgerEntry } from "./ledgerStore";

// Fake devices only.
const dev = (id: string, extra: Partial<StarlinkAccountSummary> = {}) => ({ id, name: `DEMO ${id}`, kitNumber: "", ...extra }) as StarlinkAccountSummary;
const entry = (id: string) => ({ id, kind: "credit", amount: 100, currency: "MRU", date: "2026-10-04" }) as LedgerEntry;

describe("device twins (same email or KIT)", () => {
  it("the one-pass scan gives the same twins as comparing every pair", () => {
    // fake devices sharing a few emails / KITs, some marked «ليس مكرّرًا», some archived
    const list = Array.from({ length: 120 }, (_, i) =>
      dev(`d${i}`, {
        expectedEmail: i % 7 === 0 ? `demo${i % 5}@example.com` : `own${i}@example.com`,
        extraEmails: i % 11 === 0 ? [{ address: `Demo${i % 3}@example.com` } as never] : undefined,
        kitNumber: i % 4 === 0 ? `KIT-${1000 + (i % 6)}` : i % 9 === 0 ? "12" : "",
        notDuplicateOf: i % 13 === 0 ? [`d${i + 7}`, `d${i - 13}`] : undefined,
        archivedAt: i % 17 === 0 ? "2026-10-01" : undefined,
      }),
    );
    const active = list.filter((a) => !a.deletedAt && !a.archivedAt);
    const slow = new Map(active.flatMap((a) => {
      const twin = sameDeviceAs(a, active.filter((o) => !isMarkedNotDuplicate(a, o)));
      return twin ? [[a.id, twin.account.id] as const] : [];
    }));
    const fast = deviceTwins(list);
    expect(new Map([...fast].map(([k, v]) => [k, v.id]))).toEqual(slow);
    expect(fast.size).toBeGreaterThan(10);
  });

  it("finds the twin of each active device; deleted / archived ones don't count", () => {
    const a = dev("a", { expectedEmail: "Demo@Example.com" });
    const b = dev("b", { expectedEmail: "demo@example.com", representativeId: "r1" });
    const c = dev("c", { kitNumber: "KIT-1234-5678" });
    const d = dev("d", { kitNumber: "kit12345678" });
    const e = dev("e", { expectedEmail: "demo@example.com", deletedAt: "2026-10-01" });
    const twins = deviceTwins([a, b, c, d, e]);
    expect(twins.get("a")?.id).toBe("b");
    expect(twins.get("b")?.id).toBe("a");
    expect(twins.get("c")?.id).toBe("d");
    expect(twins.has("e")).toBe(false);
  });
});

describe("mergeDevices", () => {
  it("moves the operations, allocations and previous debts, and fills what the kept one lacks", () => {
    const keep = dev("keep", { expectedEmail: "demo@example.com", phone: "40000000" });
    const drop = dev("drop", { expectedEmail: "demo@example.com", phone: "49999999", clientId: "c1", representativeId: "r1", wifiPassword: "x" });
    const result = mergeDevices({
      keep,
      drop,
      ledger: { keep: [entry("k1")], drop: [entry("d1"), entry("d2")], other: [entry("o1")] },
      allocations: { drop: [{ id: "al", paymentEntryId: "d1", shipmentEntryId: "d2", amount: 100, currency: "MRU", createdAt: "x" }] },
      previousDebts: [{ id: "p1", accountId: "drop", date: "2026-10-01", amountUsd: 10, createdAt: "x" }],
    });
    expect(result.keepPatch).toEqual({ clientId: "c1", representativeId: "r1", wifiPassword: "x" });
    expect(result.ledger.keep!.map((x) => x.id)).toEqual(["k1", "d1", "d2"]);
    expect(result.ledger.drop).toBeUndefined();
    expect(result.ledger.other).toHaveLength(1);
    expect(result.allocations.keep).toHaveLength(1);
    expect(result.allocations.drop).toBeUndefined();
    expect(result.previousDebts[0]!.accountId).toBe("keep");
    expect(result.movedEntries).toBe(2);
  });
});

describe("the rep's app knows the operator's devices by fingerprint only", () => {
  it("warns on an email / KIT the operator has, never shows it, skips the rep's own devices", () => {
    const owner = [dev("o1", { expectedEmail: "owner@example.com", kitNumber: "KIT11112222" }), dev("mine", { expectedEmail: "mine@example.com" })];
    const known = knownDevicesOf(owner, new Set(["mine"]));
    expect(JSON.stringify(known)).not.toContain("owner@example.com");
    expect(known.emails).toContain(deviceFingerprint("owner@example.com"));
    expect(known.emails).not.toContain(deviceFingerprint("mine@example.com"));
    const hits = findDeviceDuplicates({ name: "X", expectedEmail: "OWNER@example.com " }, [], known);
    expect(hits).toEqual([{ field: "email", owner: "المسؤول", kind: "owner" }]);
    expect(findDeviceDuplicates({ name: "X", kitNumber: "kit-1111-2222" }, [], known).map((h) => h.field)).toEqual(["kit"]);
    expect(findDeviceDuplicates({ name: "X", expectedEmail: "new@example.com" }, [], known)).toEqual([]);
  });

  it("the end of a KIT's print alone (what the link gives a rep) warns as well; another KIT does not", () => {
    const known = knownDevicesOf([dev("o1", { kitNumber: "KIT11112222" })], new Set());
    const short = { ...known, kits: known.kits.map(shortPrint) };
    expect(short.kits[0]).toHaveLength(4);
    expect(findDeviceDuplicates({ name: "X", kitNumber: "kit-1111-2222" }, [], short).map((h) => h.field)).toEqual(["kit"]);
    expect(findDeviceDuplicates({ name: "X", kitNumber: "KIT11112223" }, [], short)).toEqual([]);
  });
});

describe("the same dish (what the reps' phones send)", () => {
  const owner = [dev("o1", { kitNumber: "KIT 1111-2222", expectedEmail: "one@example.com" }), dev("o2", { expectedEmail: "two@example.com" })];
  const same = (over: Partial<StarlinkAccountSummary>) => {
    const got = sameDishAs(dev("new", over), owner);
    return got && [got.account.id, got.field];
  };

  it("the KIT decides, written any way; the e-mail only where one of the two has no KIT", () => {
    expect(same({ kitNumber: "11112222" })).toEqual(["o1", "kit"]);
    expect(same({ kitNumber: "KIT99998888", expectedEmail: "one@example.com" })).toBeNull();
    expect(same({ expectedEmail: "ONE@example.com " })).toEqual(["o1", "email"]);
    expect(same({ kitNumber: "KIT99998888", expectedEmail: "two@example.com" })).toEqual(["o2", "email"]);
    // half of the KIT, typed by hand
    expect(same({ kitNumber: "2222", expectedEmail: "one@example.com" })).toEqual(["o1", "email"]);
    expect(same({ kitNumber: "KIT99998888", expectedEmail: "new@example.com" })).toBeNull();
  });

  it("«ليس مكرّرًا» on either side, or a deleted device, is no match", () => {
    expect(same({ kitNumber: "11112222", notDuplicateOf: ["o1"] })).toBeNull();
    expect(sameDishAs(dev("new", { kitNumber: "11112222" }), [{ ...owner[0]!, notDuplicateOf: ["new"] }])).toBeNull();
    expect(sameDishAs(dev("new", { kitNumber: "11112222" }), [{ ...owner[0]!, deletedAt: "2026-12-01" }])).toBeNull();
  });
});

describe("replaceWithNew (his Oct 26 2026 ask «اجعل الربط يضيف الجديد بدل القديم»)", () => {
  it("the rep's new device stays with the old one's records and customer; the old goes to the trash", () => {
    const old = dev("old", { expectedEmail: "demo@example.com", clientId: "c1", wifiPassword: "w" });
    const fresh = dev("new", { expectedEmail: "demo@example.com", representativeId: "r9", name: "DEMO rep name" });
    const other = dev("other");
    const result = replaceWithNew({
      accounts: [old, fresh, other],
      newId: "new",
      oldId: "old",
      repId: "r1",
      ledger: { old: [entry("o1"), entry("o2")], new: [entry("n1")] },
      allocations: {},
      previousDebts: [{ id: "p1", accountId: "old", date: "2026-10-01", amountUsd: 10, createdAt: "x" }],
      at: "2026-10-26T10:00:00.000Z",
    })!;
    const byId = Object.fromEntries(result.accounts.map((a) => [a.id, a]));
    expect(byId.new).toMatchObject({ name: "DEMO rep name", clientId: "c1", wifiPassword: "w", representativeId: "r1" });
    expect(byId.new!.deletedAt).toBeUndefined();
    expect(byId.old!.deletedAt).toBe("2026-10-26T10:00:00.000Z");
    expect(byId.other).toBe(other);
    expect(result.ledger.new!.map((x) => x.id)).toEqual(["n1", "o1", "o2"]);
    expect(result.ledger.old).toBeUndefined();
    expect(result.previousDebts[0]!.accountId).toBe("new");
    expect(result.movedEntries).toBe(2);
  });

  it("nothing when a device is missing or both are the same", () => {
    const base = { ledger: {}, allocations: {}, previousDebts: [], repId: "r1", at: "x" };
    expect(replaceWithNew({ ...base, accounts: [dev("a")], newId: "a", oldId: "gone" })).toBeNull();
    expect(replaceWithNew({ ...base, accounts: [dev("a")], newId: "a", oldId: "a" })).toBeNull();
  });
});
