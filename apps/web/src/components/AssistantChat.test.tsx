// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// «كلاص» as one free conversation: every message goes to the model with the conversation so far and all the tools.
const ask = vi.fn();
vi.mock("@/lib/claudeClient", () => ({ askAssistant: (...a: unknown[]) => ask(...a), askClaudeJson: vi.fn(), hasClaudeKey: () => true }));
vi.mock("@/lib/klasTools", () => ({ klasTools: () => [{ name: "record_payment" }, { name: "search_devices" }] }));
vi.mock("@/lib/klasData", () => ({ klasDataTool: () => ({ name: "read_data" }) }));
vi.mock("@/lib/klasLessons", () => ({ klasLessonTools: () => [{ name: "read_lessons" }, { name: "look_at_step" }] }));
vi.mock("@/lib/klasKnowledge", () => ({ klasSystem: (_f: unknown, _d: string, screen?: { route: string }) => (screen ? `SYSTEM ${screen.route}` : "SYSTEM") }));
vi.mock("@/lib/klasMemory", () => ({ loadFacts: () => [] }));
vi.mock("@/lib/klasLog", () => ({ loadKlasLog: () => [], undoKlasAction: () => false }));
vi.mock("@/lib/eveningSummary", () => ({ localDay: () => "2026-12-29" }));
vi.mock("@/lib/localBrowser", () => ({ isRunningInAndroidApp: () => false, listenVoice: vi.fn(), stopVoice: vi.fn(), voiceOnDevice: async () => false, listLessons: async () => [], lessonPicture: async () => null }));
vi.mock("@/lib/voiceCommands", () => ({ voiceProblem: () => "" }));
vi.mock("@/lib/dataReload", async () => {
  const { useState } = await import("react");
  return { useKeptState: <T,>(_: string, v: T) => useState(v) };
});
vi.mock("./AccountsSection", () => ({ PartySheet: () => null }));
vi.mock("@/lib/claudeAssist", () => ({ TICKET_SCHEMA: {}, TICKET_SYSTEM: "", ticketUserText: () => "" }));
vi.mock("@/lib/chatDevices", () => ({ chatDeviceChoices: () => [] }));
vi.mock("@/lib/clientStore", () => ({ loadClientStore: () => ({}) }));
vi.mock("@/lib/demoAccountStore", () => ({ loadDemoAccounts: () => [] }));
vi.mock("@/lib/demoData", () => ({ demoAccounts: [] }));
vi.mock("@/lib/dayActions", () => ({ accountEmail: () => "" }));

Element.prototype.scrollTo = () => {};
const { AssistantChat } = await import("./AssistantChat");

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  window.localStorage.clear();
  ask.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(AssistantChat, { onBack: () => {}, screen: { route: "/clients", text: "سالم" } })));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function say(text: string) {
  await act(async () => {
    const box = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="كلّم كلاص"]')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => host.querySelector<HTMLFormElement>("form")!.requestSubmit());
}

describe("«كلاص»: one free conversation with the model", () => {
  it("sends his words as they are, with the conversation so far, the knowledge and every tool incl. all the data", async () => {
    ask.mockResolvedValueOnce({ ok: true, value: "عليه 5000 أوقية" }).mockResolvedValueOnce({ ok: true, value: "تم" });
    await say("شحال اعل سالم؟");
    await say("سجّل عليه دفعة بنصها");
    expect(ask).toHaveBeenCalledTimes(2);
    const [system, history, tools] = ask.mock.calls[1]!;
    expect(system).toBe("SYSTEM /clients"); // it sees the page he was on
    expect(history).toEqual([
      { role: "user", text: "شحال اعل سالم؟" },
      { role: "assistant", text: "عليه 5000 أوقية" },
      { role: "user", text: "سجّل عليه دفعة بنصها" },
    ]);
    expect((tools as { name: string }[]).map((t) => t.name)).toEqual(["record_payment", "search_devices", "read_data", "read_lessons", "look_at_step"]);
    expect(host.textContent).toContain("عليه 5000 أوقية");
  });

  it("a failure is said plainly", async () => {
    ask.mockResolvedValueOnce({ ok: false, message: "مفتاح Claude غير صحيح" });
    await say("مرحبا");
    expect(host.textContent).toContain("⚠️ مفتاح Claude غير صحيح");
  });
});
