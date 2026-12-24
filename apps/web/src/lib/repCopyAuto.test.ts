import { describe, expect, it } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { AUTO_COPY_QUIET_MS, AUTO_COPY_RETRY_MS, autoCopyKey, decideAutoCopy, linkedRates, ratesLines, repSendSummary, withSyncedRates } from "./repCopyAuto";

const MIN = 60_000;

describe("📤 نسخة المندوب تلقائيًا - 10 minutes after the last change (his Oct 17 2026 choice)", () => {
  it("waits 10 quiet minutes, and every new change starts the wait again", () => {
    let step = decideAutoCopy(undefined, "k1", 0);
    expect(step.send).toBe(false);
    step = decideAutoCopy(step.state, "k1", 9 * MIN);
    expect(step.send).toBe(false);
    step = decideAutoCopy(step.state, "k2", 9 * MIN);
    expect(step.send).toBe(false);
    step = decideAutoCopy(step.state, "k2", 9 * MIN + AUTO_COPY_QUIET_MS - 1);
    expect(step.send).toBe(false);
    step = decideAutoCopy(step.state, "k2", 9 * MIN + AUTO_COPY_QUIET_MS);
    expect(step.send).toBe(true);
  });

  it("nothing to send once his copy is current; a failed send waits 30 minutes", () => {
    expect(decideAutoCopy({ key: "k", since: 0 }, null, 60 * MIN)).toEqual({ send: false });
    const failed = { key: "k", since: 0, failedAt: 20 * MIN };
    expect(decideAutoCopy(failed, "k", 20 * MIN + AUTO_COPY_RETRY_MS - 1).send).toBe(false);
    expect(decideAutoCopy(failed, "k", 20 * MIN + AUTO_COPY_RETRY_MS).send).toBe(true);
  });

  it("measures against the last copy sent: no copy yet = nothing automatic", () => {
    const accounts = [{ id: "d1", representativeId: "r1", clientId: "c1" }, { id: "d2", representativeId: "r1" }] as unknown as StarlinkAccountSummary[];
    expect(autoCopyKey(accounts, "r1", {})).toBeNull();
    expect(autoCopyKey(accounts, "r1", { r1: { d1: "c1", d2: "" } })).toBeNull();
    expect(autoCopyKey(accounts, "r1", { r1: { d1: "c1" } })).toBe(JSON.stringify([["d1", "c1"], ["d2", ""]]));
  });

  it("💱 a rate he changed sends the copy too (his Nov 18 2026 ask); a 5th-digit wobble does not", async () => {
    const { ratesFingerprint } = await import("./repCopyAuto");
    const accounts = [{ id: "d1", representativeId: "r1", clientId: "c1" }] as unknown as StarlinkAccountSummary[];
    const sent = { r1: { d1: "c1" } };
    const before = ratesFingerprint({ EUR: { code: "EUR", rateFromUsd: 1.01, enabled: true } } as never);
    const after = ratesFingerprint({ EUR: { code: "EUR", rateFromUsd: 0.86, enabled: true } } as never);
    const wobble = ratesFingerprint({ EUR: { code: "EUR", rateFromUsd: 1.010004, enabled: true } } as never);
    expect(autoCopyKey(accounts, "r1", sent, before, before)).toBeNull();
    expect(autoCopyKey(accounts, "r1", sent, wobble, before)).toBeNull();
    expect(autoCopyKey(accounts, "r1", sent, after, before)).toContain("EUR:0.86");
    // no copy sent by hand yet = nothing automatic, rates or not
    expect(autoCopyKey(accounts, "r1", {}, after, before)).toBeNull();
  });
});

describe("🚨📤 a persistent alert on a rep's device sends his copy again (his Dec 14 2026)", () => {
  const accounts = [{ id: "d1", representativeId: "r1", clientId: "c1" }, { id: "d9", representativeId: "r2" }] as unknown as StarlinkAccountSummary[];
  const rates = { EUR: { code: "EUR", rateFromUsd: 1.01, enabled: true } } as never;
  const alerts = { d1: [{ id: "a1", text: "تنبيه", by: "demo-admin", at: "2026-12-14" }], d9: [{ id: "a9", text: "آخر", by: "demo-admin", at: "2026-12-14" }] };

  it("a rep with no alert keeps exactly the old fingerprint (nothing is re-sent to him by this feature)", async () => {
    const { copyExtrasFingerprint, ratesFingerprint } = await import("./repCopyAuto");
    expect(copyExtrasFingerprint(rates, accounts, "r1", {})).toBe(ratesFingerprint(rates));
    expect(copyExtrasFingerprint(rates, accounts, "r3", alerts)).toBe(ratesFingerprint(rates));
  });

  it("an alert on HIS device moves it (another rep's alert does not), and so makes the copy due", async () => {
    const { copyExtrasFingerprint } = await import("./repCopyAuto");
    const before = copyExtrasFingerprint(rates, accounts, "r1", {});
    const after = copyExtrasFingerprint(rates, accounts, "r1", alerts);
    expect(after).not.toBe(before);
    expect(copyExtrasFingerprint(rates, accounts, "r1", { d9: alerts.d9 })).toBe(before);
    expect(autoCopyKey(accounts, "r1", { r1: { d1: "c1" } }, after, before)).not.toBeNull();
    expect(autoCopyKey(accounts, "r1", { r1: { d1: "c1" } }, after, after)).toBeNull();
  });
});

describe("💱📤 أرسل العملات لكل المندوبين الآن (his Nov 27 2026)", () => {
  const cur = (code: string, rate: number, extra: object = {}) => ({ code, name: code, symbol: code, rateFromUsd: rate, updatedAt: "", enabled: true, ...extra });

  it("the rates he reads before sending: enabled ones, sorted, the pin shown", () => {
    const store = { USD: cur("USD", 1), EUR: cur("EUR", 0.92345678, { pinnedAt: "2026-11-20" }), OLD: cur("OLD", 5, { enabled: false }), MRU: cur("MRU", 40) };
    expect(ratesLines(store as never)).toEqual(["EUR = 0.923457 📌", "MRU = 40", "USD = 1"]);
  });

  it("the summary counts who got it, who is not linked and who failed", () => {
    expect(
      repSendSummary([
        { repId: "a", name: "أ", status: "sent", note: "3 جهاز" },
        { repId: "b", name: "ب", status: "skipped", note: "غير مربوط" },
        { repId: "c", name: "ج", status: "sent", note: "" },
        { repId: "d", name: "د", status: "failed", note: "x" },
      ]),
    ).toBe("✓ 2 أُرسل · ⏭️ 1 غير مربوط · ✗ 1 فشل");
  });
});


describe("🔄 the rates reach a rep on the sync even without the bot (his Dec 23 2026 report)", () => {
  it("marks the synced reps as sent and keeps what happened to their copy", () => {
    const rows = [
      { repId: "a", name: "مندوب أ", status: "skipped" as const, note: "غير مربوط بالبوت" },
      { repId: "b", name: "مندوب ب", status: "failed" as const, note: "لا اتصال" },
    ];
    expect(withSyncedRates(rows, ["a"])).toEqual([
      { repId: "a", name: "مندوب أ", status: "sent", note: "الأسعار وصلت بالمزامنة · النسخة: غير مربوط بالبوت" },
      rows[1],
    ]);
  });
});

describe("💱 the rates to a rep whose phone is on the link", () => {
  const reps = [{ id: "A", name: "أ" }, { id: "B", name: "ب" }];
  const now = new Date("2026-12-24T10:00:00.000Z");

  it("sent by the round that just ran; a rep linked on another phone of the team gets them from there", () => {
    const rows = linkedRates(reps, {}, ["A"], { A: "2026-12-24T09:59:00.000Z" }, now);
    expect(rows.map((r) => r.status)).toEqual(["sent", "sent"]);
    expect(rows[0]!.note).toContain("خلال دقيقة");
    expect(rows[1]!.note).toContain("هاتفك الآخر");
  });

  it("a phone that has not called for a while does not get them «within a minute»", () => {
    const note = (seen: Record<string, string | null>) => linkedRates([reps[0]!], {}, ["A"], seen, now)[0]!.note;
    expect(note({ A: "2026-12-20T10:00:00.000Z" })).toBe("الأسعار عند الخادم - يأخذها هاتفه حين يتصل (آخر اتصال منذ 4 أيام)");
    expect(note({})).toBe("الأسعار عند الخادم - يأخذها هاتفه حين يتصل");
  });

  it("a round that failed says why - never «sent»", () => {
    expect(linkedRates(reps, { error: "لا اتصال" }, ["A", "B"], {}, now).map((r) => [r.status, r.note])).toEqual([["failed", "لا اتصال"], ["failed", "لا اتصال"]]);
    expect(linkedRates(reps, { skipped: "no-cloudflare" }, [], {}, now).every((r) => r.status === "failed")).toBe(true);
  });
});
