import { describe, expect, it } from "vitest";
import { giveNumbers } from "./clientNumbers";
import type { Client } from "./clientStore";
import { afterWrite, contactPlan, numbersHeNamed, outOfStep, samePhone, stepPlan, undoWrites, writesOf, type ContactState, type PhoneContact } from "./contactPlan";

const NOW = "2027-01-01T10:00:00.000Z";
const c = (id: string, name: string, phone?: string, extra: Partial<Client> = {}): Client => ({ id, name, phone, createdAt: `2026-01-01T00:00:0${id}Z`, updatedAt: "", ...extra }) as Client;
const k = (id: string, n: string, ...p: string[]): PhoneContact => ({ c: id, n, p });
const fresh: ContactState = { on: true, at: NOW, done: {} };

const people = [
  c("1", "أحمد", "22233000001"),
  c("2", "سالم", "33000002"),
  c("3", "22233000003", "22233000003", { noName: true }),
  c("4", "بلا رقم"),
  c("5", "جديد", "+222 33 00 00 05"),
  c("6", "أول", "22233000006"),
  c("7", "ثان", "33000006"),
];
const book = [
  k("10", "SL-KIT محل أحمد", "+22233000001"),
  k("20", "SL-KIT 05 سالم السوق", "0022233000002"),
  k("30", "مريم", "33000003"),
  k("60", "SL-KIT", "33000006"),
  k("90", "SL-KIT 01 غريب", "44000009"),
  k("91", "صديق", "44000010"),
];
const named = numbersHeNamed(people, book);
const numbers = giveNumbers({}, people, NOW, named.wanted, named.held);

describe("📇 his customers and his contacts (his Jan 1 2027 ask)", () => {
  it("one phone, with or without the country", () => {
    expect(samePhone("22233000001", "33000001")).toBe(true);
    expect(samePhone("0022233000001", "+222 33 00 00 01")).toBe(true);
    expect(samePhone("22133000001", "22233000001")).toBe(false);
    expect(samePhone("123", "123")).toBe(false);
  });

  it("the numbers he wrote himself stay where they are", () => {
    expect([...named.wanted]).toEqual([["2", 5]]);
    expect(named.held).toEqual([1]);
    expect(people.map((x) => numbers[x.id]?.n)).toEqual([2, 5, 3, 4, 6, 7, 8]);
  });

  it("what changes, what is new, what fits nowhere", () => {
    const plan = contactPlan(people, book, numbers);
    expect(plan.rows.map((r) => [r.id, r.kind, r.to, r.contacts.map((x) => x.n).join()])).toEqual([
      ["1", "rename", "SL-KIT 02 أحمد", "SL-KIT محل أحمد"],
      ["3", "rename", "SL-KIT 03 مريم", "مريم"],
      ["2", "rename", "SL-KIT 05 سالم", "SL-KIT 05 سالم السوق"],
      ["5", "add", "SL-KIT 06 جديد", ""],
    ]);
    expect(plan.rows[1]!.takeName).toBe("مريم");
    expect(plan.rows[3]!.phone).toBe("+22233000005");
    expect(plan.noPhone.map((x) => x.id)).toEqual(["4"]);
    expect(plan.shared.map((s) => s.clients.map((x) => x.id))).toEqual([["6", "7"]]);
    // the contact of the two is a customer's all the same
    expect(plan.strangers.map((x) => x.c)).toEqual(["90"]);
  });

  it("a contact with two customers' phones takes no name", () => {
    const plan = contactPlan([people[0]!, people[1]!], [k("1", "العائلة", "33000001", "33000002")], numbers);
    expect(plan.rows).toEqual([]);
    expect(plan.shared.map((s) => s.clients.length)).toEqual([2]);
  });

  it("writes only what he ticked, and keeps the old names", () => {
    const { rows } = contactPlan(people, book, numbers);
    expect(writesOf(rows)).toEqual([
      { id: "1", op: "name", c: "10", name: "SL-KIT 02 أحمد" },
      { id: "3", op: "name", c: "30", name: "SL-KIT 03 مريم" },
      { id: "2", op: "name", c: "20", name: "SL-KIT 05 سالم" },
      { id: "5", op: "add", name: "SL-KIT 06 جديد", phone: "+22233000005" },
    ]);
    const s = afterWrite(fresh, rows.slice(0, 2), new Set(["3"]), rows.slice(2, 3));
    expect(s.done["1"]).toEqual({ to: "SL-KIT 02 أحمد", phone: "+22233000001", was: [{ c: "10", n: "SL-KIT محل أحمد" }] });
    expect(s.done["3"]).toBeUndefined();
    expect(s.done["2"]?.skip).toBe(true);
    // one he renamed again by hand is left as he made it
    const now = [k("10", "SL-KIT 02 أحمد", "33000001")];
    expect(undoWrites(s, now)).toEqual([{ id: "1", op: "name", c: "10", name: "SL-KIT محل أحمد" }]);
    expect(undoWrites(s, [k("10", "أخي", "33000001")])).toEqual([]);
  });

  it("the two names together: only what changed in STAR NET", () => {
    const { rows } = contactPlan([people[0]!], book, numbers);
    const s = afterWrite(fresh, rows, new Set());
    const after = [k("10", "SL-KIT 02 أحمد", "33000001")];
    expect(outOfStep([people[0]!], numbers, s)).toEqual([]);

    const renamed = { ...people[0]!, name: "أحمد الكبير" };
    const r1 = stepPlan([renamed], outOfStep([renamed], numbers, s), after, numbers, s);
    expect(writesOf(r1)).toEqual([{ id: "1", op: "name", c: "10", name: "SL-KIT 02 أحمد الكبير" }]);
    // the first name is the one that comes back, not the one in between
    expect(afterWrite(s, r1, new Set()).done["1"]?.was).toEqual([{ c: "10", n: "SL-KIT محل أحمد" }]);

    const moved = { ...people[0]!, phone: "22244000001" };
    const r2 = stepPlan([moved], outOfStep([moved], numbers, s), after, numbers, s);
    expect(writesOf(r2)).toEqual([{ id: "1", op: "phone", c: "10", phone: "+22244000001" }]);

    // new, and one he left out
    const skipped: ContactState = { ...s, done: { ...s.done, "2": { to: "", phone: "", skip: true } } };
    expect(outOfStep(people, numbers, skipped).map((x) => x.id)).toEqual(["3", "5", "6", "7"]);
    expect(writesOf(stepPlan(people, [people[4]!], after, numbers, skipped))).toEqual([{ id: "5", op: "add", name: "SL-KIT 06 جديد", phone: "+22233000005" }]);
  });
});
