import { describe, expect, it } from "vitest";
import { customersBack } from "./repCustomersBack";
import type { RepInbox } from "./repDownlink";

const A = "starnet_demo_accounts_v1", C = "starnet_clients_v1", NOW = "2026-12-28T10:00:00.000Z";
const inbox = { devices: { d1: { d: "paid", clientId: "c1" }, d2: { d: "paid", clientId: "c1" }, d3: { d: "paid" } }, customers: { c1: { name: "زبون", phone: "90000001", balance: {} } } } as unknown as Pick<RepInbox, "devices" | "customers">;

describe("👥 his customers on a new phone", () => {
  it("come back once, on each of their devices", () => {
    const back = customersBack({ [A]: [{ id: "d1" }, { id: "d2" }, { id: "d3" }] }, inbox, {}, NOW)!;
    expect(back.stores[A]).toEqual([{ id: "d1", clientId: "c1" }, { id: "d2", clientId: "c1" }, { id: "d3" }]);
    expect(back.stores[C]).toEqual({ c1: { id: "c1", name: "زبون", phone: "90000001", createdAt: NOW, updatedAt: NOW } });
    expect(customersBack(back.stores, inbox, back.done, NOW)).toBeNull();
  });
  it("a device that arrives later gets its customer too, and his own name for the customer stays", () => {
    const back = customersBack({ [A]: [{ id: "d1", clientId: "c1" }, { id: "d2" }], [C]: { c1: { id: "c1", name: "الاسم عنده" } } }, inbox, { d1: "c1" }, NOW)!;
    expect(back.stores).toEqual({ [A]: [{ id: "d1", clientId: "c1" }, { id: "d2", clientId: "c1" }] });
    expect(back.done).toEqual({ d1: "c1", d2: "c1" });
  });
  it("never over a customer that is here, on a deleted device, or one he took off after", () => {
    expect(customersBack({ [A]: [{ id: "d1", clientId: "mine" }, { id: "d2", deletedAt: NOW }] }, inbox, {}, NOW)).toBeNull();
    expect(customersBack({ [A]: [{ id: "d1" }] }, inbox, { d1: "c1" }, NOW)).toBeNull();
  });
});
