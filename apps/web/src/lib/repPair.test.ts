import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone } from "../testkit/phones";
import { ACCOUNTS, device, devicesOn, editDevices, joinOffice, linkRep, liveIds, officeData, openOffice, pairMessageFor, paste, read, repRecord, repRound, settle, signIn, teamRound, teamSync, viewOf, type Device } from "../testkit/repTeam";
import { pairCode, pairMessage, readPairCode, repMark } from "./repPair";
import type { RepCopy } from "./repCopy";
import type * as Pair from "./repPair";
import type * as Run from "./repSyncRun";

const SECRET = new Uint8Array(16).map((_, i) => i * 7 + 3);
const URL_ = "https://sync-demo.example.workers.dev";

describe("🔗 the code inside the message (pure)", () => {
  it("comes back out of the whole message, whatever the phone added around it", async () => {
    const who = await repMark("rep-1");
    const code = pairCode(URL_, SECRET, who);
    const want = { url: URL_, secret: Array.from(SECRET, (b) => b.toString(16).padStart(2, "0")).join(""), who };
    expect(code).toMatch(/^STARNET-REP-[A-Za-z0-9_-]{60,}$/);
    expect(readPairCode(code)).toEqual(want);
    expect(readPairCode(pairMessage("مندوب تجريبي", code))).toEqual(want);
    expect(readPairCode(`\u200f${pairMessage("مندوب تجريبي", `\u2068${code}\u2069`)}\u200f`)).toEqual(want);
    expect(readPairCode(`[12:01, 24/12] المسؤول: ${code} `)).toEqual(want);
  });

  it("a code that was not copied whole is told so; a text with no code too", async () => {
    const code = pairCode(URL_, SECRET, await repMark("rep-1"));
    for (const cut of [code.slice(0, -1), code.slice(0, -7), code.slice(0, 40), "STARNET-REP-", `${code.slice(0, 50)}\n${code.slice(50)}`]) expect(readPairCode(cut)).toBe("cut");
    // one letter mistyped
    expect(readPairCode(code.slice(0, 30) + (code[30] === "A" ? "B" : "A") + code.slice(31))).toBe("cut");
    expect(readPairCode("مرحبا")).toBe("none");
    expect(readPairCode("")).toBe("none");
  });

  it("a rep is named by a mark, never by his id", async () => {
    const mark = await repMark("rep-1");
    expect(mark).toMatch(/^[0-9a-f]{8}$/);
    expect(await repMark("rep-2")).not.toBe(mark);
  });
});

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);
const pairCalls = (p: FakePhone) => p.calls.filter((c) => c.path === "/v1/pair").length;

describe("🔗 linking a rep's phone with one message (whole phones, the real server)", () => {
  afterEach(() => closeWorld());

  async function office() {
    const w = await openWorld();
    const devices = [...ids("a", 8).map((id) => device(id, "A")), ...ids("b", 3).map((id) => device(id, "B"))];
    const { main, code } = await openOffice(w, officeData(devices, [repRecord("A", "مندوب أ"), repRecord("B", "مندوب ب")]));
    return { w, main, code };
  }

  it("he pastes the message on a new phone: his devices arrive by themselves, and nothing goes through the bot", async () => {
    const { w, main } = await office();
    const text = await pairMessageFor(w, main, "A");
    // neither his code nor his token is in the message
    const codeA = read<Record<string, string>>(main, "starnet.repDeviceCodes", {}).A!;
    const tokenA = read<Record<string, string>>(main, "starnet.repSyncTokens", {}).A!;
    expect(text).not.toContain(codeA);
    expect(text).not.toContain(tokenA);
    // … nor lies on the server in the open
    const row = w.raw.prepare("SELECT * FROM rep_pair").all()[0]!;
    expect(JSON.stringify(row)).not.toContain(codeA);
    expect(JSON.stringify(row)).not.toContain(tokenA);

    await teamRound(w, main);
    const rep = w.phone("مندوب أ");
    expect(await paste(w, rep, text)).toEqual({ ok: true, repName: "مندوب أ" });
    const got = await repRound(w, rep);
    expect(got).toMatchObject({ v2: true, changed: true });
    expect(liveIds(rep)).toEqual(ids("a", 8));
    expect(read<RepCopy>(rep, "starnet_rep_copy_v1", {} as RepCopy)).toMatchObject({ repId: "A", repName: "مندوب أ", commissionPercent: 10 });
    await teamRound(w, main);
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 8, there: 8, missing: [], extra: [], old: [] });
  });

  it("he pastes it before the operator's phone put his devices on the server: they come at the next rounds", async () => {
    const { w, main } = await office();
    const rep = w.phone("مندوب أ");
    expect((await paste(w, rep, await pairMessageFor(w, main, "A"))).ok).toBe(true);
    expect(await repRound(w, rep)).toMatchObject({ v2: false });
    expect(rep.data.has(ACCOUNTS)).toBe(false);
    await settle(w, [main], [rep], 2);
    expect(liveIds(rep)).toEqual(ids("a", 8));
  });

  it("one phone only: a second one is refused, the first may paste it again (its answer was lost on the way)", async () => {
    const { w, main } = await office();
    const text = await pairMessageFor(w, main, "A");
    const rep = w.phone("مندوب أ");
    rep.drop = (c, when) => c.path === "/v1/pair" && when === "answer";
    const lost = await paste(w, rep, text);
    expect(lost).toMatchObject({ ok: false });
    expect((lost as { message: string }).message).toContain("ما زال صالحًا");
    expect(rep.data.has("starnet.repMode")).toBe(false);
    rep.drop = () => false;
    const thief = w.phone("هاتف آخر");
    expect(await paste(w, thief, text)).toMatchObject({ ok: false });
    expect(thief.data.has("starnet.repMode")).toBe(false);
    expect((await paste(w, rep, text)).ok).toBe(true);
  });

  it("the code ends after two days, and a newer one closes the one before", async () => {
    const { w, main } = await office();
    const first = await pairMessageFor(w, main, "A");
    const second = await pairMessageFor(w, main, "A");
    const rep = w.phone("مندوب أ");
    expect(await paste(w, rep, first)).toMatchObject({ ok: false });
    w.wait(48 * 3_600_000 + 60_000);
    const late = await paste(w, rep, second);
    expect(late).toMatchObject({ ok: false });
    expect((late as { message: string }).message).toContain("انتهت");
    expect((await paste(w, rep, await pairMessageFor(w, main, "A"))).ok).toBe(true);
  });

  it("🛑 never on a phone of the operator, nor one with devices of its own, nor another rep's: refused before the server is asked", async () => {
    const { w, main, code } = await office();
    const text = await pairMessageFor(w, main, "A");
    const second = await joinOffice(w, code, "المسؤول 2");
    const before = main.data.get(ACCOUNTS);
    for (const p of [main, second]) {
      expect(await paste(w, p, text)).toMatchObject({ ok: false });
      expect(p.data.has("starnet.repMode")).toBe(false);
      expect(pairCalls(p)).toBe(0);
    }
    expect(main.data.get(ACCOUNTS)).toBe(before);

    const alone = w.phone("هاتف فيه بيانات", { [ACCOUNTS]: [{ id: "own1", name: "جهازي" }] });
    expect(await paste(w, alone, text)).toMatchObject({ ok: false });
    expect(pairCalls(alone)).toBe(0);
    expect(devicesOn(alone)).toHaveLength(1);
    // the first page offers the link only on a phone that is nobody's
    const empty = (p: FakePhone) => w.on(p, async (lib) => (await lib<typeof Pair>("repPair")).phoneIsEmpty());
    expect([await empty(main), await empty(second), await empty(alone), await empty(w.phone("بلا شيء"))]).toEqual([false, false, false, true]);
    // the samples a new app shows are nobody's devices
    const fresh = w.phone("هاتف جديد", { [ACCOUNTS]: [{ id: "demo-1", name: "مثال" }] });
    expect(await w.on(fresh, async (lib) => (await lib<typeof import("./repPair")>("repPair")).pairRefusal(await repMark("A")))).toBeNull();

    await teamRound(w, main);
    const repB = w.phone("مندوب ب");
    expect((await paste(w, repB, await pairMessageFor(w, main, "B"))).ok).toBe(true);
    await settle(w, [main], [repB], 2);
    const asked = pairCalls(repB);
    const other = await paste(w, repB, text);
    expect(other).toMatchObject({ ok: false });
    expect((other as { message: string }).message).toContain("مندوب ب");
    expect(pairCalls(repB)).toBe(asked);
    expect(liveIds(repB)).toEqual(ids("b", 3));
  });

  it("he changed his phone: the new one gets everything, the old one stops, and what he had just added is not lost", async () => {
    const { w, main } = await office();
    const old = w.phone("مندوب أ - القديم");
    await paste(w, old, await pairMessageFor(w, main, "A"));
    await settle(w, [main], [old], 3);
    signIn(w, old, "a001", "t-1");
    // a device he added goes to the server; the operator's phones are off
    editDevices(old, (list) => [...list, { ...device("mine1", undefined), clientId: undefined, renewalPlan: undefined } as unknown as Device]);
    await repRound(w, old);

    const token = read<Record<string, string>>(main, "starnet.repSyncTokens", {}).A;
    const next = w.phone("مندوب أ - الجديد");
    expect((await paste(w, next, await pairMessageFor(w, main, "A"))).ok).toBe(true);
    // his link is the same one: nothing had to be made anew
    expect(read<Record<string, string>>(main, "starnet.repSyncTokens", {}).A).toBe(token);
    await settle(w, [main], [next], 3);
    w.wait(31 * 60_000);
    await settle(w, [main], [next], 3);
    expect(liveIds(main, "A")).toEqual([...ids("a", 8), "mine1"]);
    expect(liveIds(next)).toEqual([...ids("a", 8), "mine1"]);
    expect((await viewOf(w, main, "A"))!.gaps).toMatchObject({ here: 9, there: 9, missing: [], extra: [] });

    const stopped = await repRound(w, old);
    expect(stopped.v2).toBe(true);
    expect(stopped.error).toContain("هاتف آخر");
    expect(await repRound(w, old)).toMatchObject({ skipped: "stopped" });
    // his old phone is taken up again with a new message: at once, with the same link
    expect((await paste(w, old, await pairMessageFor(w, main, "A"))).ok).toBe(true);
    expect((await repRound(w, old)).error).toBeUndefined();
    expect((await repRound(w, next)).error).toContain("هاتف آخر");
  });

  it("his link was cancelled: the message makes a new one by itself", async () => {
    const { w, main, code } = await office();
    await linkRep(w, main, "A");
    await teamSync(w, main);
    const second = await joinOffice(w, code, "المسؤول 2");
    await teamSync(w, second);
    const before = read<Record<string, string>>(second, "starnet.repSyncTokens", {}).A;
    expect(before).toBeTruthy();
    await w.on(main, async (lib) => (await lib<typeof Run>("repSyncRun")).revokeRepSync("A"));
    // the second phone has not heard of it yet
    const text = await pairMessageFor(w, second, "A");
    expect(read<Record<string, string>>(second, "starnet.repSyncTokens", {}).A).not.toBe(before);
    const rep = w.phone("مندوب أ");
    expect((await paste(w, rep, text)).ok).toBe(true);
    await settle(w, [second, main], [rep], 3);
    expect(liveIds(rep)).toEqual(ids("a", 8));
  });

  it("this phone of the team did not hear of his link yet: it never cuts the phone he works with - unless the operator says so", async () => {
    const { w, main, code } = await office();
    const second = await joinOffice(w, code, "المسؤول 2");
    const rep = w.phone("مندوب أ");
    await paste(w, rep, await pairMessageFor(w, main, "A"));
    // (the main phone's news did not reach the second one)
    const make = (renew?: boolean) => w.on(second, async (lib) => (await lib<typeof Pair>("repPair")).makeRepPair("A", { renew }));
    const got = await make();
    expect(got).toMatchObject({ ok: false, elsewhere: true });
    expect(read(second, "starnet.repSyncTokens", {})).toEqual({});
    expect((await repRound(w, rep)).error).toBeUndefined();
    // «نعم، ربط جديد»
    expect((await make(true)).ok).toBe(true);
    expect((await repRound(w, rep)).error).toContain("أُلغي ربط هاتفك");
  });

  it("the operator sees whether the message was used: waiting, taken, or none", async () => {
    const { w, main } = await office();
    const state = () => w.on(main, async (lib) => (await lib<typeof Pair>("repPair")).pairState("A"));
    expect(await state()).toBeNull();
    const text = await pairMessageFor(w, main, "A");
    const waiting = await state();
    expect(waiting?.takenAt).toBeNull();
    expect(Date.parse(waiting!.exp)).toBeGreaterThan(w.now().getTime() + 47 * 3_600_000);
    await paste(w, w.phone("مندوب أ"), text);
    expect((await state())?.takenAt).toBeTruthy();
    main.drop = () => true;
    expect(await state()).toBeNull();
  });
});
