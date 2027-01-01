import { describe, expect, it } from "vitest";
import type { Client } from "./clientStore";
import { clientHint, codeFirst, codeOf, codeQuery, giveNumbers, hasMark, numberedName, parseCode, plainName, withNumbers, type ClientNumbers } from "./clientNumbers";
import { clientMatches } from "./clientPicker";
import { searchOptions } from "./searchOptions";

const NOW = "2027-01-01T10:00:00.000Z";
const c = (id: string, name: string, day = 1, extra: Partial<Client> = {}): Client =>
  ({ id, name, createdAt: `2026-01-${String(day).padStart(2, "0")}T00:00:00Z`, updatedAt: "", ...extra }) as Client;

describe("🔢 SL-KIT numbers (his Jan 1 2027 ask)", () => {
  it("reads the number however he wrote it, and never a phone or a real KIT", () => {
    for (const t of ["SL-KIT 01", "SL-KIT 1 بائع", "sl kit-01", "SLKIT01", "\u202ASL–KIT ٠١\u202C محمد", "محمد SL-KIT 01"]) expect(parseCode(t), t).toBe(1);
    for (const t of ["SL-KIT", "SL-KIT محمد", "SL-KIT 33000001", "KIT00000123GBK", "SL-KIT 12AB", "محمد 57", "", undefined]) expect(parseCode(t), String(t)).toBeNull();
    expect(hasMark("SL-KIT محمد")).toBe(true);
    expect(hasMark("KIT 5")).toBe(false);
  });

  it("one name everywhere: the number first, never written twice", () => {
    expect(codeOf(7)).toBe("SL-KIT 07");
    expect(codeOf(157)).toBe("SL-KIT 157");
    expect(numberedName({ name: "محمد" }, 57)).toBe("SL-KIT 57 محمد");
    expect(numberedName({ name: "SL-KIT 02 محمد" }, 57)).toBe("SL-KIT 57 محمد");
    expect(numberedName({ name: "SL-KIT 57" }, 57)).toBe("SL-KIT 57");
    expect(numberedName({ name: "22233000001", noName: true }, 57)).toBe("SL-KIT 57");
    expect(numberedName({ name: "محمد" }, undefined)).toBe("محمد");
    expect(plainName("SL-KIT - محمد سالم")).toBe("محمد سالم");
    expect(plainName("SL-KIT 33000001")).toBe("33000001");
  });

  it("the one added first gets the smallest; a contact's own number stays; a stranger's is kept out", () => {
    const people = [c("new", "ج", 9), c("old", "أ", 1), c("mid", "ب", 5), c("has", "د", 7)];
    const n = giveNumbers({}, people, NOW, new Map([["has", 2]]), [3]);
    expect([n.old?.n, n.has?.n, n.mid?.n, n.new?.n]).toEqual([1, 2, 4, 5]);
    expect(giveNumbers(n, people, NOW)).toBe(n);
  });

  it("a number is never given again, not even after its customer is deleted", () => {
    const n = giveNumbers({}, [c("a", "أ", 1), c("b", "ب", 2)], NOW);
    const later = giveNumbers(n, [c("a", "أ", 1), c("z", "ي", 20)], NOW);
    expect(later.z?.n).toBe(3);
    expect(later.b?.n).toBe(2);
  });

  it("the stranger becomes a customer: the number was waiting for them", () => {
    const n = giveNumbers({}, [c("a", "أ")], NOW, new Map(), [7]);
    const later = giveNumbers(n, [c("a", "أ"), c("s", "س", 20)], NOW, new Map([["s", 7]]));
    expect(later.s?.n).toBe(7);
    expect(Object.keys(later).sort()).toEqual(["a", "s"]);
    // a number somebody has is not taken from them
    expect(giveNumbers(later, [c("x", "خ", 25)], NOW, new Map([["x", 7]])).x?.n).toBe(2);
  });

  it("one number at two (two copies joined): who had it first keeps it", () => {
    const twice: ClientNumbers = { a: { n: 1, at: "2027-01-02" }, b: { n: 1, at: "2027-01-01" }, gone: { n: 2, at: "2027-01-01" } };
    const n = giveNumbers(twice, [c("a", "أ"), c("b", "ب")], NOW);
    expect([n.b?.n, n.a?.n, n.gone?.n]).toEqual([1, 3, 2]);
  });

  it("«57» finds SL-KIT 57 before every other", () => {
    for (const q of ["57", " 57 ", "٥٧", "SL-KIT 57", "kit 57", "#57", "057"]) expect(codeQuery(q), q).toBe(57);
    for (const q of ["33000001", "محمد", "57 محمد", "", "KITP00000123"]) expect(codeQuery(q), q).toBeNull();
    const numbers: ClientNumbers = { a: { n: 157, at: NOW }, b: { n: 57, at: NOW } };
    const people = [c("a", "أ", 1, { phone: "33570001" }), c("b", "ب", 2, { phone: "33000002" })];
    expect(codeFirst(people, "57", (x) => x.id, numbers).map((x) => x.id)).toEqual(["b", "a"]);
    const found = searchOptions(people.map((x) => ({ id: x.id, name: x.name, hint: clientHint(x, numbers) })), "57");
    expect(found.shown.map((o) => o.id)).toEqual(["b", "a"]);
    expect(clientMatches(people[1]!, "57", 57)).toBe(true);
    expect(clientMatches(people[1]!, "57")).toBe(false);
    const named = withNumbers({ b: people[1]! }, numbers);
    expect(named.b!.name).toBe("SL-KIT 57 ب");
    expect(people[1]!.name).toBe("ب");
  });
});
