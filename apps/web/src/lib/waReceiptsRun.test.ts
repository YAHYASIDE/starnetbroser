import { describe, expect, it } from "vitest";
import { LOOKS_A_DAY, shotsRound, startSettings, type RoundDeps, type ShotsSettings } from "./waReceiptsRun";
import type { ShotText, WaReceipt } from "./waReceipts";
import { withLook, type LookAnswer } from "./waShotLook";
import { examplesFor, tooMany, type ShotSample } from "./waShotSamples";

const START = Date.parse("2026-12-30T12:00:00Z");
const text = (ref: string, amount: number) => ["Bankily", "Transfert réussi", `Montant : ${amount} MRU`, "Bénéficiaire : 90000001", "2026-12-30 12:01", `ID de transaction : ${ref}`].join("\n");
const shotOf = (t: string, hash: string): ShotText => ({ hash, w: 700, h: 1500, text: t, lines: t.split("\n").map((x, i) => ({ t: x, x: 0, y: i * 60, w: 200, h: 30 })) });

function phone(pictures: { id: number; min: number; t: string | "gone" | null; from?: { name: string; phone?: string }[] }[]) {
  const world = {
    clock: START,
    settings: startSettings(new Date(START)) as ShotsSettings | null,
    list: [] as WaReceipt[],
    notices: [] as { id: string; app: string; title: string; text: string; at: number }[],
    told: [] as string[],
    looks: 0,
    pictures,
  };
  const deps: RoundDeps = {
    settings: () => world.settings,
    saveSettings: (s) => void (world.settings = s),
    load: () => world.list,
    save: (l) => void (world.list = l),
    list: async (after, afterId, limit) => {
      const all = world.pictures.map((p) => ({ id: p.id, added: Math.floor((START + p.min * 60_000) / 1000), from: p.from ?? [] })).filter((p) => p.added > after || (p.added === after && p.id > afterId));
      return { items: all.slice(0, limit), left: Math.max(0, all.length - limit) };
    },
    read: async (id) => {
      const p = world.pictures.find((x) => x.id === id)!;
      return p.t === null || p.t === "gone" ? p.t : shotOf(p.t, `hash${p.t}`);
    },
    bank: async () => ({ mine: world.notices, all: world.notices, readerAt: world.clock }),
    other: () => ({ reps: {}, refs: [], repName: () => "" }),
    myNumbers: () => ["90000001"],
    phoneId: () => "A",
    look: async () => {
      world.looks += 1;
      return { is_transfer: true, bank: "bankily", transaction_id: "", amount: "", currency: "", made_at: "", doubt: "strong", signs: ["رقم المبلغ بخط آخر"] };
    },
    tell: async (t) => void world.told.push(t),
    now: () => new Date(world.clock),
  };
  return { world, deps };
}
const notice = (id: string, amount: number, ref: string, at: number) => ({ id, app: "bankily", title: "Transfert d'argent", text: `Montant : ${amount} MRU\nExpediteur : DEMO NAME,20000002\nID de transaction : ${ref}`, at });

describe("📥 one round", () => {
  it("the first reading is silent, and a number seen then is known later", async () => {
    const { world, deps } = phone([{ id: 1, min: -600, t: text("14261230000000001", 4500) }]);
    await shotsRound(deps);
    expect(world.list).toHaveLength(1);
    expect(world.told).toEqual([]);
    world.pictures.push({ id: 2, min: 2, t: `${text("14261230000000001", 4500)}\n `, from: [{ name: "سالم" }] });
    world.clock += 3 * 60_000;
    await shotsRound(deps);
    expect(world.told).toHaveLength(1);
    expect(world.told[0]).toContain("🔁");
    await shotsRound(deps);
    expect(world.told).toHaveLength(1);
  });

  it("waits for the bank, then says the money came - once, and Claude is not asked", async () => {
    const { world, deps } = phone([{ id: 1, min: 1, t: text("14261230000000002", 700) }]);
    world.clock += 2 * 60_000;
    await shotsRound(deps);
    expect(world.told).toEqual([]);
    world.notices.push(notice("n1", 700, "14261230000000002", world.clock));
    world.clock += 60_000;
    await shotsRound(deps);
    expect(world.told).toHaveLength(1);
    expect(world.told[0]).toContain("وصل المال");
    expect(world.looks).toBe(0);
  });

  it("the bank stays silent: Claude looks once, and he is told why", async () => {
    const { world, deps } = phone([{ id: 1, min: 1, t: text("14261230000000003", 700) }]);
    world.notices.push(notice("n0", 55, "14261230000000099", START));
    world.clock += 2 * 60_000;
    await shotsRound(deps);
    world.clock += 20 * 60_000;
    await shotsRound(deps);
    await shotsRound(deps);
    expect(world.looks).toBe(1);
    expect(world.told).toHaveLength(1);
    expect(world.told[0]).toContain("⚠️");
  });

  it("a day's looks are counted; past them no picture leaves the phone", async () => {
    const { world, deps } = phone([{ id: 1, min: 1, t: text("14261230000000004", 700).replace("90000001", "70000009") }]);
    world.settings = { ...world.settings!, looks: `2026-12-30|${LOOKS_A_DAY}` };
    world.clock += 2 * 60_000;
    await shotsRound(deps);
    expect(world.looks).toBe(0);
    expect(world.told[0]).toContain("ليس من أرقامك");
  });

  it("a picture that can't be read is tried three times and passed; a deleted one is passed", async () => {
    const { world, deps } = phone([{ id: 1, min: 1, t: null }, { id: 2, min: 2, t: "gone" }, { id: 3, min: 3, t: text("14261230000000005", 700) }]);
    await shotsRound(deps);
    await shotsRound(deps);
    expect(world.list).toHaveLength(0);
    await shotsRound(deps);
    expect(world.list).toHaveLength(1);
    expect(world.settings!.afterId).toBe(3);
  });

  it("off = nothing is read; two possible senders are both named", async () => {
    const { world, deps } = phone([{ id: 1, min: 1, t: text("14261230000000006", 700), from: [{ name: "سالم" }, { name: "أحمد" }] }]);
    world.settings = { ...world.settings!, on: false };
    await shotsRound(deps);
    expect(world.list).toHaveLength(0);
    world.settings = { ...world.settings!, on: true };
    await shotsRound(deps);
    expect(world.list[0]!.from?.name).toBe("سالم أو أحمد");
  });
});

describe("🤖 Claude's look", () => {
  const base: WaReceipt = { id: "a", at: new Date(START).toISOString(), hash: "h", bank: "other", maybe: true, shot: 1 };
  const answer: LookAnswer = { is_transfer: true, bank: "sedad", transaction_id: "AB 123456", amount: "700", currency: "MRU", made_at: "2026-12-30T10:00", doubt: "none", signs: [] };

  it("fills in only what the phone could not read; not a transfer = dropped, unless he marked it", () => {
    expect(withLook(base, answer, new Date(START))).toMatchObject({ bank: "sedad", ref: "AB123456", amount: 700, unit: "MRU", on: "2026-12-30T10:00" });
    expect(withLook(base, answer, new Date(START))!.maybe).toBeUndefined();
    expect(withLook({ ...base, amount: 900, ref: "MINE123" }, answer, new Date(START))).toMatchObject({ amount: 900, ref: "MINE123" });
    expect(withLook(base, { ...answer, is_transfer: false }, new Date(START))).toBeNull();
    expect(withLook({ ...base, mark: "fake" }, { ...answer, is_transfer: false }, new Date(START))).not.toBeNull();
  });

  it("the examples: true and forged ones of the same bank, never the picture itself; the oldest go", () => {
    const s = (bank: string, kind: "good" | "fake", day: number): ShotSample => ({ bank, kind, at: `2026-12-0${day}`, data: `${bank}${kind}${day}` });
    const all = new Map([["a", s("sedad", "good", 1)], ["b", s("sedad", "good", 2)], ["c", s("sedad", "good", 3)], ["d", s("sedad", "good", 4)], ["e", s("sedad", "fake", 1)], ["f", s("nita", "good", 1)]]);
    expect(examplesFor(all, "sedad", "d").map((x) => x.data)).toEqual(["sedadgood3", "sedadgood2", "sedadfake1"]);
    expect(tooMany(all, "sedad", "good")).toEqual(["a"]);
  });
});
