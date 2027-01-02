/**
 * 🎓 Runs at the start of the main frame of a device's browser (AccountBrowserActivity, through androidx.webkit's
 * document-start script) and talks to LessonController.java through the `starnetLesson` bridge:
 *  - «🎓 علّمني خطوات» on: every press / box / list he uses becomes a step (lesson.ts) - its words only, never what he
 *    typed; each says whether the page shows a filled secret (then the app keeps no picture of it);
 *    a press into an empty box tells the app which box it is (`box`): the app asks him what goes there, and writes it (`put`);
 *  - «🧭 أرشدني»: a ring around the step's button, and a word to the app when he pressed it himself;
 *  - «🤖 افعلها»: the app asks for one step at a time (money steps only after he said yes in the app).
 * Payment frames (other origins) never run it: the main frame only.
 */
import { chooseStep, doStep, findStep, isStepTarget, pageHasSecret, putInBox, tapStep, typeStep, type LessonStep } from "./lesson";

interface Bridge {
  postMessage(message: string): void;
  onmessage: ((event: { data: string }) => void) | null;
}

interface Command {
  cmd?: "record" | "guide" | "do" | "put" | "clear";
  on?: boolean;
  step?: LessonStep;
  approved?: boolean;
  /** ✍️ what to write in the step's box */
  value?: string;
  /** the step after it, once this one was looked for and not found for a while */
  next?: LessonStep;
}

(() => {
  const w = window as unknown as { starnetLesson?: Bridge; __starnetLessonOn?: boolean };
  const bridge = w.starnetLesson;
  if (!bridge || w.__starnetLessonOn || window.top !== window) return;
  w.__starnetLessonOn = true;
  if (location.protocol !== "https:") return;

  const post = (message: object) => bridge.postMessage(JSON.stringify(message));
  let recording = false;
  let guided: LessonStep | null = null;
  let last = "";
  let lastAt = 0;

  const record = (step: LessonStep | null) => {
    if (!recording || !step) return;
    const key = `${step.kind}|${step.label}|${step.option ?? ""}`;
    const now = Date.now();
    if (key === last && now - lastAt < 800) return; // a <label> and its box report the same press
    last = key;
    lastAt = now;
    post({ t: "step", step, secret: pageHasSecret(document) });
  };

  // 💍 the guide's ring around the step's button / box
  let ring: HTMLDivElement | null = null;
  let ringTimer: number | undefined;
  const clearRing = () => {
    if (ringTimer) window.clearInterval(ringTimer);
    ringTimer = undefined;
    ring?.remove();
    ring = null;
  };
  const drawRing = () => {
    if (!guided) return clearRing();
    const el = findStep(document, guided);
    if (!el) {
      if (ring) ring.style.display = "none";
      return;
    }
    if (!ring) {
      ring = document.createElement("div");
      ring.setAttribute("aria-hidden", "true");
      ring.style.cssText =
        "position:fixed;z-index:2147483647;pointer-events:none;border:4px solid #f59e0b;border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.25);transition:all .2s";
      document.documentElement.appendChild(ring);
      el.scrollIntoView?.({ block: "center" });
    }
    const r = el.getBoundingClientRect();
    ring.style.display = "block";
    ring.style.left = `${r.left - 6}px`;
    ring.style.top = `${r.top - 6}px`;
    ring.style.width = `${r.width + 12}px`;
    ring.style.height = `${r.height + 12}px`;
  };

  const onDone = (target: Element) => {
    if (guided && isStepTarget(target, guided, document)) {
      guided = null;
      clearRing();
      post({ t: "guided" });
    }
  };

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target as Element | null;
      if (!target || !event.isTrusted) return;
      // ⚡ nothing is read from the page unless he is recording or being guided (his «بطيء جدًا», Dec 30 2026)
      if (recording) {
        const step = tapStep(target, window);
        const box = target.closest("input, textarea");
        const typed = !step && box ? typeStep(box, window) : null;
        if (step) record(step);
        else if (typed) post({ t: "box", step: typed, secret: pageHasSecret(document), filled: Boolean((box as HTMLInputElement).value) });
      }
      if (guided?.kind === "tap") onDone(target);
    },
    true,
  );
  document.addEventListener(
    "change",
    (event) => {
      const target = event.target as Element | null;
      if (!target || !event.isTrusted) return;
      if (recording) record(target instanceof HTMLSelectElement ? chooseStep(target, window) : typeStep(target, window));
      if (guided && guided.kind !== "tap") onDone(target);
    },
    true,
  );

  bridge.onmessage = (event) => {
    let command: Command;
    try {
      command = JSON.parse(event.data) as Command;
    } catch {
      return;
    }
    if (command.cmd === "record") recording = Boolean(command.on);
    else if (command.cmd === "clear") {
      guided = null;
      clearRing();
    } else if (command.cmd === "guide" && command.step) {
      guided = command.step;
      clearRing();
      drawRing();
      ringTimer = window.setInterval(drawRing, 400);
    } else if (command.cmd === "do" && command.step) {
      post({ t: "did", result: doStep(document, command.step, { approved: Boolean(command.approved), value: command.value, next: command.next }) });
    } else if (command.cmd === "put" && command.step) {
      const box = findStep(document, command.step);
      post({ t: "put", ok: Boolean(box && putInBox(box, command.value ?? "")) });
    }
  };

  post({ t: "hello" });
})();
