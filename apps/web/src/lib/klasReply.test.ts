// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveClaudeKey } from "./claudeClient";
import { loadFollowUps, saveFollowUp, updateFollowUps } from "./followUps";
import type { PhoneAnswer } from "./klasPhone";
import { phoneRounds } from "./klasPhoneRun";
import { loadKlasLog } from "./klasLog";
import { loadMyReminders, reminderFields } from "./myReminders";

vi.mock("./assistantTools", () => ({ assistantTools: () => [] }));

const usage = { input_tokens: 100, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const says = (text: string) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const calls = (...list: [string, Record<string, unknown>][]) => ({ stop_reason: "tool_use", content: list.map(([name, input], i) => ({ type: "tool_use", id: `t${i}_${name}`, name, input })) });

function claude(...answers: { stop_reason: string; content: unknown[] }[]) {
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (_url: unknown, init?: { body?: string }) => {
    sent.push(String(init?.body ?? ""));
    const a = answers[Math.min(sent.length, answers.length) - 1]!;
    return new Response(JSON.stringify({ id: `m${sent.length}`, type: "message", role: "assistant", model: "demo", stop_sequence: null, usage, ...a }), { status: 200, headers: { "content-type": "application/json" } });
  });
  return sent;
}

/** The support's page in a device's browser; `chose` = what he taps, one after the other. */
function phone(job: PhoneAnswer, chose: (string | undefined)[], more: (ask: Record<string, unknown>) => PhoneAnswer | null = () => null) {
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
        if (ask.do === "choose") return { chose: chose.shift() };
        return { said: "", app: "demo", label: "STAR NET", lines: ["Ticket: dish offline", "[1] خانة «Write a reply» = «»", "[2] زر «Send»"], ...(ask.do === "press" ? { sent: "Hello, still offline." } : {}) };
      },
    },
  };
}
const go = (p: ReturnType<typeof phone>) => phoneRounds(p.host, () => new AbortController().signal);

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("starnet_demo_accounts_v1", JSON.stringify([{ id: "d1", name: "جهاز تجريبي 1" }, { id: "d2", name: "جهاز تجريبي 2" }]));
  saveClaudeKey("sk-ant-demo");
});

const ask: [string, Record<string, unknown>] = ["ask_him", { question: "ماذا نريد؟", situation: "الطبق متوقف", options: ["استبدال الطبق", "إصلاحه"], about: "goal" }];
const write: [string, Record<string, unknown>] = ["send_reply", { number: 1, text: "Hello, still offline.", arabic: "مرحبًا، ما زال متوقفًا." }];

describe("💬 «رد عليه»", () => {
  it("asks what we want, replies, keeps the device's file and the reminder he picked", async () => {
    updateFollowUps((l) => saveFollowUp(l, { deviceId: "d2", name: "جهاز تجريبي 2", problem: "مشكلة قديمة" })!.list);
    const sent = claude(calls(ask), calls(write), calls(["phone_press", { number: 2 }]), calls(["save_followup", { device: "d1", with: "support", problem: "الطبق متوقف", goal: "استبدال الطبق", last_us: "قلنا إنه ما زال متوقفًا", next: "ننتظر رقم الشحنة", turn: "them" }]), says("رددت عليهم."));
    const p = phone({ id: "j1", text: "رد", reply: true, device: "d1" }, ["استبدال الطبق", "بعد 3 أيام", "5 مساءً"]);
    await go(p);
    expect(sent[0]).toContain("id d1");
    expect(sent[0]).toContain("مشكلة قديمة");
    expect(p.did("draft")[0]).toMatchObject({ n: 1, text: "Hello, still offline.", ar: "مرحبًا، ما زال متوقفًا." });
    const f = loadFollowUps().find((x) => x.deviceId === "d1")!;
    expect(f).toMatchObject({ goal: "استبدال الطبق", turn: "them", next: "ننتظر رقم الشحنة" });
    const [r] = loadMyReminders();
    expect(r).toMatchObject({ followId: f.id, kind: "device", targetId: "d1", note: "💬 دعم ستارلينك: ننتظر رقم الشحنة" });
    expect(reminderFields(r!.at).time).toBe("17:00");
    expect(p.did("end")[0]!.text).toMatch(/^رددت عليهم\.\n⏰ أذكّرك/);
    expect(loadKlasLog()[0]!.undo).toMatchObject({ kind: "follow", id: f.id });
  });

  it("the file is kept even when the model forgets it; no reminder is his choice too", async () => {
    claude(calls(ask), calls(write), calls(["phone_press", { number: 2 }]), says("رددت."));
    const p = phone({ id: "j1", text: "رد", reply: true, device: "d1" }, ["إصلاحه", "🔕 لا تذكّرني"]);
    await go(p);
    expect(loadFollowUps()[0]).toMatchObject({ deviceId: "d1", problem: "الطبق متوقف", goal: "إصلاحه", lastUs: "Hello, still offline.", turn: "them" });
    expect(loadMyReminders()).toEqual([]);
    expect(p.did("end")[0]!.text).toContain("بلا تذكير");
  });

  it("he does not answer, or stops it: nothing is written for him and nothing is kept", async () => {
    const sent = claude(calls(ask), says("لم تختر، فتوقفت."));
    await go(phone({ id: "j1", text: "رد", reply: true, device: "d1" }, [undefined]));
    expect(sent[1]).toContain("لا تكتب ردًّا مكانه");
    expect(loadFollowUps()).toEqual([]);
    const plain = claude(says("تم"));
    await go(phone({ id: "j2", text: "اعمل شيئًا" }, []));
    expect(plain[0]).not.toContain("send_reply");
    expect(plain[0]).not.toContain("open_followups");
  });

  it("the same conversation again: its file is updated, its old reminder can stay", async () => {
    updateFollowUps((l) => saveFollowUp(l, { deviceId: "d1", name: "جهاز تجريبي 1", problem: "متوقف", turn: "us" })!.list);
    const id = loadFollowUps()[0]!.id;
    claude(calls(["save_followup", { id, last_us: "أرسلنا الصورة", turn: "them" }]), says("تم."));
    await go(phone({ id: "j1", text: "رد", reply: true, device: "d1" }, ["غدًا", "9 صباحًا"]));
    const [first] = loadMyReminders();
    claude(calls(["save_followup", { id, turn: "them" }]), says("تم."));
    const p = phone({ id: "j2", text: "رد", reply: true, device: "d1" }, [], (a) => (a.do === "choose" ? { chose: (a.options as string[])[0] } : null));
    await go(p);
    expect(String((p.did("choose")[0]!.options as string[])[0])).toContain("اترك التذكير");
    expect(loadMyReminders()).toEqual([first]);
    expect(loadFollowUps()).toHaveLength(1);
    claude(calls(["save_followup", { id, turn: "done" }]), says("انتهت."));
    await go(phone({ id: "j3", text: "رد", reply: true, device: "d1" }, []));
    expect(loadMyReminders()).toEqual([]);
  });
});
