import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import { addOnRep, CLIENTS, device, devicesOn, joinOffice, linkRep, officeData, openOffice, pairMessageFor, paste, read, repPhone, repRecord, repRound, settle, sheetOf, teamRound, teamSync, write } from "../testkit/repTeam";
import type * as Run from "./repSyncRun";

// 🗂️ «هل إذا تعطلت هواتفهم تضيع حساباتهم» (Dec 28 2026) - whole phones, the real server code; fake data only.
afterEach(() => closeWorld());

const MIN = 60_000;
const NOTES = "starnet_client_notes_v1";
const DEVICE_NOTES = "starnet_device_notes_v1";
const PROMISES = "starnet_payment_promises_v1";
const AT = "2026-12-24T08:00:00.000Z";

async function world() {
  const w = await openWorld();
  const devices = ["A", "B"].flatMap((r) => [1, 2, 3].map((n) => device(`${r.toLowerCase()}00${n}`, r)));
  const { main, code } = await openOffice(w, officeData(devices, [repRecord("A", "مندوب A"), repRecord("B", "مندوب B")]));
  const linkA = await linkRep(w, main, "A");
  const linkB = await linkRep(w, main, "B");
  await teamSync(w, main);
  const second = await joinOffice(w, code, "المسؤول 2");
  const repA = await repPhone(w, "مندوب أ", "A", linkA);
  const repB = await repPhone(w, "مندوب ب", "B", linkB);
  addOnRep(repA, "new1", {}, { id: "rc1", name: "زبون بجهاز", phone: "90000001" });
  write(repA, CLIENTS, { ...read<Record<string, unknown>>(repA, CLIENTS, {}), rc2: { id: "rc2", name: "زبون بلا جهاز", createdAt: AT, updatedAt: AT } });
  write(repA, NOTES, { rc1: [{ id: "n1", text: "يدفع مساءً", createdAt: AT }] });
  write(repA, DEVICE_NOTES, { a001: { text: "على السطح", noteAt: AT } });
  write(repA, PROMISES, [{ id: "p1", clientId: "rc2", name: "زبون بلا جهاز", amount: 500, currency: "MRU", dueDate: "2026-12-30", status: "open", createdAt: AT }]);
  await settle(w, [main, second], [repA, repB], 4);
  return { w, main, second, repA, repB };
}

function hasAll(p: FakePhone) {
  const clients = read<Record<string, { name: string }>>(p, CLIENTS, {});
  expect(Object.values(clients).map((c) => c.name).sort()).toEqual(["زبون بجهاز", "زبون بلا جهاز"]);
  expect(devicesOn(p).find((d) => d.id === "new1")!.clientId).toBe("rc1");
  expect(p.data.get(NOTES)).toContain("يدفع مساءً");
  expect(p.data.get(DEVICE_NOTES)).toContain("على السطح");
  expect(read<{ id: string }[]>(p, PROMISES, []).map((x) => x.id)).toEqual(["p1"]);
}
const newPhone = async (w: World, office: FakePhone, name = "هاتف جديد") => {
  const p = w.phone(name);
  expect(await paste(w, p, await pairMessageFor(w, office, "A"))).toMatchObject({ ok: true });
  return p;
};

describe("🗂️ a rep's phone breaks", () => {
  it("the new one has his notes, promises and every customer again - and none of it shows up at the operator's or another rep's", async () => {
    const { w, main, second, repA, repB } = await world();
    hasAll(repA);
    expect((await sheetOf(w, main, "A")).lines.map((l) => l.text).join()).toContain("محفوظ مشفّرًا");
    expect((await sheetOf(w, main, "B")).lines.map((l) => l.text).join()).not.toContain("محفوظ مشفّرًا");
    const fresh = await newPhone(w, second);
    await settle(w, [main, second], [fresh, repB], 3);
    hasAll(fresh);
    for (const p of [main, second, repB]) for (const text of [...p.data.values()]) for (const mine of ["يدفع مساءً", "على السطح", "زبون بلا جهاز"]) expect(text).not.toContain(mine);
  });

  it("the lost phone's link was cancelled first, from one of the operator's phones, and made anew from the other", async () => {
    const { w, main, second, repB } = await world();
    expect(await w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).revokeRepSync("A"))).toEqual({ ok: true });
    await settle(w, [main, second], [repB], 2);
    const fresh = await newPhone(w, second);
    await settle(w, [main, second], [fresh, repB], 4);
    hasAll(fresh);
    // … and once more, before the operator's phones forget: what he wrote on the new phone comes too
    write(fresh, DEVICE_NOTES, { a001: { text: "على السطح", noteAt: AT }, a002: { text: "كتبها على الجديد", noteAt: AT } });
    await settle(w, [main, second], [fresh], 2);
    await w.on(second, async (lib) => (await lib<typeof Run>("repSyncRun")).revokeRepSync("A"));
    const third = await newPhone(w, second, "هاتف ثالث");
    await settle(w, [main, second], [third], 3);
    hasAll(third);
    expect(third.data.get(DEVICE_NOTES)).toContain("كتبها على الجديد");
  });

  it("what he deletes stays deleted, here and on the next phone", async () => {
    const { w, main, second, repA } = await world();
    write(repA, PROMISES, []);
    write(repA, NOTES, {});
    await settle(w, [main, second], [repA], 3);
    expect(read(repA, PROMISES, null)).toEqual([]);
    const fresh = await newPhone(w, main);
    await settle(w, [main, second], [fresh], 3);
    expect(read(fresh, PROMISES, [])).toEqual([]);
    expect(fresh.data.get(NOTES) ?? "{}").toBe("{}");
    expect(fresh.data.get(DEVICE_NOTES)).toContain("على السطح");
  });

  it("the old phone comes back to life: it writes nothing over the new one's; linked again, it has both", async () => {
    const { w, main, second, repA } = await world();
    const fresh = await newPhone(w, main);
    await settle(w, [main, second], [fresh], 3);
    write(fresh, DEVICE_NOTES, { ...read<Record<string, unknown>>(fresh, DEVICE_NOTES, {}), a003: { text: "من الجديد", noteAt: AT } });
    await settle(w, [main, second], [fresh], 2);
    write(repA, DEVICE_NOTES, { ...read<Record<string, unknown>>(repA, DEVICE_NOTES, {}), a002: { text: "من القديم", noteAt: AT } });
    for (let i = 0; i < 3; i++) {
      w.wait(31 * MIN);
      await repRound(w, repA);
      await repRound(w, fresh);
    }
    expect(repA.data.get(DEVICE_NOTES)).not.toContain("من الجديد");
    expect(await paste(w, repA, await pairMessageFor(w, main, "A"))).toMatchObject({ ok: true });
    await settle(w, [main, second], [repA], 3);
    expect(repA.data.get(DEVICE_NOTES)).toContain("من الجديد");
    expect(repA.data.get(DEVICE_NOTES)).toContain("من القديم");
    const last = await newPhone(w, main, "الأخير");
    await settle(w, [main, second], [last], 3);
    expect(last.data.get(DEVICE_NOTES)).toContain("من القديم");
    hasAll(last);
  });

  it("the internet breaks before the copy was read: nothing is written over it, and it comes at the next round", async () => {
    const { w, main, second } = await world();
    const fresh = await newPhone(w, main);
    const failing = (async (url: string, init?: RequestInit) => {
      if (String(url).includes("/docs/read")) throw new TypeError("no internet");
      return fetch(url, init);
    }) as typeof fetch;
    await repRound(w, fresh, { fetchFn: failing as never });
    expect(fresh.data.get(DEVICE_NOTES)).toBeUndefined();
    await settle(w, [main, second], [fresh], 3);
    hasAll(fresh);
  });

  it("a server from before this: his devices and their customers come all the same, and the copy starts once it is there", async () => {
    const { w, main, second } = await world();
    const fresh = await newPhone(w, main);
    const older = (async (url: string, init?: RequestInit) =>
      String(url).includes("/docs/") ? new Response(JSON.stringify({ ok: false, code: "forbidden", message: "x" }), { status: 403 }) : fetch(url, init)) as typeof fetch;
    // (his snapshot is made a few minutes after a change)
    for (let i = 0; i < 4; i++) {
      w.wait(6 * MIN);
      await teamRound(w, main);
      expect((await repRound(w, fresh, { fetchFn: older as never })).error).toBeUndefined();
    }
    expect(devicesOn(fresh).find((d) => d.id === "new1")!.clientId).toBeTruthy();
    expect(fresh.data.get(DEVICE_NOTES)).toBeUndefined();
    await settle(w, [main, second], [fresh], 3);
    expect(fresh.data.get(DEVICE_NOTES)).toContain("على السطح");
    expect(fresh.data.get(CLIENTS)).toContain("زبون بلا جهاز");
  });
});
