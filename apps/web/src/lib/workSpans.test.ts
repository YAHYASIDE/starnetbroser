import { beforeEach, describe, expect, it } from "vitest";
import { beginWork, quickTracked, QUICK_SPAN_MS, resetWork, tracked, workDuring } from "./workSpans";
import { addLongTask, biggestStores, workLine } from "./longTasks";

describe("🩺 which work was running", () => {
  let t = 0;
  beforeEach(() => {
    t = 1000;
    resetWork(() => t);
  });

  it("names the spans that overlap a freeze, newest first, each once", () => {
    const endA = beginWork("ربط Cloudflare");
    t = 1200;
    endA();
    t = 1300;
    const endB = beginWork("واتساب");
    t = 1500;
    endB();
    t = 1600;
    const endC = beginWork("ربط Cloudflare");
    t = 1700;
    endC();
    expect(workDuring(1100, 1400)).toEqual(["واتساب", "ربط Cloudflare"]);
    expect(workDuring(1650, 1800)).toEqual(["ربط Cloudflare"]);
    expect(workDuring(2000, 3000)).toEqual([]);
  });

  it("a span that is still running counts until now", () => {
    beginWork("بوت تيليجرام");
    t = 5000;
    expect(workDuring(4000, 4500)).toEqual(["بوت تيليجرام"]);
  });

  it("tracked ends its span for a result and for an error", async () => {
    expect(await tracked("a", async () => 7)).toBe(7);
    await expect(tracked("b", () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    t = 9000;
    // both ended at t=1000: neither is "running" at 9000
    expect(workDuring(8000, 9000)).toEqual([]);
    expect(workDuring(900, 1100).sort()).toEqual(["a", "b"]);
  });

  it("keeps only the newest spans", () => {
    for (let i = 0; i < 400; i++) beginWork(`w${i}`)();
    expect(workDuring(0, 5000)).toHaveLength(300);
  });
});

describe("🩺 the freeze line and the stores", () => {
  it("says the work, or honestly that no named work was running", () => {
    expect(workLine({ at: 1, ms: 300, page: "/", work: ["ربط Cloudflare", "فتح التطبيق"] })).toBe("ربط Cloudflare، فتح التطبيق");
    expect(workLine({ at: 1, ms: 300, page: "/" })).toBe("لا عمل مُسمّى");
    expect(workLine({ at: 1, ms: 300, page: "/", scripts: ["TimerHandler:setInterval app.js"] })).toBe("لا عمل مُسمّى | TimerHandler:setInterval app.js");
  });

  it("a freeze keeps its work names (and short ones are still dropped)", () => {
    const list = addLongTask([], { at: 1, ms: 4288, page: "/settings", work: ["فتح صفحة /settings"] });
    expect(list[0]!.work).toEqual(["فتح صفحة /settings"]);
    expect(addLongTask(list, { at: 2, ms: 50, page: "/" })).toBe(list);
  });

  it("lists the biggest starnet stores, marking the ones that stay on this phone", () => {
    const sizes = [
      { key: "starnet_customer_ledger_v1", chars: 900 },
      { key: "starnet.cfBase", chars: 400 },
      { key: "other", chars: 5000 },
      { key: "starnet.deviceLinkConflicts", chars: 700 },
    ];
    const top = biggestStores(sizes, (k) => k.startsWith("starnet_"), 3);
    expect(top).toEqual([
      { key: "starnet_customer_ledger_v1", chars: 900, shared: true },
      { key: "starnet.deviceLinkConflicts", chars: 700, shared: false },
      { key: "starnet.cfBase", chars: 400, shared: false },
    ]);
  });
});

describe("🩺 quick periodic jobs are named only when they took time (his Dec 14 2026)", () => {
  it("a fast tick leaves no span, a slow one is named with its real time", async () => {
    let now = 1000;
    resetWork(() => now);
    await quickTracked("تحديث سريع", async () => void (now += 5));
    expect(workDuring(0, 5000)).toEqual([]);
    await quickTracked("فحص بطيء", async () => void (now += QUICK_SPAN_MS + 30));
    expect(workDuring(1000, 5000)).toEqual(["فحص بطيء"]);
  });
  it("an error passes through and the slow span is still kept", async () => {
    let now = 1000;
    resetWork(() => now);
    await expect(quickTracked("يفشل", async () => { now += 100; throw new Error("x"); })).rejects.toThrow("x");
    expect(workDuring(1000, 5000)).toEqual(["يفشل"]);
  });
});
