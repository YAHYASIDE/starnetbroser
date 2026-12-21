import { describe, expect, it } from "vitest";
import { checkVerdict, repSyncChecklist, type RepSyncCheckInput } from "./repSyncCheck";
import { keepSyncLink } from "./repCopy";
import { sendResultText } from "./repSyncRun";

// Fake names and tokens only.
const NOW = new Date("2026-12-21T12:00:00Z");
const healthy: RepSyncCheckInput = {
  now: NOW,
  repName: "مندوب تجريبي",
  cloudflare: true,
  partOn: true,
  lowNet: false,
  tokenHere: true,
  server: { found: true, revoked: false, created: "2026-12-20T10:00:00Z", lastSeen: "2026-12-21T11:58:00Z", pending: 0 },
  pull: { at: "2026-12-21T11:59:00Z", handled: 0, waiting: 0 },
  lastArrived: "2026-12-21T11:00:00Z",
};

describe("🔎 «افحص المزامنة»: every link of the chain, the first broken one on top", () => {
  it("a healthy chain says so", () => {
    const lines = repSyncChecklist(healthy);
    expect(lines.some((l) => l.level === "bad" || l.level === "warn")).toBe(false);
    expect(checkVerdict(lines)).toContain("سليمة");
  });

  it("a rep phone that never reached the Worker is the cause on top (update + open the newest copy)", () => {
    const lines = repSyncChecklist({ ...healthy, server: { found: true, revoked: false, lastSeen: null, pending: 0 } });
    expect(lines[0]!.level).toBe("bad");
    expect(lines[0]!.text).toContain("لم يتصل بالخادم أبدًا");
    expect(checkVerdict(lines)).toContain("❌");
  });

  it("no link on the server / a cancelled one / this phone's switches each name their own fix", () => {
    expect(repSyncChecklist({ ...healthy, server: { found: false } })[0]!.text).toContain("🔑 تفعيل المزامنة وإرسال نسخة");
    expect(repSyncChecklist({ ...healthy, server: { found: true, revoked: true, lastSeen: null, pending: 0 } })[0]!.text).toContain("♻️ رمز جديد");
    const off = repSyncChecklist({ ...healthy, cloudflare: false, partOn: false, lowNet: true });
    expect(off.filter((l) => l.level === "bad").map((l) => l.text).join(" ")).toMatch(/Cloudflare.*أعمال الخلفية.*ضعيف/);
  });

  it("messages waiting in his box and a failed pull on this phone are shown", () => {
    const lines = repSyncChecklist({ ...healthy, server: { found: true, revoked: false, lastSeen: "2026-12-21T11:58:00Z", pending: 7 }, pull: { at: "2026-12-21T11:59:00Z", error: "لا اتصال" } });
    expect(lines.map((l) => l.text).join(" ")).toContain("7 رسائل منه تنتظر");
    expect(lines[0]!.text).toContain("فشل: لا اتصال");
  });

  it("a phone that last reached the Worker days ago is a warning, not a failure", () => {
    const lines = repSyncChecklist({ ...healthy, server: { found: true, revoked: false, lastSeen: "2026-12-18T12:00:00Z", pending: 0 } });
    expect(lines[0]).toMatchObject({ level: "warn" });
    expect(lines[0]!.text).toContain("منذ 3 أيام");
  });
});

describe("🔄 a copy without the sync link never cuts the rep off", () => {
  type Linked = { repId: string; devices?: unknown[]; repSync?: { url: string; token: string } };
  const link = { url: "https://demo.invalid", token: "demo-token-1" };
  const copy = (c: Linked): Linked => c;
  it("keeps the link this phone has when the new copy has none (sent from the operator's other phone)", () => {
    expect(keepSyncLink({ repId: "r1", repSync: link }, copy({ repId: "r1", devices: [] })).repSync).toEqual(link);
  });
  it("a copy with its own (new) link replaces it; another rep's link is never kept", () => {
    const fresh = { url: "https://demo.invalid", token: "demo-token-2" };
    expect(keepSyncLink({ repId: "r1", repSync: link }, { repId: "r1", repSync: fresh }).repSync).toEqual(fresh);
    expect(keepSyncLink({ repId: "r2", repSync: link }, copy({ repId: "r1" })).repSync).toBeUndefined();
    expect(keepSyncLink(null, copy({ repId: "r1" })).repSync).toBeUndefined();
  });
});

describe("🔄 «أرسل الآن» on the rep's phone says what happened", () => {
  it("each outcome has its words", () => {
    expect(sendResultText({ sent: 3 })).toContain("أُرسل 3");
    expect(sendResultText({ sent: 0, skipped: "no-link" })).toContain("تفعيل المزامنة");
    expect(sendResultText({ sent: 0, skipped: "revoked" })).toContain("أُلغي");
    expect(sendResultText({ sent: 0, skipped: "nothing" })).toContain("لا جديد");
    expect(sendResultText({ sent: 0, error: "لا اتصال" })).toContain("لا اتصال");
  });
});
