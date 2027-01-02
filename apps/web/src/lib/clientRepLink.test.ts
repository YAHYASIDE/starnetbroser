import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import type { Client } from "./clientStore";
import { applyClientRepChange, changesOwner, clientRepLinks, type ClientRepChange } from "./clientRepLink";
import { computeBalanceByCurrency, type LedgerByAccount, type LedgerEntry } from "./ledgerStore";
import { autoMoveClientToRep, currentRepOfClient, ourDebtLedgerForClients, replayRepClients } from "./repClients";
import { clientRepIds } from "./repDebts";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-20T10:00:00.000Z";
const T2 = "2026-12-25T10:00:00.000Z";
const client = (more: Partial<Client> = {}): Client => ({ id: "c1", name: "زبون", createdAt: T0, updatedAt: T0, ...more });
const device = (id: string, more: Partial<StarlinkAccountSummary> = {}) => ({ id, name: id, clientId: "c1", ...more }) as StarlinkAccountSummary;
const charge = (id: string, amount: number, more: Partial<LedgerEntry> = {}) =>
  ({ id, kind: "debit", amount, currency: "MRU", date: "2026-12-10", createdAt: "2026-12-10T10:00:00.000Z", ...more }) as LedgerEntry;
const others = [device("x1", { clientId: "c2", representativeId: "r1" }), device("t1", { representativeId: "r1", deletedAt: T0 })];
const hisSegment = { repSegments: [{ repId: "r1", from: T0, carry: true }] };

/** What the customers owe us on the operator's screens. */
const owedToUs = (c: Client, accounts: StarlinkAccountSummary[], ledger: LedgerByAccount) =>
  Object.values(ourDebtLedgerForClients(ledger, accounts, [c])).reduce((n, e) => n + (computeBalanceByCurrency(e).MRU ?? 0), 0);
const repOwes = (c: Client, accounts: StarlinkAccountSummary[], ledger: LedgerByAccount, repId: string) =>
  replayRepClients({ c1: c }, accounts, ledger, []).get("c1")?.owedToUs[repId]?.MRU ?? 0;

describe("the reps on a customer", () => {
  it("tells how each one is linked", () => {
    const c = client({ repSegments: [{ repId: "r3", from: T0, carry: true }, { repId: "r1", from: T1, carry: true }] });
    expect(clientRepLinks(c, [device("d1", { representativeId: "r1" }), device("d2", { representativeId: "r2" }), ...others])).toEqual([
      { repId: "r1", kind: "owner", devices: 1 },
      { repId: "r2", kind: "devices", devices: 1 },
      { repId: "r3", kind: "name", devices: 0 },
    ]);
    expect(clientRepLinks(client(), [device("d1")])).toEqual([]);
  });
});

describe("taking a rep off", () => {
  const ledger: LedgerByAccount = { d1: [charge("e1", 10000)] };

  it("his name goes, with his devices of this customer only", () => {
    const accounts = [device("d1", { representativeId: "r1" }), device("d2", { representativeId: "r2" }), ...others];
    const out = applyClientRepChange(client(), accounts, { type: "remove", repId: "r1", carry: true }, T2);
    expect(out.accounts.map((a) => a.representativeId)).toEqual([undefined, "r2", "r1", "r1"]);
    expect(clientRepLinks(out.client, out.accounts).map((l) => l.repId)).toEqual(["r2"]);
    // ours all along: no owner change, no money moves
    expect(out.client.repSegments).toBeUndefined();
    expect(owedToUs(out.client, out.accounts, ledger)).toBe(owedToUs(client(), accounts, ledger));
  });

  it("an owner: what he owes goes with him, or stays on the rep", () => {
    const accounts = [device("d1", { representativeId: "r1" })];
    const his = client(hisSegment);
    expect([owedToUs(his, accounts, ledger), repOwes(his, accounts, ledger, "r1")]).toEqual([0, 10000]);
    const withHim = applyClientRepChange(his, accounts, { type: "remove", repId: "r1", carry: true }, T2);
    const left = applyClientRepChange(his, accounts, { type: "remove", repId: "r1", carry: false }, T2);
    for (const out of [withHim, left]) {
      expect(currentRepOfClient(out.client)).toBeUndefined();
      expect(clientRepLinks(out.client, out.accounts)).toEqual([]);
      expect(clientRepIds("c1", out.accounts, out.client)).toEqual([]);
    }
    expect(repOwes(withHim.client, withHim.accounts, ledger, "r1")).toBe(0);
    expect(repOwes(left.client, left.accounts, ledger, "r1")).toBe(10000);
  });

  it("a former one: the name only", () => {
    const c = client({ repSegments: [{ repId: "r1", from: T0, carry: true }, { from: T1, carry: true }] });
    const accounts = [device("d1")];
    const out = applyClientRepChange(c, accounts, { type: "remove", repId: "r1", carry: true }, T2);
    expect(out.client.repSegments).toEqual(c.repSegments);
    expect(out.accounts).toEqual(accounts);
    expect(clientRepLinks(out.client, out.accounts)).toEqual([]);
  });

  it("a device given to him later shows him again", () => {
    const out = applyClientRepChange(client(), [device("d1", { representativeId: "r1" })], { type: "remove", repId: "r1", carry: true }, T2);
    expect(clientRepLinks(out.client, [device("d1", { representativeId: "r1" })]).map((l) => l.repId)).toEqual(["r1"]);
  });
});

describe("putting a rep on", () => {
  const ledger: LedgerByAccount = { d1: [charge("e1", 10000)] };

  it("«زبائنه يبقون عندي»: he stays ours and owes us, his devices are the rep's", () => {
    const accounts = [device("d1"), ...others];
    const out = applyClientRepChange(client(), accounts, { type: "add", repId: "r1", as: "ours", devices: true, carry: true }, T2);
    expect(out.accounts[0]!.representativeId).toBe("r1");
    expect(clientRepLinks(out.client, out.accounts)).toEqual([{ repId: "r1", kind: "devices", devices: 1 }]);
    expect(owedToUs(out.client, out.accounts, ledger)).toBe(10000);
    expect(clientRepIds("c1", out.accounts, out.client, () => true)).toEqual([]);
    expect(autoMoveClientToRep(out.client, out.accounts, T2, () => true)).toBeNull();
  });

  it("by name alone, with no device", () => {
    const out = applyClientRepChange(client(), [], { type: "add", repId: "r1", as: "ours", devices: false, carry: true }, T2);
    expect(clientRepLinks(out.client, [])).toEqual([{ repId: "r1", kind: "name", devices: 0 }]);
    // and taken off again
    expect(clientRepLinks(applyClientRepChange(out.client, [], { type: "remove", repId: "r1", carry: true }, T2).client, [])).toEqual([]);
  });

  it("the customer becomes his: the debt with him or left with us", () => {
    for (const carry of [true, false]) {
      const out = applyClientRepChange(client(), [device("d1")], { type: "add", repId: "r1", as: "his", devices: true, carry }, T2);
      expect(currentRepOfClient(out.client)).toBe("r1");
      expect([owedToUs(out.client, out.accounts, ledger), repOwes(out.client, out.accounts, ledger, "r1")]).toEqual(carry ? [0, 10000] : [10000, 0]);
    }
  });

  it("one rep for another: only the new one shows", () => {
    const out = applyClientRepChange(client(hisSegment), [device("d1", { representativeId: "r1" })], { type: "add", repId: "r2", as: "his", devices: true, carry: true }, T2);
    expect(clientRepLinks(out.client, out.accounts)).toEqual([{ repId: "r2", kind: "owner", devices: 1 }]);
    expect(repOwes(out.client, out.accounts, ledger, "r1") + repOwes(out.client, out.accounts, ledger, "r2")).toBe(10000);
  });

  it("asks about the balance only when the owner changes", () => {
    const add = (as: "his" | "ours"): ClientRepChange => ({ type: "add", repId: "r2", as, devices: true, carry: true });
    expect([changesOwner(client(), add("ours")), changesOwner(client(), add("his")), changesOwner(client(hisSegment), add("ours"))]).toEqual([false, true, true]);
    expect([changesOwner(client(), { type: "remove", repId: "r1", carry: true }), changesOwner(client(hisSegment), { type: "remove", repId: "r1", carry: true })]).toEqual([false, true]);
  });
});
