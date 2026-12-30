// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// «كلاص» as one free conversation: every message goes to the model with the conversation so far and all the tools.
const ask = vi.fn();
vi.mock("@/lib/claudeClient", () => ({ askAssistant: (...a: unknown[]) => ask(...a), askClaudeJson: vi.fn(), hasClaudeKey: () => true }));
vi.mock("@/lib/klasTools", () => ({ askForMany: (tools: unknown) => tools, klasTools: () => [{ name: "record_payment" }, { name: "search_devices" }] }));
vi.mock("@/lib/klasData", () => ({ klasDataTool: () => ({ name: "read_data" }), withoutSecrets: (v: unknown) => v }));
vi.mock("@/lib/klasLessons", () => ({ klasLessonTools: () => [{ name: "read_lessons" }, { name: "look_at_step" }] }));
let route = "/clients";
const push = vi.fn();
const reload = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => route }));
vi.mock("@/lib/klasKnowledge", () => ({ klasSystem: () => "SYSTEM", withScreen: (w: string, p: string) => `${w} | ${p}` }));
vi.mock("@/lib/klasPage", async () => await import("../lib/klasPage"));
vi.mock("@/lib/klasHands", async () => await import("../lib/klasHands"));
vi.mock("@/lib/klasWatch", async () => await import("../lib/klasWatch"));
vi.mock("@/lib/klasMemory", async () => await import("../lib/klasMemory"));
vi.mock("./TicketWriter", () => ({ TicketWriter: () => null }));
vi.mock("@/lib/klasLog", () => ({ loadKlasLog: () => [], undoKlasAction: () => false }));
vi.mock("@/lib/eveningSummary", () => ({ localDay: () => "2026-12-29" }));
vi.mock("@/lib/localBrowser", () => ({ isRunningInAndroidApp: () => false, listenVoice: vi.fn(), stopVoice: vi.fn(), voiceOnDevice: async () => false, listLessons: async () => [], lessonPicture: async () => null }));
vi.mock("@/lib/voiceCommands", async () => await import("../lib/voiceCommands"));
vi.mock("@/lib/dataReload", () => ({ requestDataReload: reload }));

Element.prototype.scrollTo = () => {};
const { AssistantChat } = await import("./AssistantChat");

const page = document.createElement("main");
let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  window.localStorage.clear();
  page.innerHTML = `<p>عليه 5000</p><button>إضافة زبون</button><button>🗑 حذف</button>`;
  document.body.appendChild(page);
  ask.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(AssistantChat, { onClose: () => {} })));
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
    expect(system).toBe("SYSTEM");
    // the live page goes with his last message only: its words and its buttons, not «كلاص» itself
    const last = (history as { text: string }[])[2]!.text;
    expect(last).toMatch(/^سجّل عليه دفعة بنصها \| صفحة \/clients/);
    expect(last).toContain("عليه 5000");
    expect(last).toMatch(/\[\d+\] زر «إضافة زبون»/);
    expect(last).not.toContain("كلّم كلاص");
    expect((history as unknown[]).slice(0, 2)).toEqual([
      { role: "user", text: "شحال اعل سالم؟" },
      { role: "assistant", text: "عليه 5000 أوقية" },
    ]);
    expect((tools as { name: string }[]).map((t) => t.name)).toEqual(["look_at_screen", "press", "fill", "go_to", "record_payment", "search_devices", "read_data", "read_lessons", "look_at_step"]);
    expect(host.textContent).toContain("عليه 5000 أوقية");
  });

  it("a failure is said plainly", async () => {
    ask.mockResolvedValueOnce({ ok: false, message: "مفتاح Claude غير صحيح" });
    await say("مرحبا");
    expect(host.textContent).toContain("⚠️ مفتاح Claude غير صحيح");
  });

  const until = async (done: () => boolean) => {
    for (let i = 0; i < 80 && !done(); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(done()).toBe(true);
  };
  const button = (words: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.includes(words) || b.ariaLabel === words)!;

  it("presses the page by itself while folded to a line, asks before deleting, and tells what it pressed", { timeout: 15000 }, async () => {
    let gone = 0;
    let added = 0;
    page.querySelectorAll("button")[0]!.onclick = () => added++;
    page.querySelectorAll("button")[1]!.onclick = () => gone++;
    ask.mockImplementationOnce(async (_s: string, history: { text: string }[], tools: { name: string; run: (i: object) => Promise<string> }[]) => {
      const n = (name: string) => Number(history[0]!.text.match(new RegExp(`\\[(\\d+)\\] زر «${name}`))![1]);
      const press = tools.find((t) => t.name === "press")!;
      await press.run({ number: n("إضافة") });
      const said = await press.run({ number: n("🗑") });
      return { ok: true, value: said.includes("قال لا") ? "لم أحذف" : "حذفت" };
    });
    await say("أضف ثم احذف");
    await until(() => host.querySelector('[role="alertdialog"]') !== null);
    expect(host.querySelector(".is-folded")).not.toBeNull();
    expect(added).toBe(1);
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "لا")!.click());
    await until(() => host.textContent!.includes("لم أحذف"));
    expect(gone).toBe(0);
    expect(host.textContent).toContain("ما ضغطه (1)");
  });

  it("«شاهدني»: his presses become a job it knows, and it shows in 🧠", async () => {
    await act(async () => button("شاهدني").click());
    await act(async () => page.querySelector("button")!.click());
    await act(async () => button("انتهيت").click());
    await act(async () => {
      const box = host.querySelector<HTMLInputElement>('input[aria-label="اسم العمل"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "إضافة زبون");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("احفظه").click());
    expect(JSON.parse(window.localStorage.getItem("starnet.klasWays")!)).toMatchObject([{ task: "إضافة زبون", shown: true, steps: ["📄 /clients", "👆 إضافة زبون"] }]);
    await act(async () => button("ما تعلّمه كلاص").click());
    expect(host.textContent).toContain("⭐");
  });
});
