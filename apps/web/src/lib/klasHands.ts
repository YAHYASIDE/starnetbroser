/**
 * 👆 «كلاص»'s hands (his Dec 29 2026 «لا يمكن النقر على أي شيء»): it presses the buttons and fills the boxes of STAR NET's own pages, one
 * at a time, and sees the page after each. Pressing is by itself (his «كل شيء وحده تمامًا») EXCEPT what can't be taken back or spends real
 * money - deleting, unlinking, restoring, renewing or paying Starlink, sending to everyone: there it asks him with two buttons.
 */

import type { AssistantTool } from "./claudeClient";
import { controlName, isPrivatePage, isSecretBox, PageNumbers, pageWords } from "./klasPage";

const ASK_FIRST =
  /(?<![\u0621-\u064A])(?:ال|و)?(?:حذف|احذف|مسح|امسح|إزالة|أزل|إفراغ|تفريغ|تصفير|فصل|افصل|إلغاء (?:ال)?(?:ربط|اشتراك|خدمة|تفعيل)|استرجاع|استرجع|استعادة|استبدال|إيقاف|أوقف|جدد الآن|شراء|اشتر|ادفع الآن|(?:أرسل|ارسل|إرسال|راسل).*(?:للكل|للجميع|الكل|الجميع))|🗑|delete|remove|purchase|subscribe|pay now/i;

/** True when this button waits for his «نعم». */
export const asksFirst = (name: string): boolean => ASK_FIRST.test(name.replace(/[\u064B-\u0652]/g, ""));

export interface HandsHost {
  route(): string;
  /** Goes to a page of the app. */
  go(route: string): void;
  /** «نعم / لا» in his window. */
  confirm(question: string): Promise<boolean>;
  /** Said while it works, and kept under the answer. */
  onStep(words: string): void;
  /** The ring around what is about to be pressed. */
  point?(el: HTMLElement): Promise<void>;
  stopped?(): boolean;
}

/** Waits until the page stops changing (300 ms of quiet), 2.5 s at most. */
export function settle(doc: Document = document, quiet = 300, max = 2500): Promise<void> {
  return new Promise((done) => {
    let timer = window.setTimeout(finish, quiet);
    const limit = window.setTimeout(finish, max);
    const seen = new MutationObserver((changes) => {
      if (changes.every((c) => (c.target instanceof Element ? c.target : c.target.parentElement)?.closest("[data-klas]"))) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(finish, quiet);
    });
    seen.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true });
    function finish() {
      seen.disconnect();
      window.clearTimeout(timer);
      window.clearTimeout(limit);
      done();
    }
  });
}

/** Writes in a box the way the keyboard does, so the page's own code hears it. False: no such choice in the list. */
export function writeInBox(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, text: string): boolean {
  if (el instanceof HTMLSelectElement) {
    const want = text.trim();
    const options = [...el.options];
    const option = options.find((o) => o.text.trim() === want || o.value === want) ?? options.find((o) => want && o.text.includes(want));
    if (!option) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, option.value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  el.focus({ preventScroll: true });
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

export function klasHands(host: HandsHost, numbers = new PageNumbers()): AssistantTool[] {
  // one act at a time, even when several are asked for together
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = (act: () => Promise<string>) => (): Promise<string> => {
    const now = last.then(async () => (host.stopped?.() ? "أوقفك هو - لا تكمل." : act()));
    last = now.catch(() => undefined);
    return now;
  };
  const after = async (said: string) => {
    await settle();
    return `${said}\n\n${pageWords(host.route(), numbers)}`;
  };
  const find = (n: unknown): HTMLElement | string => {
    if (isPrivatePage(host.route())) return "هذه الصفحة يعملها هو بنفسه (رموز ومفاتيح).";
    return numbers.get(Number(n)) ?? `لا يوجد ${String(n)} على الصفحة الآن.\n\n${pageWords(host.route(), numbers)}`;
  };

  return [
    {
      name: "look_at_screen",
      description: "The STAR NET page he sees right now: its words, and every button and box with its number. find = only the lines holding these words; part = the next part of a long page.",
      schema: { type: "object", properties: { find: { type: "string" }, part: { type: "number" } } },
      run: (input) =>
        inTurn(async () => {
          await settle();
          return pageWords(host.route(), numbers, { find: typeof input.find === "string" ? input.find : "", part: typeof input.part === "number" ? input.part : 1 });
        })(),
    },
    {
      name: "press",
      description: "Presses a button, link, tab or checkbox of the page by its number, and returns the page after it. Deleting, unlinking, renewing or paying asks him first by itself.",
      schema: { type: "object", properties: { number: { type: "number" } }, required: ["number"] },
      run: (input) =>
        inTurn(async () => {
          const el = find(input.number);
          if (typeof el === "string") return el;
          const name = controlName(el) || "زر";
          if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return `«${name}» غير متاح الآن - ينقص شيء قبله.\n\n${pageWords(host.route(), numbers)}`;
          if (isSecretBox(el) || (el as HTMLInputElement).type === "file") return `«${name}» يعمله هو بنفسه.`;
          if (asksFirst(name) && !(await host.confirm(name))) return `قال لا - لم يُضغط «${name}». لا تعد المحاولة.`;
          if (!el.isConnected) return after(`«${name}» اختفى قبل الضغط.`);
          host.onStep(`👆 ${name}`);
          el.scrollIntoView?.({ block: "center" });
          await host.point?.(el);
          el.click();
          return after(`ضُغط «${name}». الصفحة الآن:`);
        })(),
    },
    {
      name: "fill",
      description: "Writes text in a box (replacing what is in it), or picks a choice of a list by its words, by its number; returns the page after it. It saves nothing until its save button is pressed. Dates: YYYY-MM-DD.",
      schema: { type: "object", properties: { number: { type: "number" }, text: { type: "string" } }, required: ["number", "text"] },
      run: (input) =>
        inTurn(async () => {
          const el = find(input.number);
          if (typeof el === "string") return el;
          const name = controlName(el) || "خانة";
          if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) || ["checkbox", "radio", "file", "button", "submit"].includes(el.type)) return `«${name}» ليست خانة كتابة.`;
          if (isSecretBox(el)) return `«${name}» خانة سرية - يملؤها هو.`;
          if (el.disabled || (el as HTMLInputElement).readOnly) return `«${name}» لا تقبل الكتابة الآن.`;
          el.scrollIntoView?.({ block: "center" });
          await host.point?.(el);
          if (!writeInBox(el, String(input.text ?? ""))) return `لا يوجد «${String(input.text)}» في قائمة «${name}».`;
          host.onStep(`✍️ ${name}`);
          return after(`كُتب في «${name}». الصفحة الآن:`);
        })(),
    },
    {
      name: "go_to",
      description: "Opens a page of the app now (a route like /clients, /clients?q=NAME, /store, /?q=DEVICE) and returns it.",
      schema: { type: "object", properties: { route: { type: "string" } }, required: ["route"] },
      run: (input) =>
        inTurn(async () => {
          const route = String(input.route ?? "").trim();
          if (!/^\/(?!\/)/.test(route)) return "مسار غير صحيح.";
          host.onStep(`📄 ${route.split("?")[0]}`);
          host.go(route);
          await new Promise((r) => window.setTimeout(r, 500));
          return after("الصفحة الآن:");
        })(),
    },
  ];
}
