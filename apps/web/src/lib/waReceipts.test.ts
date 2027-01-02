import { describe, expect, it } from "vitest";
import {
  addReceipt, compareWithBank, firstUses, judge, learnBank, LESSON_MIN, makeJudge, moneyIn, needsLook, readShot, shapeSigns, statusNow, tellText, trimReceipts, twinIds,
  type BankView, type ShotText, type UsedElsewhere, type WaReceipt,
} from "./waReceipts";

// Fake receipts, names and numbers only.
const MINE = ["90000001", "80000001"];
const NONE: UsedElsewhere = { reps: {}, refs: [], repName: () => "" };
const NOW = Date.parse("2026-12-30T12:00:00Z");
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();

const shot = (text: string, hash = "h".repeat(64)): ShotText => ({ hash, w: 720, h: 1600, text, lines: text.split("\n").map((t, i) => ({ t, x: 0, y: i * 60, w: 300, h: 30 })) });
const bankilyText = (ref: string, amount = "4 500", to = "90000001") => ["Bankily", "Transfert réussi", `Montant : ${amount} MRU`, `Bénéficiaire : ${to}`, "2026-12-30 11:58", `ID de transaction : ${ref}`].join("\n");
const receipt = (over: Partial<WaReceipt> = {}): WaReceipt => ({ id: over.id ?? `r${Math.random()}`, at: at(0), hash: over.id ?? "x", bank: "bankily", amount: 4500, unit: "MRU", ref: "14261230044522526", phone: "A", ...over });
const view = (over: Partial<BankView> = {}): BankView => ({ money: [], readerAt: NOW + 3_600_000, phone: "A", here: ["MRU"], ...over });
const money = (amount: number, min: number, ref?: string, id = `n${amount}${min}`) => ({ id, app: "bankily", at: NOW + min * 60_000, amount, unit: "MRU" as const, ...(ref ? { ref } : {}) });
const verdict = (list: WaReceipt[], id: string, other = NONE) => judge(list.find((r) => r.id === id)!, makeJudge(list, other));

describe("📥 reading a WhatsApp picture", () => {
  it("a transfer is read: bank, number, amount, to him", () => {
    expect(readShot(shot(bankilyText("14261230044522526")), at(0), MINE)).toMatchObject({ bank: "bankily", ref: "14261230044522526", amount: 4500, unit: "MRU", to: "ok" });
  });

  it("an ordinary picture, a Starlink bill and a chat are left alone", () => {
    expect(readShot(shot("صورة\nHello"), at(0), MINE)).toBeNull();
    expect(readShot(shot("Starlink\nInvoice\nTotal 50.00\n2026-12-30"), at(0), MINE)).toBeNull();
    expect(readShot(shot("كم الثمن؟ 12000 MRU"), at(0), MINE)).toBeNull();
  });

  it("sent to another number: said", () => {
    expect(readShot(shot(bankilyText("14261230044522526", "4 500", "70000009")), at(0), MINE)?.to).toBe("mismatch");
  });

  it("labels not read (an Arabic page): a number with its day inside is Bankily's own; another only long number is a guess; two of them = none", () => {
    const one = readShot(shot(["Bankily", "4 500 MRU", "2026-12-30 11:58", "1426123004452252 678"].join("\n")), at(0), MINE)!;
    expect(one).toMatchObject({ ref: "1426123004452252678", bank: "bankily" });
    expect(one.guess).toBeUndefined();
    expect(readShot(shot(["Bankily", "4 500 MRU", "2026-12-30 11:58", "111222333444555666"].join("\n")), at(0), MINE)).toMatchObject({ ref: "111222333444555666", guess: true });
    const two = readShot(shot(["Bankily", "4 500 MRU", "111222333444555666", "777888999000111222"].join("\n")), at(0), MINE);
    expect(two?.ref).toBeUndefined();
  });
});

describe("the bank apps' own pages in a picture (his Dec 31 2026 pictures)", () => {
  const OWN = ["90000001", "22000001"];
  it("the Arabic window: amount after its unit, the year first - and no false «forged»", () => {
    const r = readShot(shot(["22000001", "MRU 9370", "1426122317543440001", "26-12-23", "17:54:37"].join("\n")), "2026-12-23T18:10:00.000Z", OWN)!;
    expect(r).toMatchObject({ bank: "bankily", ref: "1426122317543440001", amount: 9370, unit: "MRU", on: "2026-12-23T17:54", to: "ok" });
    expect(shapeSigns(r, undefined)).toEqual([]);
  });

  it("a list: the one that came to him is the receipt; none = only «maybe»", () => {
    const list = ["BKL-Tranfsert Argent Client  Dr 2 000 MRU", "44000009 33000009  30-12-26 10:48:59", "Trs id: 0426123010485570001", "BKL-Tranfsert Argent Client  Dr 500 MRU", "44000009 22000001  30-12-26 10:33:17", "Trs id: 0526123010331650002"].join("\n");
    expect(readShot(shot(list), at(0), OWN)).toMatchObject({ ref: "0526123010331650002", amount: 500, to: "ok" });
    const other = readShot(shot(list), at(0), ["90000001"])!;
    expect(other).toMatchObject({ maybe: true, bank: "bankily" });
    expect(other.ref ?? other.amount).toBeUndefined();
  });

  it("Sedad: its number against its time, beside the others", () => {
    const page = (ref: string, when: string) => ["SEDAD BANK", "4.320,00", "22000001", when, ref].join("\n");
    const a = { ...readShot(shot(page("TR07000000900", "10:00:00 20-12-2026"), "a".repeat(64)), "2026-12-20T10:05:00.000Z", OWN)! };
    expect(a).toMatchObject({ bank: "sedad", ref: "TR07000000900", amount: 4320, unit: "MRU", to: "ok", on: "2026-12-20T10:00" });
    const b = readShot(shot(page("TR07000000100", "10:00:00 28-12-2026"), "b".repeat(64)), "2026-12-28T10:05:00.000Z", OWN)!;
    expect(verdict([a, b], b.id).reasons.join()).toContain("تكبر مع الوقت");
    const c = readShot(shot(page("TR07000000990", "10:00:00 28-12-2026"), "c".repeat(64)), "2026-12-28T10:05:00.000Z", OWN)!;
    expect(verdict([a, c], c.id).status).toBe("unsure");
  });
});

describe("🏦 the bank's word", () => {
  it("only money that came in counts, as the bank printed it", () => {
    const raws = [
      { id: "1", app: "bankily", title: "Transfert d'argent", text: "Montant : 250 MRU\nExpediteur : DEMO NAME,20000002", at: NOW },
      { id: "2", app: "bankily", title: "Transfert d'argent", text: "Montant : 900 MRU\nBeneficiaire : DEMO NAME,40000001", at: NOW },
    ];
    expect(moneyIn(raws, MINE)).toMatchObject([{ id: "1", amount: 250, unit: "MRU" }]);
  });

  it("the same number and amount: the money came", () => {
    const list = compareWithBank([receipt({ id: "a" })], view({ money: [money(4500, -2, "14261230044522526")] }), NOW + 60_000);
    expect(list[0]!.paid?.by).toBe("ref");
    expect(verdict(list, "a").status).toBe("paid");
  });

  it("the same number with another amount: does not match the bank", () => {
    const list = compareWithBank([receipt({ id: "a", amount: 45000 })], view({ money: [money(4500, -2, "14261230044522526")] }), NOW + 60_000);
    expect(verdict(list, "a")).toMatchObject({ status: "fake", label: "لا تطابق البنك" });
  });

  it("one notification answers for one receipt only", () => {
    const list = compareWithBank([receipt({ id: "a", ref: "AAAAAA1" }), receipt({ id: "b", ref: "BBBBBB2", at: at(1) })], view({ money: [money(4500, -2)] }), NOW + 60 * 60_000);
    expect(list.map((r) => r.paid?.by)).toEqual(["amount", undefined]);
    expect(list[1]!.silent).toBe(true);
  });

  it("silence is a doubt only after the wait, on the phone whose bank speaks, with its reader awake", () => {
    const r = [receipt({ id: "a" })];
    expect(compareWithBank(r, view(), NOW + 5 * 60_000)[0]!.silent).toBeUndefined();
    expect(compareWithBank(r, view({ here: [] }), NOW + 60 * 60_000)[0]!.silent).toBeUndefined();
    expect(compareWithBank(r, view({ phone: "B" }), NOW + 60 * 60_000)[0]!.silent).toBeUndefined();
    expect(compareWithBank(r, view({ readerAt: 0 }), NOW + 60 * 60_000)[0]!.silent).toBeUndefined();
    const doubt = compareWithBank(r, view(), NOW + 60 * 60_000);
    expect(verdict(doubt, "a").status).toBe("doubt");
    // the bank was only late
    const late = compareWithBank(doubt, view({ money: [money(4500, 50)] }), NOW + 61 * 60_000);
    expect(late[0]!.silent).toBeUndefined();
    expect(verdict(late, "a").status).toBe("paid");
  });

  it("never «وصل المال» without the bank", () => {
    expect(verdict([receipt({ id: "a", ai: { at: at(1), doubt: "none", signs: [] } })], "a").status).toBe("unsure");
    expect(statusNow(receipt({ id: "a" }), makeJudge([], NONE), NOW + 60_000).status).toBe("wait");
  });
});

describe("🔁 the same one again", () => {
  it("the same number, whoever sends it and whatever amount is written", () => {
    const list = [receipt({ id: "a", from: { name: "سالم" } }), receipt({ id: "b", at: at(600), amount: 9000 })];
    const v = verdict(list, "b");
    expect(v.status).toBe("dup");
    expect(v.reasons[0]).toContain("سالم");
    expect(verdict(list, "a").status).not.toBe("dup");
  });

  it("the same picture with no number read; a guessed number alone is not enough", () => {
    expect(firstUses([receipt({ id: "a", hash: "same", ref: undefined }), receipt({ id: "b", hash: "same", ref: undefined, at: at(60) })]).has("b")).toBe(true);
    expect(firstUses([receipt({ id: "a", guess: true }), receipt({ id: "b", guess: true, amount: 100, at: at(60) })]).size).toBe(0);
    expect(firstUses([receipt({ id: "a", guess: true }), receipt({ id: "b", at: at(60) })]).size).toBe(1);
  });

  it("one message on two phones of the team is one receipt", () => {
    const a = receipt({ id: "a", hash: "same", phone: "A" });
    const b = receipt({ id: "b", hash: "same", phone: "B", at: at(1) });
    expect(firstUses([a, b]).size).toBe(0);
    expect([...twinIds([a, b])]).toEqual(["b"]);
    expect(addReceipt([a], b)).toEqual([a]);
    expect(addReceipt([a], receipt({ id: "c", hash: "same", phone: "A", at: at(1) }))).toHaveLength(2);
  });

  it("already in a rep's request", () => {
    const other: UsedElsewhere = { reps: { "ref:14261230044522526": { requestId: "q", repId: "p", at: at(-9000) } }, refs: [], repName: () => "المندوب تجربة" };
    expect(verdict([receipt({ id: "a" })], "a", other)).toMatchObject({ status: "dup" });
    expect(verdict([receipt({ id: "a" })], "a", other).reasons[0]).toContain("المندوب تجربة");
  });
});

describe("🎓 what it learns", () => {
  const good = (n: number): WaReceipt[] =>
    Array.from({ length: n }, (_, i) => receipt({ id: `g${i}`, ref: `14261230${String(i).padStart(9, "0")}`, on: "2026-12-30T10:00", look: { words: ["montant", "transaction", "transfert"], big: 1.5 }, paid: { by: "ref", notice: `n${i}`, at: NOW } }));

  it("nothing from a few; then the number's length, its day, the words and the amount's size", () => {
    expect(learnBank(good(LESSON_MIN - 1), "bankily")).toMatchObject({ words: [], sameNumber: false });
    const l = learnBank(good(LESSON_MIN), "bankily");
    expect(l).toMatchObject({ refLength: 17, dayAt: 2, sameNumber: true, big: [1.5, 1.5] });
    const texts = (over: Partial<WaReceipt>) => shapeSigns(receipt({ on: "2026-12-30T10:00", look: { words: ["montant", "transaction", "transfert"], big: 1.5 }, ...over }), l).map((s) => s.text);
    expect(texts({})).toEqual([]);
    expect(texts({ ref: "1426123004" })[0]).toContain("خانة");
    expect(texts({ ref: "14261130044522526" })[0]).toContain("التاريخ داخل");
    expect(texts({ look: { words: ["montant"], big: 3 } })).toHaveLength(2);
  });

  it("a repeat of one he marked «مزوّرة» is forged; the same sender is watched", () => {
    const list = [receipt({ id: "f", mark: "fake", from: { phone: "22290000009" } }), receipt({ id: "b", at: at(60) }), receipt({ id: "c", ref: "ZZZZZZ9", at: at(60), from: { phone: "22290000009" } })];
    expect(verdict(list, "b").status).toBe("fake");
    expect(verdict(list, "c")).toMatchObject({ status: "doubt" });
  });

  it("an old date, or tomorrow's, is a doubt - and Claude looks at doubts only, once", () => {
    const old = receipt({ id: "a", on: "2026-12-20T10:00", shot: 5 });
    const v = verdict([old], "a");
    expect(v.status).toBe("doubt");
    expect(needsLook(old, v)).toBe(true);
    expect(needsLook({ ...old, ai: { at: at(1), doubt: "none", signs: [] } }, v)).toBe(false);
    const paid = receipt({ id: "p", shot: 6, paid: { by: "ref", notice: "n", at: NOW } });
    expect(needsLook(paid, verdict([paid], "p"))).toBe(false);
  });
});

describe("🔔 what he is told", () => {
  it("once for each thing it became; never for the first reading or his own mark", () => {
    const r = receipt({ id: "a", from: { name: "سالم" }, paid: { by: "ref", notice: "n", at: NOW } });
    const v = verdict([r], "a");
    expect(tellText(r, v)).toContain("وصل المال");
    expect(tellText({ ...r, told: "paid" }, v)).toBeNull();
    expect(tellText({ ...r, old: true }, v)).toBeNull();
    expect(tellText({ ...r, mark: "good" }, v)).toBeNull();
  });

  it("four months are kept, and every forged one", () => {
    const old = at(-200 * 24 * 60);
    expect(trimReceipts([receipt({ id: "a", at: old }), receipt({ id: "f", at: old, mark: "fake" }), receipt({ id: "n" })], NOW).map((r) => r.id)).toEqual(["f", "n"]);
  });
});
