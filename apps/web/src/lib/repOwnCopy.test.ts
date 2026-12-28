import { describe, expect, it } from "vitest";
import { layOwn, lighterCopy, ownCopy, ownEmpty, ownText, readOwnCopy } from "./repOwnCopy";

const ACCOUNTS = "starnet_demo_accounts_v1";
const CLIENTS = "starnet_clients_v1";
const NOTES = "starnet_client_notes_v1";
const DEVICE_NOTES = "starnet_device_notes_v1";
const PROMISES = "starnet_payment_promises_v1";
const T1 = "2026-12-01T10:00:00.000Z";
const T2 = "2026-12-02T10:00:00.000Z";

const phone = () => ({
  [ACCOUNTS]: [{ id: "d1", clientId: "c1" }, { id: "d2" }, { id: "d3", clientId: "c1", deletedAt: T1 }, { id: "d4", clientId: "ghost" }],
  [CLIENTS]: { c1: { id: "c1", name: "أ", updatedAt: T1 }, c2: { id: "c2", name: "بلا جهاز", updatedAt: T1 } },
  [NOTES]: { c1: [{ id: "n1", text: "يدفع مساءً", createdAt: T1 }] },
  [DEVICE_NOTES]: { d1: { text: "على السطح", noteAt: T1, history: [{ text: "قديمة", at: T1 }] } },
  [PROMISES]: [{ id: "p1", name: "أ", amount: 500, currency: "MRU", status: "open", createdAt: T1 }],
  starnet_customer_ledger_v1: { d1: [{ id: "m1", amount: 9 }] },
});

describe("🗂️ what lives only on a rep's phone", () => {
  it("holds his notes, promises and customers, and which device each is on - never the money or the devices", () => {
    const copy = ownCopy(phone());
    expect(Object.keys(copy.stores).sort()).toEqual([CLIENTS, NOTES, DEVICE_NOTES, PROMISES].sort());
    expect(copy.on).toEqual({ d1: "c1" });
    expect(ownText(copy)).not.toContain("m1");
    expect(ownEmpty(ownCopy({ [ACCOUNTS]: [{ id: "d1" }] }))).toBe(true);
  });

  it("an empty new phone gets all of it, and its devices their customers", () => {
    const copy = readOwnCopy(JSON.stringify(ownCopy(phone())))!;
    const got = layOwn({ [ACCOUNTS]: [{ id: "d1" }, { id: "d2" }] }, copy)!;
    expect(got[ACCOUNTS]).toEqual([{ id: "d1", clientId: "c1" }, { id: "d2" }]);
    expect(got[CLIENTS]).toEqual(phone()[CLIENTS]);
    expect(got[NOTES]).toEqual(phone()[NOTES]);
    expect(got[DEVICE_NOTES]).toEqual(phone()[DEVICE_NOTES]);
    expect(got[PROMISES]).toEqual(phone()[PROMISES]);
    // laid once more: nothing to change
    expect(layOwn({ ...got }, copy)).toBeNull();
  });

  it("nothing here is removed, the newer writing stays, a device's own customer stays", () => {
    const here = {
      [ACCOUNTS]: [{ id: "d1", clientId: "c9" }],
      [CLIENTS]: { c9: { id: "c9", name: "هنا", updatedAt: T2 }, c1: { id: "c1", name: "أحدث", updatedAt: T2 } },
      [NOTES]: { c1: [{ id: "n2", text: "جديدة", createdAt: T2 }] },
      [PROMISES]: [{ id: "p1", name: "أ", amount: 500, currency: "MRU", status: "kept", createdAt: T1, resolvedAt: T2 }],
      [DEVICE_NOTES]: { d1: { text: "أقدم", noteAt: "2026-11-01T10:00:00.000Z" } },
    };
    const got = layOwn(here, ownCopy(phone()))!;
    expect(got[ACCOUNTS]).toBeUndefined();
    expect(got[CLIENTS]).toMatchObject({ c9: { name: "هنا" }, c1: { name: "أحدث" }, c2: { name: "بلا جهاز" } });
    expect((got[NOTES] as { c1: { id: string }[] }).c1.map((n) => n.id)).toEqual(["n2", "n1"]);
    expect(got[PROMISES]).toBeUndefined();
    expect((got[DEVICE_NOTES] as { d1: { text: string } }).d1.text).toBe("على السطح");
  });

  it("too big: only the older device notes stay out; damaged text is no copy", () => {
    expect((lighterCopy(ownCopy(phone())).stores[DEVICE_NOTES] as Record<string, unknown>).d1).toEqual({ text: "على السطح", noteAt: T1 });
    for (const bad of [null, "", "{", "[]", '{"v":2,"stores":{},"on":{}}']) expect(readOwnCopy(bad)).toBeNull();
  });
});
