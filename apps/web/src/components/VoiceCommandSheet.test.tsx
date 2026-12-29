// @vitest-environment jsdom
/**
 * 🎙️ Regression (Dec 28 2026): after a preview, «✏️ عدّل» and a quick paste, pressing «اعرض الأمر» again within 450 ms was
 * swallowed by the app-wide repeat-tap guard (lib/tapGuard.ts) - the new command was silently lost. The real guard is
 * installed here and every step runs back to back, no artificial waits. Fake commands only; no phone, no network.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installTapGuard } from "../lib/tapGuard";
import { HOME_ACTION_EVENT } from "../lib/homeActions";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }));
// Not on a phone: no microphone, nothing to stop - the typed command is the way.
vi.mock("@/lib/localBrowser", () => ({
  isRunningInAndroidApp: () => false,
  listenVoice: async () => ({ error: "not-android" }),
  stopVoice: async () => {},
  voiceOnDevice: async () => false,
  openAppDetails: async () => {},
}));
vi.mock("@/lib/homeActions", async () => await import("../lib/homeActions"));
vi.mock("@/lib/voiceCommands", async () => await import("../lib/voiceCommands"));
vi.mock("@/lib/assistantRecipes", async () => await import("../lib/assistantRecipes"));
vi.mock("@/components/RecipeConfirm", () => ({ RecipeConfirm: () => null }));
vi.mock("@/lib/voiceLearning", async () => await import("../lib/voiceLearning"));
// The in-sheet views read the phone's records; here a marker is enough to see which one opened.
vi.mock("@/components/AssistantViews", () => ({
  AssistantCodesView: () => createElement("div", { "data-view": "codes" }),
  AssistantReportView: () => createElement("div", { "data-view": "report" }),
  AssistantAnswerView: ({ intent }: { intent: { kind: string } }) => createElement("div", { "data-answer": intent.kind }),
}));
vi.mock("@/lib/assistantIntents", async () => await import("../lib/assistantIntents"));
// «كلاص»: no Claude key in these tests unless one says so; its panel is a marker carrying the command
let claudeKey = false;
vi.mock("@/lib/claudeClient", () => ({ hasClaudeKey: () => claudeKey }));
vi.mock("@/lib/klasMemory", async () => await import("../lib/klasMemory"));
vi.mock("@/components/AssistantChat", () => ({ AssistantChat: () => createElement("div", { "data-chat": "klas" }) }));
vi.mock("@/components/ClaudeSection", () => ({ ClaudeSection: () => createElement("div", { "data-key-form": "" }) }));
vi.mock("@/components/KlasPanel", () => ({
  KlasPanel: ({ text }: { text: string }) => createElement("div", { "data-klas": text }),
  KlasMemoryList: () => null,
}));

const { VoiceCommandSheet } = await import("./VoiceCommandSheet");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let removeGuard: () => void;
let homeActions: string[];
const onHomeAction = (e: Event) => homeActions.push(String((e as CustomEvent).detail));

beforeEach(async () => {
  push.mockClear();
  window.localStorage.clear();
  claudeKey = false;
  homeActions = [];
  window.addEventListener(HOME_ACTION_EVENT, onHomeAction);
  removeGuard = installTapGuard(window);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(VoiceCommandSheet, { onClose: () => {} })));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  removeGuard();
  window.removeEventListener(HOME_ACTION_EVENT, onHomeAction);
});

const input = () => host.querySelector<HTMLInputElement>('input[aria-label="اكتب الأمر"]')!;
const button = (text: string) => {
  const found = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  if (!found) throw new Error(`no button «${text}»`);
  return found;
};
const preview = () => host.querySelector('[aria-label="معاينة الأمر"]')?.textContent ?? null;

/** Puts text in the box the way a paste or the keyboard does: the native value, then an input event (React's onChange). */
async function enter(text: string) {
  await act(async () => {
    const box = input();
    box.dispatchEvent(new Event("paste", { bubbles: true }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const tap = async (text: string) => act(async () => button(text).click());
/** Enter in the box: a browser submits through a click on the form's submit button - the click the guard sees. */
const pressEnter = async () =>
  act(async () => {
    const form = input().form!;
    form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  });

describe("VoiceCommandSheet: «✏️ عدّل» then a quick new command", () => {
  it("a guessed command (a slip) shows its preview at once, and runs nothing before «✅ نفّذ»", async () => {
    await enter("الزباين");
    await tap("اعرض الأمر");
    expect(preview()).toContain("سأفتح صفحة «الزبائن»");

    await tap("عدّل");
    expect(preview()).toBeNull();
    expect(input().value).toBe("الزباين");

    await enter("المخزم");
    await tap("اعرض الأمر"); // back to back with the first tap: a repeat in the guard's eyes
    expect(preview()).toContain("سأفتح صفحة «المخزن»");
    expect(push).not.toHaveBeenCalled();
    expect(homeActions).toEqual([]);

    await tap("نفّذ");
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/store");
  });

  it("the same with Enter pressed quickly", async () => {
    await enter("المخزم");
    await pressEnter();
    expect(preview()).toContain("«المخزن»");
    await tap("عدّل");
    await enter("الزباين");
    await pressEnter();
    expect(preview()).toContain("«الزبائن»");
    expect(push).not.toHaveBeenCalled();
  });

  it("a page or sheet he names runs at once (his «ينفذه بدون أي شيء»)", async () => {
    await enter("مزامنة الآن");
    await tap("اعرض الأمر");
    expect(preview()).toBeNull();
    expect(homeActions).toEqual(["sync"]);
    expect(push).not.toHaveBeenCalled();
  });

  it("«✅ نفّذ» keeps the repeat-tap guard: a double tap runs once", async () => {
    await enter("المخزم");
    await tap("اعرض الأمر");
    const execute = button("نفّذ");
    await act(async () => {
      execute.click();
      execute.click();
    });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/store");
  });
});

describe("VoiceCommandSheet phase 2: learns on the phone, shows codes and the report inside", () => {
  const ask = () => host.querySelector('[aria-label="ماذا تقصد"]');

  it("an unknown command asks «ماذا تقصد؟»; the pick is a preview and is learned only after «✅ نفّذ»", async () => {
    await enter("اللوحة الكبيرة");
    await tap("اعرض الأمر");
    expect(ask()?.textContent).toContain("ماذا تقصد؟");
    expect(push).not.toHaveBeenCalled();

    await act(async () => {
      const select = host.querySelector<HTMLSelectElement>('select[aria-label="اختر المكان"]')!;
      select.value = "/reports";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(preview()).toContain("سأفتح صفحة «التقارير»");
    expect(window.localStorage.getItem("starnet.assistantLearned")).toBeNull(); // not before «✅ نفّذ»

    await tap("نفّذ");
    expect(push).toHaveBeenCalledWith("/reports");
    expect(JSON.parse(window.localStorage.getItem("starnet.assistantLearned")!)).toEqual({ "اللوحه الكبيره": "/reports" });
  });

  it("next time the taught words are understood at once, and «انسَ» forgets them", async () => {
    window.localStorage.setItem("starnet.assistantLearned", JSON.stringify({ "اللوحه الكبيره": "/reports" }));
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => root.render(createElement(VoiceCommandSheet, { onClose: () => {} })));

    await enter("اللوحة الكبيرة");
    await tap("اعرض الأمر");
    expect(push).toHaveBeenCalledWith("/reports");

    await tap("ما تعلّمته");
    await tap("انسَ");
    expect(JSON.parse(window.localStorage.getItem("starnet.assistantLearned")!)).toEqual({});
  });

  it("«آخر كود» and «تقرير اليوم» open inside the sheet at once, without leaving it", async () => {
    await enter("آخر كود");
    await tap("اعرض الأمر");
    expect(host.querySelector('[data-view="codes"]')).not.toBeNull();

    await enter("تقرير اليوم");
    await tap("اعرض الأمر");
    expect(host.querySelector('[data-view="report"]')).not.toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("VoiceCommandSheet: «كلاص»", () => {
  it("with his Claude key, 🎙️ is one free conversation with the model - nothing fixed in between", async () => {
    expect(host.querySelector("[data-chat]")).toBeNull();
    expect(host.querySelector("[data-key-form]")).not.toBeNull(); // no key: the sheet asks for it on top
    claudeKey = true;
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => root.render(createElement(VoiceCommandSheet, { onClose: () => {} })));
    expect(host.querySelector("[data-chat]")).not.toBeNull();
    expect(input()).toBeNull();
  });

  it("without Claude: the payment is the filled form, an unknown command asks «ماذا تقصد؟»", async () => {
    await enter("دفعة 5000 من محمد");
    await tap("اعرض الأمر");
    expect(host.querySelector('[data-answer="payment"]')).not.toBeNull();
    expect(host.querySelector("[data-klas]")).toBeNull();
  });

  it("without Claude: an order («اكتب…») still goes to «كلاص», which says to set the key", async () => {
    await enter("اكتب لسالم أن اشتراكه ينتهي غدا");
    await tap("اعرض الأمر");
    expect(host.querySelector("[data-klas]")).not.toBeNull();
  });

  it("a command it learned runs through «كلاص» even without Claude", async () => {
    window.localStorage.setItem("starnet.klasSkills", JSON.stringify([{ template: "شغل {1}", calls: [{ tool: "records_question", args: { kind: "find", name: "{1}" } }], learnedAt: "", uses: 0 }]));
    await enter("شغل سالم");
    await tap("اعرض الأمر");
    expect(host.querySelector("[data-klas]")?.getAttribute("data-klas")).toBe("شغل سالم");
  });
});

describe("VoiceCommandSheet: questions are answered in the sheet, pages still preview", () => {
  it("«كم على محمد» shows an answer at once (reading only); «افتح الزبائن» opens at once", async () => {
    await enter("كم على محمد");
    await tap("اعرض الأمر");
    expect(host.querySelector('[data-answer="owe"]')).not.toBeNull();
    expect(push).not.toHaveBeenCalled();

    await enter("افتح الزبائن");
    await tap("اعرض الأمر");
    expect(push).toHaveBeenCalledWith("/clients");
  });
});
