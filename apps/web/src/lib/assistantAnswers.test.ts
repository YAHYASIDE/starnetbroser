import { DeviceStatus, type StarlinkAccountSummary } from "@starnet/shared";
import { describe, expect, it } from "vitest";
import { answerIntent, type AssistantRecords } from "./assistantAnswers";
import type { CashEntry } from "./cashStore";
import type { Client } from "./clientStore";
import type { LedgerEntry } from "./ledgerStore";
import type { Representative } from "./repStore";

// Fake people and devices only.
const DAY = "2026-06-15";
function account(id: string, extra: Partial<StarlinkAccountSummary> = {}): StarlinkAccountSummary {
  return {
    id, customerId: id, name: `جهاز ${id}`, deviceName: "Kit", kitNumber: "", serialNumber: "", standbyDate: "", rechargeDate: "",
    balanceDue: "0", currency: "USD", dishStatus: DeviceStatus.GREEN, wifiStatus: DeviceStatus.GREEN, alertReason: "",
    lastUpdated: "", lastSuccessfulScanAt: null, planName: "", ...extra,
  };
}
const client = (id: string, name: string) => ({ id, name, createdAt: "" }) as unknown as Client;
const rep = (id: string, name: string) => ({ id, name }) as unknown as Representative;

function records(extra: Partial<AssistantRecords> = {}): AssistantRecords {
  return {
    today: DAY,
    accounts: [
      account("a", { clientId: "c1", rechargeDate: "2026-06-17", representativeId: "r1" }),
      account("b", { clientId: "c2", serviceStatus: "suspended" }),
      account("gone", { clientId: "c1", deletedAt: "2026-06-01" }),
    ],
    clients: { c1: client("c1", "محمد الأمين"), c2: client("c2", "سالم") },
    reps: { r1: rep("r1", "حسين") },
    ledger: {},
    cashInHand: [{ id: "x", kind: "in", amount: 7000, currencyCode: "MRU", date: DAY, createdAt: "" } as CashEntry],
    cash: [],
    sessions: {},
    remainingOf: (id): Record<string, number> => (id === "c1" ? { MRU: 4500, USD: 0 } : {}),
    ...extra,
  };
}

describe("answerIntent", () => {
  it("«كم على محمد»: his own currencies, never mixed; a missing name says so", () => {
    const answer = answerIntent({ kind: "owe", name: "محمد" }, records());
    expect(answer.lines).toEqual([{ text: "محمد الأمين · عليه 4,500 أوقية", href: "/clients?q=%D9%85%D8%AD%D9%85%D8%AF%20%D8%A7%D9%84%D8%A3%D9%85%D9%8A%D9%86" }]);
    expect(answerIntent({ kind: "owe", name: "سالم" }, records()).lines[0]!.text).toContain("لا شيء عليه");
    expect(answerIntent({ kind: "owe", name: "زيد" }, records()).hint).toContain("لم أجد");
  });

  it("«الكاش» is the cash in hand", () => {
    expect(answerIntent({ kind: "till" }, records()).lines[0]!.text).toBe("في الكاش الآن: 7,000 أوقية");
  });

  it("«المدينين» lists only those who owe", () => {
    const answer = answerIntent({ kind: "debtors" }, records());
    expect(answer.lines.map((l) => l.text)).toEqual(["محمد الأمين · 4,500 أوقية"]);
  });

  it("device questions skip deleted devices and open the device", () => {
    const tomorrow = answerIntent({ kind: "devices", which: "tomorrow" }, records());
    expect(tomorrow.lines.map((l) => l.text)).toEqual(["جهاز a · محمد الأمين"]);
    expect(tomorrow.lines[0]!.href).toBe("/?q=%D8%AC%D9%87%D8%A7%D8%B2%20a");
    expect(answerIntent({ kind: "devices", which: "stopped" }, records()).lines.map((l) => l.text)).toEqual(["جهاز b · سالم"]);
    const out = answerIntent({ kind: "devices", which: "signedOut" }, records({ sessions: { b: { status: "loginRequired" } as never } }));
    expect(out.lines.map((l) => l.text)).toEqual(["جهاز b · سالم"]);
  });

  it("a rep's devices, with his page first", () => {
    const answer = answerIntent({ kind: "repDevices", name: "حسين" }, records());
    expect(answer.title).toContain("(1)");
    expect(answer.lines[0]!.href).toBe("/representatives?rep=r1&tab=devices");
    expect(answer.lines[1]!.text).toBe("جهاز a · محمد الأمين");
  });

  it("«افتح …» finds customers, reps and devices", () => {
    const texts = answerIntent({ kind: "find", name: "محمد" }, records()).lines.map((l) => l.text);
    expect(texts).toEqual(["👤 محمد الأمين", "📡 جهاز a · محمد الأمين"]);
    expect(answerIntent({ kind: "find", name: "حسين" }, records()).lines[0]!.text).toBe("🤝 حسين");
  });

  it("a payment only prepares the form: each of his devices opens it with the amount typed", () => {
    const answer = answerIntent({ kind: "payment", amount: 5000, currency: "MRU", name: "محمد" }, records());
    expect(answer.lines).toEqual([{ text: "جهاز a · محمد الأمين", href: "/?pay=a&amount=5000&cur=MRU" }]);
    expect(answer.hint).toContain("بنفسك");
  });

  it("today's money, from the day's records", () => {
    const entry = { id: "1", kind: "credit", amount: 1000, currency: "MRU", date: DAY, note: "", email: "", createdAt: "" } as LedgerEntry;
    const answer = answerIntent({ kind: "todayIn" }, records({ ledger: { a: [entry] } }));
    expect(answer.lines[0]!.text).toBe("💵 تحصّل اليوم من الأجهزة: 1,000 أوقية");
  });
});
