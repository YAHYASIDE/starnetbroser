import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { WrongPasswordError } from "./backupCrypto";
import {
  buildRepInbox, dStateOf, decideRenewal, latestDeviceShares, hasOpenRenewal, inboxSignature, leakProblems, mergeRenewalStates, openInbox, receiveRenewal, refuseRenewal, sealInbox, ageWords,
  type LedgerLike, type RenewRequest,
} from "./repDownlink";

// Fake values only. 📥 Phase 2 of the reps' Cloudflare sync (his Dec 20 2026 decision): the operator → ONE rep, read-only.
const NOW = new Date("2026-12-20T12:00:00Z");
const CODE = "DemoPass-1";
const acct = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `Demo ${id}`, expectedEmail: `${id}@example.test`, ...extra }) as unknown as StarlinkAccountSummary;
const debit = (id: string, extra: Partial<LedgerLike> = {}): LedgerLike => ({ id, kind: "debit", amount: 100, currency: "MRU", date: "2026-12-10", ...extra });
const credit = (id: string, amount: number, date: string): LedgerLike => ({ id, kind: "credit", amount, currency: "MRU", date });

// the operator's data: two reps, an own customer, secrets that must never travel
const accounts = [
  acct("d1", { representativeId: "r1", clientId: "c1" }),
  acct("d2", { representativeId: "r1", clientId: "cOwn" }),
  acct("d3", { representativeId: "r1" }),
  acct("dOther", { representativeId: "r2", clientId: "c2", name: "OTHER-REP-DEVICE" }),
  acct("dMine", { clientId: "cOwn" }),
];
const clients = {
  c1: { id: "c1", name: "Demo Customer", phone: "000111", repSegments: [{ repId: "r1" }] },
  c2: { id: "c2", name: "OTHER-REP-CUSTOMER", repSegments: [{ repId: "r2" }] },
  cOwn: { id: "cOwn", name: "OPERATOR-OWN-CUSTOMER", repSegments: [] },
};
const ledger: Record<string, LedgerLike[]> = {
  d1: [
    debit("e1", { amount: 450, date: "2026-12-01", starlinkCost: { status: "settled" } }),
    debit("e2", { amount: 500, date: "2026-12-10", starlinkCost: { status: "pending" }, ...({ representativePriceUsd: 7, saleRate: { rateFromUsd: 40, usdValue: 12 }, representativeCommissionPercent: 10 } as object) }),
    credit("e3", 300, "2026-12-12"),
    credit("e4", 200, "2026-12-15"),
  ],
  dOther: [debit("x1", { amount: 77777, starlinkCost: { status: "pending" } })],
};
// the real cost is on the entry - it must stay on the operator's phone
(ledger.d1![1] as unknown as { starlinkCost: Record<string, unknown> }).starlinkCost.amount = 999.5;
const currencies = {
  USD: { code: "USD", name: "Dollar", symbol: "$", rateFromUsd: 1, enabled: true, changes: [{ at: "x", by: "SECRET-PHONE-NAME" }], pinnedAt: "2026-01-01" },
  MRU: { code: "MRU", name: "Ouguiya", symbol: "MRU", rateFromUsd: 40, updatedAt: "2026-12-19T00:00:00Z", enabled: true },
};
const position = { customers: [{ clientId: "c1", book: { MRU: 250 } }], share: { MRU: 120 }, shareBalance: { MRU: 80 }, expectedShare: { MRU: 30 }, expectedCount: 1 };
const build = (renewals: RenewRequest[] = []) => buildRepInbox({ repId: "r1", now: NOW, accounts, clients, ledger, currencies, position, renewals });

describe("📥 what the operator puts in ONE rep's inbox", () => {
  it("only his devices and customers, with each device's D state, the customer's balance, last payment and last shipment", () => {
    const inbox = build();
    expect(Object.keys(inbox.devices).sort()).toEqual(["d1", "d2", "d3"]);
    expect(inbox.devices.d1).toEqual({ d: "owes", clientId: "c1" });
    expect(Object.keys(inbox.customers)).toEqual(["c1"]);
    expect(inbox.customers.c1).toEqual({
      name: "Demo Customer",
      phone: "000111",
      balance: { MRU: 250 },
      lastPayment: { amount: 200, currency: "MRU", date: "2026-12-15" },
      lastShipment: { amount: 500, currency: "MRU", date: "2026-12-10" },
    });
    expect(inbox.share).toEqual({ confirmed: { MRU: 120 }, left: { MRU: 80 }, expected: { MRU: 30 }, expectedCount: 1 });
  });

  it("LEAK TEST on the outgoing file: no real cost, no tax, no profit, no rate behind a price, no other rep's device or customer, no operator customer", () => {
    const inbox = build();
    expect(leakProblems(inbox, ["999.5", "77777", "OTHER-REP-DEVICE", "OTHER-REP-CUSTOMER", "OPERATOR-OWN-CUSTOMER", "SECRET-PHONE-NAME", "example.test", "dOther", "cOwn", "dMine"])).toEqual([]);
    // the device whose customer is the operator's own is listed, but WITHOUT that customer
    expect(inbox.devices.d2).toEqual({ d: "none" });
    expect(Object.keys(inbox.devices)).not.toContain("dOther");
    // the currencies: rates only - nobody's «changes» (who edited), no pin
    expect(inbox.currencies.USD).toEqual({ code: "USD", name: "Dollar", symbol: "$", rateFromUsd: 1, enabled: true });
    expect(JSON.stringify(inbox)).not.toMatch(/starlinkCost|representativePriceUsd|saleRate|commission/i);
  });

  it("the leak check really catches a leak (it is not a no-op)", () => {
    const dirty = { ...build(), tax: 5 } as never;
    expect(leakProblems(dirty)).toContain("key «tax»");
    expect(leakProblems(build(), ["Demo Customer"])).toEqual(["value «Demo Customer»"]);
  });

  it("D states: ينتظر الفاتورة first, then عليه, then سُدّد; a waived or dropped cost counts for nothing", () => {
    expect(dStateOf([debit("a", { starlinkCost: { status: "pending", awaitingBill: { since: "x" } } }), debit("b", { starlinkCost: { status: "pending" } })])).toBe("awaiting");
    expect(dStateOf([debit("a", { starlinkCost: { status: "settled" } }), debit("b", { starlinkCost: { status: "pending" } })])).toBe("owes");
    expect(dStateOf([debit("a", { starlinkCost: { status: "settled" } })])).toBe("settled");
    expect(dStateOf([debit("a", { starlinkCost: { status: "pending", waived: {} } }), debit("b", { starlinkCost: { status: "pending", dropped: {} } })])).toBe("none");
    expect(dStateOf([credit("c", 5, "2026-12-01")])).toBe("none");
  });

  it("sealed with the rep's code: Cloudflare sees ciphertext; a wrong code or another rep's snapshot opens nothing", async () => {
    const text = await sealInbox(build(), CODE);
    expect(text).not.toContain("Demo Customer");
    expect(text).not.toContain("000111");
    expect((await openInbox(text, CODE, "r1"))!.customers.c1!.name).toBe("Demo Customer");
    await expect(openInbox(text, "wrong-code", "r1")).rejects.toBeInstanceOf(WrongPasswordError);
    expect(await openInbox(text, CODE, "r2")).toBeNull();
    expect(await openInbox("not json", CODE, "r1")).toBeNull();
  });

  it("an unchanged snapshot has the same signature (the operator pushes only a changed one)", () => {
    const a = build();
    const b = buildRepInbox({ repId: "r1", now: new Date("2026-12-21T00:00:00Z"), accounts, clients, ledger, currencies, position, renewals: [] });
    expect(inboxSignature(a)).toBe(inboxSignature(b));
    expect(inboxSignature(a)).not.toBe(inboxSignature(buildRepInbox({ repId: "r1", now: NOW, accounts, clients, ledger, currencies, position: { ...position, share: { MRU: 1 } }, renewals: [] })));
  });
});

describe("🔁 «اطلب تجديد»: a request changes nothing and records no money; one open request per device", () => {
  const msg = (id: string, deviceId = "d1") => ({ id, deviceId, at: "2026-12-20T11:00:00Z" });

  it("the operator takes it from HIS data (names, customer, renewal date), only for the rep's own device", () => {
    const withDate = [acct("d1", { representativeId: "r1", clientId: "c1", rechargeDate: "2026/12/25" })];
    const got = receiveRenewal([], msg("rq-00000001"), "r1", withDate, clients);
    expect(got.ok && got.request).toMatchObject({ deviceId: "d1", deviceName: "Demo d1", customerName: "Demo Customer", renewalDate: "2026/12/25", state: "open" });
    expect(receiveRenewal([], msg("rq-00000002", "dOther"), "r1", accounts, clients)).toMatchObject({ ok: false, reason: "الجهاز ليس لهذا المندوب" });
    expect(receiveRenewal([], msg("rq-00000003", "nope"), "r1", accounts, clients)).toMatchObject({ ok: false });
  });

  it("a second request for a device with one open is refused; the same message twice is ignored; after a decision a new one is welcome", () => {
    const first = receiveRenewal([], msg("rq-00000001"), "r1", accounts, clients);
    if (!first.ok) throw new Error("refused");
    expect(receiveRenewal(first.list, msg("rq-00000002"), "r1", accounts, clients)).toMatchObject({ ok: false, duplicate: true });
    expect(receiveRenewal(first.list, msg("rq-00000001"), "r1", accounts, clients)).toMatchObject({ ok: false, duplicate: true });
    const decided = decideRenewal(first.list, "rq-00000001", "rejected", "  الزبون لم يدفع  ", NOW);
    expect(decided[0]).toMatchObject({ state: "rejected", reason: "الزبون لم يدفع", decidedAt: NOW.toISOString() });
    expect(receiveRenewal(decided, msg("rq-00000002"), "r1", accounts, clients).ok).toBe(true);
    expect(decideRenewal(decided, "rq-00000001", "done", "", NOW)[0]!.state).toBe("rejected"); // decided once
  });

  it("the rep sees ⏳ أُرسل → ✅ جُدّد / ❌ رُفض (with the reason) through his inbox; only his devices", () => {
    const first = receiveRenewal([], msg("rq-00000001"), "r1", accounts, clients);
    if (!first.ok) throw new Error("refused");
    expect(build(first.list).renewals.d1).toEqual({ id: "rq-00000001", state: "sent", at: "2026-12-20T11:00:00Z" });
    const rejected = decideRenewal(first.list, "rq-00000001", "rejected", "لا رصيد", NOW);
    expect(build(rejected).renewals.d1).toEqual({ id: "rq-00000001", state: "rejected", at: NOW.toISOString(), reason: "لا رصيد" });
    const other = [{ ...rejected[0]!, repId: "r2", deviceId: "dOther" }];
    expect(build(other).renewals).toEqual({});
  });

  it("🚫 a request that can't be taken reaches him as «❌ رفض» with the reason (it used to vanish and his button stayed off)", () => {
    const got = receiveRenewal([], msg("rq-00000009", "d-new"), "r1", accounts, clients);
    if (got.ok || !got.toRep) throw new Error("expected a refusal with words for the rep");
    const list = refuseRenewal([], msg("rq-00000009", "d-new"), "r1", got.toRep, NOW);
    expect(list[0]).toMatchObject({ state: "rejected", refused: true, decidedAt: NOW.toISOString() });
    expect(build(list).renewals["d-new"]).toEqual({ id: "rq-00000009", state: "rejected", at: NOW.toISOString(), reason: got.toRep });
    expect(hasOpenRenewal(mergeRenewalStates({ "d-new": { id: "rq-00000009", state: "sent", at: "2026-12-20T11:00:00Z" } }, build(list).renewals), "d-new")).toBe(false);
    expect(refuseRenewal(list, msg("rq-00000009", "d-new"), "r1", "x", NOW)).toBe(list); // the same message twice: once
    expect(build(list.map((r) => ({ ...r, repId: "r2" }))).renewals).toEqual({}); // never another rep's
    // the operator's list of requests to decide shows only open ones - a refused one is not there
    expect(list.filter((r) => r.state === "open")).toEqual([]);
  });

  it("on the rep's phone the decision replaces «sent»; an old decision never replaces a newer request", () => {
    const mine = { d1: { id: "rq-2", state: "sent" as const, at: "2026-12-20T11:00:00Z" } };
    expect(mergeRenewalStates(mine, { d1: { id: "rq-2", state: "done", at: "2026-12-20T11:30:00Z" } }).d1!.state).toBe("done");
    expect(mergeRenewalStates(mine, { d1: { id: "rq-1", state: "rejected", at: "2026-12-19T09:00:00Z" } }).d1!.id).toBe("rq-2");
    expect(hasOpenRenewal(mine, "d1")).toBe(true);
    expect(hasOpenRenewal({ d1: { id: "x", state: "done", at: "a" } }, "d1")).toBe(false);
  });
});

describe("🕒 «آخر تحديث من المسؤول: منذ X»", () => {
  it("words", () => {
    const at = (min: number) => new Date(NOW.getTime() - min * 60000).toISOString();
    expect(ageWords(at(0), NOW)).toBe("الآن");
    expect(ageWords(at(2), NOW)).toBe("منذ دقيقتين");
    expect(ageWords(at(5), NOW)).toBe("منذ 5 دقائق");
    expect(ageWords(at(25), NOW)).toBe("منذ 25 دقيقة");
    expect(ageWords(at(180), NOW)).toBe("منذ 3 ساعات");
    expect(ageWords(at(14 * 60), NOW)).toBe("منذ 14 ساعة");
    expect(ageWords(at(12 * 24 * 60), NOW)).toBe("منذ 12 يومًا");
    expect(ageWords(undefined, NOW)).toBe("لم يصل بعد");
  });
});

describe("🧾💰 each device's debt and his commission (his Dec 22 2026 choice «الدين + عمولته»)", () => {
  const toMru = (usd: number) => ({ MRU: usd * 40 });

  it("his commission comes from the device's LATEST shipment: confirmed, or expected while its D is unpaid", () => {
    const rows = [
      { accountId: "d1", expectedRepShareUsd: 5 },
      { accountId: "d1", repShareUsd: 3 },
      { accountId: "d2", repShareUsd: 2 },
      // the latest shipment of d3 can't be known yet: nothing - never the older one in its place
      { accountId: "d3" },
      { accountId: "d3", repShareUsd: 9 },
    ];
    expect(latestDeviceShares(rows, toMru)).toEqual({ d1: { amount: { MRU: 200 }, expected: true }, d2: { amount: { MRU: 80 } } });
  });

  it("only on his own devices, the debt per currency as recorded (a paid device shows none) - and still nothing secret", () => {
    const inbox = buildRepInbox({
      repId: "r1",
      now: NOW,
      accounts,
      clients,
      ledger,
      currencies,
      position: {
        ...position,
        owedByDevice: { d1: { MRU: 450, USD: 0 }, d3: { MRU: 0 }, dOther: { MRU: 77777 } },
        deviceShares: { d1: { amount: { MRU: 200 }, expected: true }, dOther: { amount: { MRU: 77777 } } },
      },
      renewals: [],
    });
    expect(inbox.devices.d1).toEqual({ d: "owes", clientId: "c1", owed: { MRU: 450 }, share: { amount: { MRU: 200 }, expected: true } });
    expect(inbox.devices.d3).toEqual({ d: "none" });
    expect(Object.keys(inbox.devices)).not.toContain("dOther");
    expect(leakProblems(inbox, ["999.5", "77777", "OTHER-REP-DEVICE", "dOther"])).toEqual([]);
    expect(JSON.stringify(inbox)).not.toMatch(/starlinkCost|representativePriceUsd|saleRate|commission|profit/i);
  });
});
