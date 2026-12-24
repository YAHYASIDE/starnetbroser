import { describe, expect, it } from "vitest";
import type { RepModeDevice } from "./repDeviceTransfer";
import { moveModeDevices } from "./repModeMove";
import { ACCOUNTS_KEY, CLIENTS_KEY } from "./repWorkspace";

const NOW = new Date("2026-12-24T10:00:00.000Z");
const typed = (id: string, over: Partial<RepModeDevice> = {}): RepModeDevice => ({ id, clientName: "زبون تجريبي", createdAt: "2026-12-20T09:00:00.000Z", ...over });

describe("📱➡️ «أجهزة للإرسال» becomes his app's own devices", () => {
  it("the same id (its browser's sign-in stays), what he typed, and his customer", () => {
    const got = moveModeDevices({ [ACCOUNTS_KEY]: [{ id: "a1", name: "جهاز المسؤول" }], [CLIENTS_KEY]: {} }, [typed("d1", { email: "one@demo.test", kit: "KIT0001", phone: "22200000", emailPassword: "DemoPass-1", wifiPassword: "DemoWifi-1" })], NOW)!;
    const [mine, theirs] = got.stores[ACCOUNTS_KEY] as Record<string, unknown>[];
    expect(mine).toMatchObject({ id: "d1", name: "one@demo.test", expectedEmail: "one@demo.test", kitNumber: "KIT0001", expectedEmailPassword: "DemoPass-1", wifiPassword: "DemoWifi-1", clientId: "rm-d1", addedAt: "2026-12-20T09:00:00.000Z" });
    expect(theirs).toMatchObject({ id: "a1" });
    expect(got.stores[CLIENTS_KEY]).toEqual({ "rm-d1": { id: "rm-d1", name: "زبون تجريبي", phone: "22200000", createdAt: "2026-12-20T09:00:00.000Z", updatedAt: NOW.toISOString() } });
    expect(got.left).toEqual([]);
    expect(got.moved).toEqual(["one@demo.test"]);
  });

  it("a customer he has already is not made twice", () => {
    const clients = { c1: { id: "c1", name: "زبون تجريبي", phone: "22200000", createdAt: "x", updatedAt: "x" } };
    const got = moveModeDevices({ [ACCOUNTS_KEY]: [], [CLIENTS_KEY]: clients }, [typed("d1", { phone: "22200000" }), typed("d2", { clientName: "زبون آخر" }), typed("d3", { clientName: "زبون آخر" })], NOW)!;
    expect((got.stores[ACCOUNTS_KEY] as { clientId: string }[]).map((a) => a.clientId)).toEqual(["c1", "rm-d2", "rm-d2"]);
    expect(Object.keys(got.stores[CLIENTS_KEY] as object)).toEqual(["c1", "rm-d2"]);
  });

  it("one sent as a file stays there; one moved before (the phone closed in between) is not added twice", () => {
    expect(moveModeDevices({}, [typed("d1", { sentAt: "2026-12-21T00:00:00.000Z" })], NOW)).toBeNull();
    expect(moveModeDevices({}, [], NOW)).toBeNull();
    const got = moveModeDevices({ [ACCOUNTS_KEY]: [{ id: "d1" }] }, [typed("d1"), typed("d2", { sentAt: "2026-12-21T00:00:00.000Z" })], NOW)!;
    expect(got.stores).toEqual({});
    expect(got.left.map((d) => d.id)).toEqual(["d2"]);
  });
});
