// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveClaudeKey } from "./claudeClient";
import { loadClientStore } from "./clientStore";
import { loadKlasLog, undoKlasAction } from "./klasLog";
import { phoneTools, screenText, type PhoneAnswer } from "./klasPhone";
import { phoneRounds } from "./klasPhoneRun";
import { loadLedgerStore } from "./ledgerStore";
import { loadTasks } from "./klasTasks";
import { addKlasStep, klasSpendLine, loadKlasSpend, overKlasLimit, saveKlasLimit, stepCost } from "./klasSpend";

vi.mock("./assistantTools", () => ({ assistantTools: () => [] }));
vi.mock("./telegramCommands", () => ({ loadAccounts: async () => [{ id: "d1", name: "جهاز سالم", clientId: "c1" }] }));

const usage = { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const says = (text: string) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const calls = (...list: [string, Record<string, unknown>][]) => ({ stop_reason: "tool_use", content: list.map(([name, input], i) => ({ type: "tool_use", id: `t${i}_${name}`, name, input })) });

/** What Claude answers, one after the other; keeps what was sent. */
function claude(...answers: { stop_reason: string; content: unknown[] }[]) {
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (_url: unknown, init?: { body?: string }) => {
    sent.push(String(init?.body ?? ""));
    const a = answers[Math.min(sent.length, answers.length) - 1]!;
    return new Response(JSON.stringify({ id: `m${sent.length}`, type: "message", role: "assistant", model: "demo", stop_sequence: null, usage, ...a }), { status: 200, headers: { "content-type": "application/json" } });
  });
  return sent;
}

/** A phone with one conversation on it. */
function phone(job: PhoneAnswer, more: (ask: Record<string, unknown>) => PhoneAnswer | null = () => null) {
  const asks: Record<string, unknown>[] = [];
  let taken = false;
  return {
    asks,
    did: (what: string) => asks.filter((a) => a.do === what),
    host: {
      before: async () => {},
      saved: async () => {},
      phone: async (ask: Record<string, unknown>): Promise<PhoneAnswer> => {
        asks.push(ask);
        const own = more(ask);
        if (own) return own;
        if (ask.do === "task") return taken ? {} : ((taken = true), job);
        if (ask.do === "alive" || ask.do === "step" || ask.do === "end") return {};
        return { said: "", app: "com.whatsapp", label: "WhatsApp", lines: ["[1] زر «زبون تجريبي»", "السلام عليكم، رقمي 22000002", "[2] خانة «مراسلة» = «»", "[3] زر «إرسال»"] };
      },
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
  saveClaudeKey("sk-ant-demo");
});

describe("📱 a job over another app", () => {
  it("sees the screen, records the customer, writes and presses, and answers there with «تراجع»", async () => {
    const sent = claude(calls(["add_customer", { name: "زبون تجريبي", phone: "22000002" }]), calls(["phone_write", { number: 2, text: "أهلًا بك" }], ["phone_press", { number: 3 }]), says("سجّلته ورددت عليه."));
    const p = phone({ id: "j1", text: "سجّل هذا الزبون ورد عليه" });
    await phoneRounds(p.host, () => new AbortController().signal);
    expect(sent[0]).toContain("22000002");
    expect(sent[0]).toContain("NOW YOU ARE OUTSIDE STAR NET");
    expect(Object.values(loadClientStore()).map((c) => c.phone)).toEqual(["22000002"]);
    expect(p.asks.filter((a) => a.do === "write" || a.do === "press").map((a) => [a.do, a.n, a.text])).toEqual([["write", 2, "أهلًا بك"], ["press", 3, undefined]]);
    const end = p.did("end")[0]!;
    expect(end.text).toBe("سجّلته ورددت عليه.");
    expect(end.undo).toEqual([{ id: loadKlasLog()[0]!.id, text: "👤 زبون جديد «زبون تجريبي» (22000002)", can: true }]);
    expect(p.asks.filter((a) => a.do !== "task").every((a) => a.id === "j1")).toBe(true);
    expect(loadKlasSpend().dayCost).toBeCloseTo(3 * stepCost({ input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 }));

    // «وله أيضًا…» goes on from there
    const again = claude(says("تم."));
    await phoneRounds(phone({ id: "j2", text: "وماذا أيضًا؟" }).host, () => new AbortController().signal);
    expect(again[0]).toContain("سجّلته ورددت عليه.");

    const back = phone({ id: "j3", undo: loadKlasLog()[0]!.id });
    await phoneRounds(back.host, () => new AbortController().signal);
    expect(back.did("end")[0]).toMatchObject({ ok: true });
    expect(loadClientStore()).toEqual({});
  });

  it("opens a conversation with the text ready, and a password told to it is not kept", async () => {
    claude(calls(["prepare_whatsapp", { to: "22000002", text: "كلمة المرور: DemoPass-7" }]), says("كتبتها: كلمة المرور: DemoPass-7"));
    const p = phone({ id: "j1", text: "أرسل له كلمة المرور: DemoPass-7" });
    await phoneRounds(p.host, () => new AbortController().signal);
    expect(String(p.did("chat")[0]!.link)).toMatch(/^https:\/\/wa\.me\//);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain("DemoPass-7");
  });

  it("today's money spent: none of the acts it asked for is done", async () => {
    saveKlasLimit(1);
    addKlasStep({ input: 0, cacheWrite: 0, cacheRead: 0, output: 49_900 });
    expect(overKlasLimit()).toBe(false);
    const sent = claude(calls(["add_customer", { name: "زبون تجريبي", phone: "22000002" }]), says("تم"));
    const p = phone({ id: "j1", text: "سجّله" });
    await phoneRounds(p.host, () => new AbortController().signal);
    expect(sent).toHaveLength(1);
    expect(loadClientStore()).toEqual({});
    expect(p.did("end")[0]!.text).toContain("حد اليوم");
    const later = phone({ id: "j2", text: "سجّله" });
    await phoneRounds(later.host, () => new AbortController().signal);
    expect(sent).toHaveLength(1);
    expect(klasSpendLine()).toContain("اليوم");
    saveKlasLimit(0);
    expect(overKlasLimit()).toBe(false);
  });

  it("stopped: nothing more is asked, and it says what was done", async () => {
    const stopper = new AbortController();
    claude(calls(["add_customer", { name: "زبون تجريبي", phone: "22000002" }]), calls(["phone_press", { number: 3 }]), says("تم"));
    const p = phone({ id: "j1", text: "سجّله" }, (ask) => (ask.do === "press" ? (stopper.abort(), { said: "أوقفك هو - لا تكمل.", stopped: true }) : null));
    await phoneRounds(p.host, () => stopper.signal);
    expect(p.did("end")[0]!.text).toBe("أوقفته.");
    expect(p.did("end")[0]!.undo).toHaveLength(1);
  });
});

describe("🧾 what stays of a job", () => {
  const device = () => {
    window.localStorage.setItem("starnet_clients_v1", JSON.stringify({ c1: { id: "c1", name: "سالم التجريبي", phone: "22000009" } }));
    window.localStorage.setItem("starnet_currencies_v1", JSON.stringify({ USD: { code: "USD", name: "$", symbol: "$", rateFromUsd: 1, updatedAt: "2026-01-01T00:00:00Z", enabled: true }, MRU: { code: "MRU", name: "أوقية", symbol: "MRU", rateFromUsd: 40, updatedAt: "2026-01-01T00:00:00Z", enabled: true } }));
  };
  const pay = ["record_payment", { who: "سالم", amount: 1500, currency: "MRU" }] as [string, Record<string, unknown>];
  const run = async (p: ReturnType<typeof phone>, signal = new AbortController().signal) => phoneRounds(p.host, () => signal);

  it("its steps, calls, cost and that the payment was seen again - and nothing that was said to a tool", async () => {
    device();
    claude(calls(pay), says("سجّلتها."));
    await run(phone({ id: "j1", text: "سجّل له 1500 ورقمه 22000009" }));
    const [t] = loadTasks();
    expect(t).toMatchObject({ id: "j1", state: "done", check: "saved", calls: 2, words: "سجّل له 1500 ورقمه …009" });
    expect(t!.cost).toBeGreaterThan(0);
    expect(t!.steps).toMatchObject([{ tool: "record_payment", risk: "money", state: "ok", saved: true, record: { kind: "payment", id: loadLedgerStore().d1![0]!.id } }]);
    expect(JSON.stringify(t!.steps)).not.toContain("سالم");
  });

  it("two equal payments asked for together: the second waits for the first and asks him", async () => {
    device();
    claude(calls(pay, pay), says("تم"));
    const p = phone({ id: "j1", text: "سجّلها" }, (a) => (a.do === "ask" ? { yes: false } : null));
    await run(p);
    expect(p.did("ask")).toHaveLength(1);
    expect(loadLedgerStore().d1).toHaveLength(1);
  });

  it("the same job handed over again records nothing new without his word", async () => {
    device();
    for (let i = 0; i < 2; i++) {
      claude(calls(pay), says("تم"));
      await run(phone({ id: "j1", text: "سجّلها" }, (a) => (a.do === "ask" ? { yes: false } : null)));
    }
    expect(loadLedgerStore().d1).toHaveLength(1);
  });

  it("the disk did not take it: the model is told not to record it again, and the job says «unsure»", async () => {
    device();
    const sent = claude(calls(pay), says("تم"));
    const p = phone({ id: "j1", text: "سجّلها" });
    p.host.saved = (async () => false) as unknown as typeof p.host.saved;
    await run(p);
    expect(sent[1]).toContain("لم يتأكد حفظه");
    expect(loadTasks()[0]).toMatchObject({ check: "unsure" });
  });

  it("no internet: the reason is said and kept", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "bad" } }), { status: 401, headers: { "content-type": "application/json" } }));
    const p = phone({ id: "j1", text: "اقرأ" });
    await run(p);
    expect(p.did("end")[0]!.text).toContain("مفتاح Claude غير صحيح");
    expect(loadTasks()[0]).toMatchObject({ state: "failed", why: expect.stringContaining("مفتاح Claude") });
  });

  it("something broke: he sees why, not only «تعذّر»", async () => {
    const p = phone({ id: "j1", text: "اقرأ" });
    p.host.before = async () => Promise.reject(new Error("القرص مشغول"));
    await run(p);
    expect(p.did("end")[0]!.text).toContain("القرص مشغول");
    expect(loadTasks()[0]).toMatchObject({ state: "failed", resume: { safe: true } });
  });

  it("stopped while he is asked: nothing is written after it", async () => {
    device();
    const stopper = new AbortController();
    claude(calls(pay), calls(pay), says("تم"));
    await run(phone({ id: "j1", text: "سجّلها" }, (a) => (a.do === "ask" ? (stopper.abort(), { yes: false }) : null)), stopper.signal);
    expect(loadLedgerStore().d1).toHaveLength(1);
    expect(loadTasks()[0]!.state).toBe("stopped");
  });
});

describe("🧠 the last day's talk", () => {
  const go = (p: ReturnType<typeof phone>) => phoneRounds(p.host, () => new AbortController().signal);
  const first = async () => {
    claude(calls(["add_customer", { name: "زبون تجريبي", phone: "22000002" }]), says("سجّلته."));
    await go(phone({ id: "j1", text: "سجّل هذا الزبون" }));
  };
  const later = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
  afterEach(() => void vi.useRealTimers());

  it("ten hours later it knows what was said, over which app, and what was done; two days later it does not", async () => {
    await first();
    later(10 * 3_600_000);
    let sent = claude(says("نعم"));
    await go(phone({ id: "j2", text: "وكم عليه هو؟" }));
    expect(sent[0]).toContain("WhatsApp] سجّل هذا الزبون");
    expect(sent[0]).toContain("already recorded: 👤 زبون جديد «زبون تجريبي»");
    vi.useRealTimers();
    later(48 * 3_600_000);
    sent = claude(says("من؟"));
    await go(phone({ id: "j3", text: "وكم عليه هو؟" }));
    expect(sent[0]).not.toContain("سجّل هذا الزبون");
  });

  it("what he took back is said as taken back", async () => {
    await first();
    undoKlasAction(loadKlasLog()[0]!.id);
    const sent = claude(says("نعم"));
    await go(phone({ id: "j2", text: "سجّله" }));
    expect(sent[0]).toContain("he took this back");
  });

  it("«محادثة جديدة» forgets the talk, not what he taught, and asks Claude nothing", async () => {
    await first();
    const sent = claude(says("x"));
    const p = phone({ id: "j2", text: "محادثة جديدة" });
    await go(p);
    expect(sent).toHaveLength(0);
    expect(p.did("end")[0]!.text).toContain("بدأنا من جديد");
    await go(phone({ id: "j3", text: "من هو؟" }));
    expect(sent[0]).not.toContain("سجّل هذا الزبون");
  });

  it("a reply to someone does not wipe it", async () => {
    await first();
    claude(says("رددت."));
    await go(phone({ id: "j2", text: "", reply: true }));
    const sent = claude(says("نعم"));
    await go(phone({ id: "j3", text: "كمّل" }));
    expect(sent[0]).toContain("سجّل هذا الزبون");
  });
});

describe("⏹ stopped just before a record", () => {
  it("is not written, and a late step does not open the ended job again", async () => {
    const stopper = new AbortController();
    claude(calls(["add_customer", { name: "زبون تجريبي", phone: "22000002" }]), says("تم"));
    const p = phone({ id: "j1", text: "سجّله" });
    let looks = 0;
    p.host.before = async () => {
      if (++looks === 2) {
        stopper.abort();
        await new Promise((done) => setTimeout(done, 20));
      }
    };
    await phoneRounds(p.host, () => stopper.signal);
    await new Promise((done) => setTimeout(done, 60));
    expect(loadClientStore()).toEqual({});
    expect(loadTasks()[0]!.state).toBe("stopped");
  });
});

describe("👁 the screen's words", () => {
  it("a long one comes in parts and can be searched", () => {
    const a = { lines: Array.from({ length: 400 }, (_, i) => `سطر رقم ${i} من هذه الشاشة الطويلة`), app: "x" };
    expect(screenText(a)).toContain("الجزء 1 من");
    expect(screenText(a, { part: 2 })).not.toContain("سطر رقم 0 ");
    expect(screenText(a, { find: "رقم 399" })).toContain("سطر رقم 399");
    expect(screenText({ said: "لا تطبيق بهذا الاسم" })).toBe("لا تطبيق بهذا الاسم");
  });

  it("a picture goes as a picture; acts asked together run one after the other", async () => {
    let busy = 0;
    const tools = phoneTools(async (ask) => {
      expect(++busy).toBe(1);
      await new Promise((r) => setTimeout(r, 5));
      busy--;
      return ask.do === "photo" ? { said: "صورة", jpeg: "QQ==" } : { said: "تم", lines: [] };
    });
    const by = (n: string) => tools.find((t) => t.name === n)!;
    const [, , photo] = await Promise.all([by("phone_press").run({ number: 1 }), by("phone_scroll").run({}), by("phone_photo").run({})]);
    expect(photo).toEqual({ caption: "صورة", jpegBase64: "QQ==" });
  });
});
