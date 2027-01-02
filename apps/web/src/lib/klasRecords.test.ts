// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";

vi.mock("./settingsStore", async (real) => ({ ...(await real<typeof import("./settingsStore")>()), isDemoMode: () => true }));
vi.mock("./assistantTools", () => ({ assistantTools: () => [] }));

const { askForMany, klasTools } = await import("./klasTools");
const { canUndoKlas, KLAS_LOG_KEY, loadKlasLog, undoKlasAction } = await import("./klasLog");
const { createClient, loadClientStore, saveClientStore } = await import("./clientStore");
const { commitDemoAccounts, loadDemoAccounts } = await import("./demoAccountStore");
const { withoutSeen } = await import("./klasSeen");
const { loadFacts } = await import("./klasMemory");
const { loadClientNotes } = await import("./clientNotes");
const { loadDeviceNotes, saveDeviceNote, saveDeviceNotes } = await import("./deviceNotes");
const { klasNotes } = await import("./klasNotes");

// Fake people, devices and passwords only.
const device = (id: string, name: string, more: Partial<StarlinkAccountSummary> = {}) =>
  ({ id, name, status: "disconnected", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", expectedEmail: `${id}@example.com`, starlinkPassword: "DemoPass-1", wifiPassword: "DemoWifi-1", ...more }) as unknown as StarlinkAccountSummary;
const effects = () => ({ changed: false });
const run = async (name: string, input: Record<string, unknown>, tools = klasTools(effects())) => String(await tools.find((t) => t.name === name)!.run(input));
const names = () => Object.values(loadClientStore()).map((c) => c.name);

beforeEach(() => {
  window.localStorage.clear();
  saveClientStore(createClient({}, { name: "سالم", phone: "22000001" }).store);
  commitDemoAccounts([], [device("d1", "جهاز سالم"), device("d2", "جهاز أحمد")], "test");
});

describe("👤 customers", () => {
  it("adds one once, by number or name, and takes them back", async () => {
    expect(await run("add_customer", { name: "زبون تجريبي", phone: "22000002" })).toContain("تم");
    expect(await run("add_customer", { name: "اسم آخر", phone: "+222 22 00 00 02" })).toContain("موجود من قبل");
    expect(names().sort()).toEqual(["زبون تجريبي", "سالم"].sort());
    expect(undoKlasAction(loadKlasLog()[0]!.id)).toBe(true);
    expect(names()).toEqual(["سالم"]);
  });

  it("does not take back one who has a device since", async () => {
    await run("add_customer", { name: "زبون تجريبي", phone: "22000002" });
    const id = Object.values(loadClientStore()).find((c) => c.phone === "22000002")!.id;
    const base = loadDemoAccounts([]);
    commitDemoAccounts(base, base.map((a) => (a.id === "d1" ? { ...a, clientId: id } : a)), "test");
    expect(undoKlasAction(loadKlasLog()[0]!.id)).toBe(false);
    expect(names()).toHaveLength(2);
  });

  it("changes a number, never to another customer's, and back", async () => {
    await run("add_customer", { name: "أحمد", phone: "22000002" });
    expect(await run("edit_customer", { who: "أحمد", phone: "22000001" })).toContain("زبون آخر");
    expect(await run("edit_customer", { who: "أحمد", phone: "22000003" })).toContain("تم");
    expect(Object.values(loadClientStore()).find((c) => c.name === "أحمد")!.phone).toBe("22000003");
    undoKlasAction(loadKlasLog()[0]!.id);
    expect(Object.values(loadClientStore()).find((c) => c.name === "أحمد")!.phone).toBe("22000002");
  });
});

describe("🔑 devices and their passwords", () => {
  it("reads them, writes them, and none is written down", async () => {
    expect(await run("device_logins", { who: "جهاز سالم" })).toContain("DemoPass-1");
    expect(await run("edit_device", { who: "جهاز سالم", starlink_password: "DemoPass-2", name: "جهاز سالم 2" })).toContain("تم");
    const now = loadDemoAccounts([]).find((a) => a.id === "d1")!;
    expect([now.name, now.starlinkPassword, now.wifiPassword]).toEqual(["جهاز سالم 2", "DemoPass-2", "DemoWifi-1"]);
    expect(window.localStorage.getItem(KLAS_LOG_KEY)).not.toMatch(/DemoPass/);
    expect(withoutSeen("كانت DemoPass-1 وصارت DemoPass-2")).toBe("كانت ••• وصارت •••");
    await run("remember_fact", { text: "سالم كلمته DemoPass-2" });
    expect(loadFacts()[0]!.text).not.toContain("DemoPass");
    const act = loadKlasLog()[0]!;
    expect(canUndoKlas(act)).toBe(true);
    expect(undoKlasAction(act.id)).toBe(true);
    const back = loadDemoAccounts([]).find((a) => a.id === "d1")!;
    expect([back.name, back.starlinkPassword]).toEqual(["جهاز سالم", "DemoPass-1"]);
  });

  it("asks which one when the name fits several, and keeps an email to one device", async () => {
    expect(await run("edit_device", { who: "جهاز", name: "x" })).toContain("يطابق 2");
    expect(await run("edit_device", { who: "جهاز أحمد", email: "d1@example.com" })).toContain("جهاز آخر");
  });
});

it("✋ the fourth change of one job asks once; «لا» stops the rest", async () => {
  const asked: string[] = [];
  let yes = true;
  const add = async (tools: ReturnType<typeof klasTools>, from: number) => {
    for (let i = 0; i < 5; i++) await run("add_customer", { name: `ز${from + i}`, phone: `220010${from + i}` }, tools);
  };
  await add(askForMany(klasTools(effects()), async (q) => (asked.push(q), yes)), 10);
  expect([names().length, asked.length]).toEqual([6, 1]);
  yes = false;
  await add(askForMany(klasTools(effects()), async (q) => (asked.push(q), yes)), 20);
  expect([names().length, asked.length]).toEqual([9, 2]);
});

describe("🧠 what he teaches about one customer or device", () => {
  const notes = () => loadClientNotes()[Object.keys(loadClientStore())[0]!] ?? [];

  it("becomes a note on the customer's card, once, and «تراجع» takes it off", async () => {
    expect(await run("remember_fact", { who: "سالم", text: "يدفع آخر الشهر" })).toContain("تم");
    // «جهاز سالم» is his device: the customer comes first
    expect(notes()).toMatchObject([{ text: "يدفع آخر الشهر", klas: true }]);
    expect(loadFacts()).toEqual([]);
    expect(await run("remember_fact", { who: "سالم", text: "يدفع آخر الشهر" })).toContain("من قبل");
    expect(notes()).toHaveLength(1);
    expect(klasNotes().map((n) => n.text)).toEqual(["يدفع آخر الشهر"]);
    undoKlasAction(loadKlasLog()[0]!.id);
    expect(notes()).toEqual([]);
  });

  it("a device's goes after his own words, and back", async () => {
    saveDeviceNotes(saveDeviceNote({}, "d2", { text: "على السطح", pin: true }));
    await run("remember_fact", { who: "جهاز أحمد", text: "طبقه مكسور" });
    expect(loadDeviceNotes().d2).toMatchObject({ text: "على السطح · طبقه مكسور", klas: true, pinnedAt: expect.any(String) });
    undoKlasAction(loadKlasLog()[0]!.id);
    expect(loadDeviceNotes().d2!.text).toBe("على السطح");
    // one that does not fit: his is kept in the device's log
    saveDeviceNotes(saveDeviceNote({}, "d2", { text: "ط".repeat(295), pin: false }));
    await run("remember_fact", { who: "جهاز أحمد", text: "طبقه مكسور" });
    expect(loadDeviceNotes().d2).toMatchObject({ text: "طبقه مكسور", history: [{ text: "ط".repeat(295) }] });
  });

  it("someone unknown is asked about; a password in it is not kept", async () => {
    expect(await run("remember_fact", { who: "مجهول تمامًا", text: "x" })).toContain("لم أجد");
    await run("remember_fact", { who: "سالم", text: "كلمة المرور: DemoPass-9" });
    expect(JSON.stringify(loadClientNotes())).not.toContain("DemoPass-9");
  });

  it("a correction replaces the old fact; «انسَ» takes it away; a wrong code changes nothing", async () => {
    await run("remember_fact", { text: "سعر الشهر 4500" });
    const code = `#${loadFacts()[0]!.id.slice(-5)}`;
    expect(await run("remember_fact", { text: "سعر الشهر 5000", replaces: "#zzzzz" })).toContain("لم أغيّر");
    expect(await run("remember_fact", { text: "سعر الشهر 5000", replaces: code })).toBe("صحّحتها.");
    expect(loadFacts().map((f) => f.text)).toEqual(["سعر الشهر 5000"]);
    expect(await run("remember_fact", { text: "", replaces: `#${loadFacts()[0]!.id.slice(-5)}` })).toBe("نسيتها.");
    expect(loadFacts()).toEqual([]);
  });
});
