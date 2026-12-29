import { describe, expect, it } from "vitest";
import { dataStores, klasDataTool, readStore, withoutSecrets, type DataStorage } from "./klasData";

// Fake data only.
function storage(data: Record<string, unknown>): DataStorage {
  return { keys: () => Object.keys(data), get: (k) => (k in data ? JSON.stringify(data[k]) : null) };
}

const s = storage({
  starnet_clients_v1: { c1: { id: "c1", name: "سالم التجريبي", phone: "22200000001", password: "x1" }, c2: { id: "c2", name: "أحمد", phone: "" } },
  starnet_ledger_v1: { d1: [{ id: "e1", kind: "payment", amount: 5000, currency: "MRU", note: "سالم" }], d2: [{ id: "e2", kind: "charge", amount: 50, currency: "USD" }] },
  starnet_cash_v1: [{ id: "k1", kind: "out", amount: 300, note: "نقل" }],
  "starnet.claudeKey": "sk-ant-secret",
  starnet_device_shots_v1: { a: "data:image" },
});

describe("«كلاص» reads all the business data, never a secret", () => {
  it("lists only the business stores", () => {
    expect(dataStores(s).map((d) => d.name)).toEqual(["cash", "clients", "ledger"]);
    expect(klasDataTool(() => s).run({})).not.toContain("claudeKey");
  });

  it("finds records by words, in a map, a list and a map of lists", () => {
    expect(readStore(s, "clients", "سالم")).toContain("سالم التجريبي");
    expect(readStore(s, "clients", "سالم")).not.toContain("أحمد");
    expect(readStore(s, "ledger", "5000")).toContain("e1");
    expect(readStore(s, "ledger", "5000")).not.toContain("e2");
    expect(readStore(s, "cash")).toContain("نقل");
  });

  it("blanks secret fields and masks key-like text; refuses settings and pictures", () => {
    expect(readStore(s, "clients")).not.toContain("x1");
    expect(JSON.stringify(withoutSecrets({ note: "key sk-ant-abc123", token: "t" }))).toBe('{"note":"key •••"}');
    expect(readStore(s, "starnet.claudeKey")).toBe("هذا المخزن غير متاح.");
    expect(readStore(s, "device_shots")).toBe("هذا المخزن غير متاح.");
  });
});
