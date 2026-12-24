import { describe, expect, it } from "vitest";
import {
  absorbTwins, changedAt, deviceText, diffDown, downLeaks, foldDown, INDEX_NAME, INBOX_NAME, inOrder, MAIN_NAME, RATES_NAME, readAgainFrom, safeCurrencies, safeDevice, safeRep, tooManyLeave, wantedDeviceRecords, wantedKnown, wantedSettings, whoWrites, YIELD_MS,
  type DownKind, type DownRow, type HeldDown,
} from "./repLinkDown";
import type { Representative } from "./repStore";
import { ACCOUNTS_KEY, CLIENTS_KEY, DEVICE_ALERTS_STORE_KEY, type StoreValues } from "./repWorkspace";

const dev = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `جهاز ${id}`, representativeId: "A", kitNumber: `KIT-${id}`, ...over });
const rep = (over: Partial<Representative> = {}) => ({ id: "A", name: "مندوب أ", commissionPercent: 10, createdAt: "x", updatedAt: "x", ...over }) as Representative;

describe("🔒 what may leave", () => {
  it("the operator's cost, card, invoice and customer never go; a field nobody decided about does not either", () => {
    const secret = { clientId: "c9", renewalPlan: { usd: 90 }, travelRegistrationPrice: 5, paymentCardLast4: "0000", storeInvoiceId: "i1", storeSaleUnitId: "u1", dotTrace: "t", somethingNew: 1 };
    const out = safeDevice(dev("a1", { ...secret, wifiPassword: "DemoWifi-1" }));
    expect(out).toEqual(dev("a1", { wifiPassword: "DemoWifi-1" }));
    for (const key of Object.keys(secret)) if (key !== "somethingNew") expect(downLeaks("dev:a1", { a: { ...out, [key]: 1 } })).toEqual([key]);
    expect(downLeaks("dev:a1", { a: out })).toEqual([]);
    expect(downLeaks("dev:a1", { a: { extraEmails: [{ profit: 1 }] } })).toEqual(["profit"]);
  });

  it("his own rate goes without the operator's real one beside it; a currency without who changed it", () => {
    const his = safeRep(rep({ usdRates: { MRU: 42, base: { MRU: 40 } } as never, customersHidden: true, autoStatement: true } as never));
    expect(his.usdRates).toEqual({ MRU: 42 });
    expect(his).not.toHaveProperty("customersHidden");
    expect(safeCurrencies({ MRU: { code: "MRU", rateFromUsd: 40, changes: [{ by: "المسؤول 2" }] }, bad: 5 })).toEqual({ MRU: { code: "MRU", rateFromUsd: 40 } });
  });

  it("only HIS live devices, each with its own alerts; the others are fingerprints that can't be read back", () => {
    const stores: StoreValues = {
      [ACCOUNTS_KEY]: [dev("a1"), dev("a2", { deletedAt: "x" }), dev("a3", { archivedAt: "x" }), dev("b1", { representativeId: "B", expectedEmail: "one@demo.test" }), dev("n1", { representativeId: undefined })],
      [DEVICE_ALERTS_STORE_KEY]: { a1: [{ id: "w1", text: "تنبيه" }], b1: [{ id: "w2", text: "لغيره" }] },
    };
    const got = wantedDeviceRecords(stores, "A");
    expect(Object.keys(got)).toEqual(["dev:a1", INDEX_NAME]);
    expect(got["dev:a1"]!.value).toMatchObject({ al: [{ id: "w1" }] });
    expect(got[INDEX_NAME]!.value).toEqual({ ids: ["a1"] });
    const known = JSON.stringify(wantedKnown(stores, "A").value);
    expect(known).not.toContain("one@demo.test");
    expect((wantedKnown(stores, "A").value as { emails: string[] }).emails).toHaveLength(1);
  });

  it("of the others' KITs only the end of the print goes: enough for a warning, too little to try numbers until one fits", () => {
    const stores: StoreValues = { [ACCOUNTS_KEY]: [dev("a1"), dev("b1", { representativeId: "B" }), dev("b2", { representativeId: "B" }), dev("b3", { representativeId: undefined, kitNumber: "KIT-b1" })] };
    const { kits } = wantedKnown(stores, "A").value as { kits: string[] };
    expect(kits.map((k) => k.length)).toEqual([4, 4]);
    expect(kits).toEqual([...kits].sort());
  });

  it("the settings: only refusals of devices, and the permissions in one order on every phone", () => {
    const main = wantedSettings({ rep: rep(), stores: {}, rejected: { [`${ACCOUNTS_KEY}|d1`]: "v", "starnet_cash_v1|x": "v" } })[MAIN_NAME]!;
    expect(main.value).toMatchObject({ repName: "مندوب أ", rejected: { [`${ACCOUNTS_KEY}|d1`]: "v" } });
    expect(Object.keys((main.value as { rejected: object }).rejected)).toHaveLength(1);
  });
});

describe("🧮 what must be written", () => {
  it("a Starlink read of the same day writes nothing new; another day, status or alert does", () => {
    const text = (over: Record<string, unknown>, al: Record<string, unknown>[] = []) => deviceText(dev("a1", { lastSuccessfulScanAt: "2026-12-24T08:00:00.000Z", ...over }), al);
    expect(text({ lastSuccessfulScanAt: "2026-12-24T20:00:00.000Z", lastUpdated: "x", dataUsageGb: 5 })).toBe(text({}));
    expect(text({ lastSuccessfulScanAt: "2026-12-25T08:00:00.000Z" })).not.toBe(text({}));
    expect(text({ dishStatus: "offline" })).not.toBe(text({}));
    expect(text({}, [{ id: "w1" }])).not.toBe(text({}));
  });

  const item = (name: string, h: string, kind: DownKind = "dev") => ({ name, k: `k-${name}`, h, kind });
  const held = (rows: Record<string, [string, 0 | 1, DownKind]>): HeldDown => rows;

  it("the differences only, the list of his devices last; a device that left goes away, a sign-in or a setting does not", () => {
    const diff = diffDown(
      [item("idx", "i2", "idx"), item("a", "1"), item("b", "new"), item("c", "1"), item("set:main", "m1", "set")],
      held({ "k-a": ["1", 0, "dev"], "k-b": ["old", 0, "dev"], "k-c": ["1", 1, "dev"], "k-x": ["1", 0, "dev"], "k-s": ["1", 0, "ses"], "k-idx": ["i1", 0, "idx"] }),
      true,
    );
    expect(diff.put.map((p) => p.name)).toEqual(["set:main", "b", "c", "idx"]);
    expect(diff.gone).toEqual(["k-x"]);
    expect(inOrder([item("idx", "", "idx"), item("inb", "", "inb"), item("d", "")]).map((x) => x.name)).toEqual(["d", "inb", "idx"]);
  });

  it("two phones that disagree for good: each writes its own change once, then the main phone's version returns after ten quiet minutes", () => {
    const wanted = [item("set:rates", "mine", "set")];
    const k = held({ "k-set:rates": ["theirs", 0, "set"] });
    const go = (mine: Record<string, string>, away: Record<string, number>, owner: boolean, now: number) => whoWrites(diffDown(wanted, k, true), wanted, { k, mine, away }, owner, now);
    // its own version is new: written
    expect(go({}, {}, false, 0).diff.put).toHaveLength(1);
    // written before, and another phone wrote over it: left alone, and the time noted
    const first = go({ "k-set:rates": "mine" }, {}, true, 1_000);
    expect(first.diff.put).toEqual([]);
    expect(first.away).toEqual({ "k-set:rates": 1_000 });
    expect(go({ "k-set:rates": "mine" }, first.away, true, 1_000 + YIELD_MS - 1).diff.put).toEqual([]);
    expect(go({ "k-set:rates": "mine" }, first.away, true, 1_000 + YIELD_MS).diff.put).toHaveLength(1);
    expect(go({ "k-set:rates": "mine" }, first.away, false, 1_000 + 9 * YIELD_MS).diff.put).toEqual([]);
  });

  it("a value that comes back after another phone wrote over it goes out once more - when it changed here after that", () => {
    const wanted = [item("a", "old")];
    const k: HeldDown = { "k-a": ["new", 0, "dev", 100] };
    const go = (changed: number, again?: number) => whoWrites(diffDown(wanted, k, true), wanted, { k, mine: { "k-a": "old" }, away: {}, ...(again ? { again: { "k-a": again } } : {}) }, false, 5, () => changed).diff.put.length;
    expect([go(0), go(100), go(101), go(101, 101), go(205, 101)]).toEqual([0, 0, 1, 0, 1]);
  });

  it("a device agreed to be gone is noted as gone: when it returns it is news again, whatever the clocks say", () => {
    const gone: HeldDown = { "k-a": ["g", 1, "dev"] };
    const left = whoWrites(diffDown([], gone, true), [], { k: gone, mine: { "k-a": "1" }, away: {} }, false, 5);
    expect(left.mine).toEqual({ "k-a": "" });
    const back = [item("a", "1")];
    expect(whoWrites(diffDown(back, gone, true), back, { k: gone, mine: left.mine, away: {} }, false, 5).diff.put).toHaveLength(1);
  });

  it("when a record's data last changed here: a device with its alerts, the list with any device, the rates with the currencies", () => {
    const stamps = { [ACCOUNTS_KEY]: { a1: 10, a2: 30 }, [DEVICE_ALERTS_STORE_KEY]: { ["a1\u001fw1"]: 20, ["a2\u001fw1"]: 40 }, starnet_currencies_v1: { MRU: 50 }, starnet_representatives_v1: { A: 60, B: 90 } };
    const at = (name: string) => changedAt(name, stamps, "A");
    expect([at("dev:a1"), at("dev:a2"), at("dev:none"), at(INDEX_NAME), at(RATES_NAME), at(MAIN_NAME), at("other")]).toEqual([20, 40, 0, 30, 50, 60, 0]);
    expect(at(INBOX_NAME)).toBe(90);
  });

  it("nothing moved = the very same notes (nothing is written to the phone)", () => {
    const wanted = [item("a", "1")];
    const notes = { k: held({ "k-a": ["1", 0, "dev"] }), mine: { "k-a": "1" }, away: {} };
    const got = whoWrites(diffDown(wanted, notes.k, true), wanted, notes, true, 5);
    expect(got.mine).toBe(notes.mine);
    expect(got.away).toBe(notes.away);
  });

  it("many devices leaving at once waits for a word: more than five, and more than a fifth", () => {
    expect([[5, 5], [6, 20], [6, 40], [56, 283], [57, 283], [283, 283]].map(([gone, had]) => tooManyLeave(gone!, had!))).toEqual([false, true, false, false, true, true]);
  });
});

describe("📥 on the rep's phone", () => {
  const row = (name: string | null, kind: DownKind, seq: number, value: unknown, over: Partial<DownRow> = {}): DownRow => ({ name, kind, seq, h: `h${seq}`, d: false, value, ...over });
  const base: StoreValues = { [ACCOUNTS_KEY]: [dev("a1"), dev("a2"), dev("a3")], [DEVICE_ALERTS_STORE_KEY]: { a2: [{ id: "w" }] } };

  it("replaces, adds and removes; a device written after the list is newer than it and stays", () => {
    const got = foldDown(
      [row("dev:a9", "dev", 9, { a: dev("a9") }), row("dev:a1", "dev", 3, { a: dev("a1", { name: "جديد" }), al: [{ id: "w1" }] }), row("dev:a2", "dev", 4, null, { d: true }), row(INDEX_NAME, "idx", 5, { ids: ["a1", "a5"] })],
      base,
      "A",
    );
    expect((got.base![ACCOUNTS_KEY] as { id: string }[]).map((a) => a.id)).toEqual(["a1", "a9"]);
    expect(got.base![DEVICE_ALERTS_STORE_KEY]).toEqual({ a1: [{ id: "w1" }] });
    expect(got.removed.sort()).toEqual(["a2", "a3"]);
    expect(got.applied).toEqual({ "dev:a1": "h3", "dev:a2": "", [INDEX_NAME]: "h5", "dev:a9": "h9" });
    expect(got.listed).toBe(true);
  });

  it("a record of another rep's device, or under a wrong name, is laid nowhere; nothing new = nothing to write", () => {
    const got = foldDown([row("dev:a1", "dev", 1, { a: dev("a1", { representativeId: "B" }) }), row("dev:a2", "dev", 2, { a: dev("other") }), row(null, "dev", 3, null, { d: true })], base, "A");
    expect(got.base).toBeNull();
    expect(got.removed).toEqual([]);
  });

  it("the rates alone leave his devices as they are", () => {
    const got = foldDown([row(RATES_NAME, "set", 1, { MRU: { code: "MRU", rateFromUsd: 41 } })], base, "A");
    expect((got.base![ACCOUNTS_KEY] as unknown[]).length).toBe(3);
    expect(got.base).toMatchObject({ starnet_currencies_v1: { MRU: { rateFromUsd: 41 } } });
  });

  it("the comparison with the server says from where to read again", () => {
    const server = [{ k: "a", kind: "dev" as const, h: "1", d: false, seq: 5 }, { k: "b", kind: "dev" as const, h: "2", d: false, seq: 8 }, { k: "s", kind: "ses" as const, h: "3", d: false, seq: 2 }, { k: "g", kind: "dev" as const, h: "4", d: true, seq: 1 }];
    expect(readAgainFrom(server, { a: "1", b: "2" })).toBeNull();
    expect(readAgainFrom(server, { a: "1", b: "old" })).toBe(7);
    expect(readAgainFrom(server, {})).toBe(4);
  });

  it("the same device under two ids: the operator's stays with his customer on it - unless he marked them as two", () => {
    const mine = dev("mine", { kitNumber: "KIT-SAME", clientId: "c1" });
    const theirs = dev("a1", { kitNumber: "KIT-SAME" });
    const got = absorbTwins({ [ACCOUNTS_KEY]: [mine, theirs], [CLIENTS_KEY]: { c1: { id: "c1" } } }, new Set(["a1"]));
    expect(got.moved).toMatchObject([{ from: "mine", to: "a1" }]);
    expect(got.stores[ACCOUNTS_KEY]).toMatchObject([{ id: "a1", clientId: "c1" }]);
    expect(absorbTwins({ [ACCOUNTS_KEY]: [{ ...mine, notDuplicateOf: ["a1"] }, theirs] }, new Set(["a1"])).moved).toEqual([]);
    expect(absorbTwins({ [ACCOUNTS_KEY]: [{ ...mine, deletedAt: "x" }, theirs] }, new Set(["a1"]))).toEqual({ stores: {}, moved: [] });
  });
});
