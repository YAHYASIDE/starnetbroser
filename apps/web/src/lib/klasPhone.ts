/**
 * 📱 «كلاص» over any app of the phone (his Dec 30 2026 «الهاتف كله أولًا»): the hidden page's side of FloatingAssistantService.phone - it takes the
 * job he gave on the button, sees the app in front as numbered lines, and acts one thing at a time. What it may never see or press, and what waits
 * for his «نعم», is held by the phone itself (PhoneEyes / PhoneHands), whatever is asked from here.
 */

import type { AssistantTool } from "./claudeClient";
import { noteSeenIn } from "./klasSeen";

export interface PhoneAnswer {
  said?: string;
  stopped?: boolean;
  app?: string;
  label?: string;
  lines?: string[];
  hid?: boolean;
  jpeg?: string;
  /** do: "task" */
  id?: string;
  text?: string;
  undo?: string;
  /** do: "ask" */
  yes?: boolean;
  /** do: "task" - 💬 «رد عليه», and the device whose Starlink browser is in front */
  reply?: boolean;
  device?: string;
  /** do: "choose" - what he tapped or wrote; absent = nothing */
  chose?: string;
  /** do: "press" - this reply went out */
  sent?: string;
}
export type Phone = (ask: Record<string, unknown>) => Promise<PhoneAnswer>;

interface Bridge {
  klasPhone?(arg: string, ticket: number): void;
}
const bridge = (): Bridge | null => (typeof window === "undefined" ? null : ((window as unknown as { StarnetLinkBg?: Bridge }).StarnetLinkBg ?? null));
/** A question may wait five minutes for him. */
const ANSWER_MS = 360_000;
let ticket = 0;
const waiting = new Map<number, (a: PhoneAnswer) => void>();

export const phoneHere = (): boolean => typeof bridge()?.klasPhone === "function";

export const askPhone: Phone = (ask) => {
  (window as unknown as { __starnetKlas?: (t: number, text: string) => void }).__starnetKlas ??= (t, text) => {
    let answer: PhoneAnswer = {};
    try {
      answer = JSON.parse(text) as PhoneAnswer;
    } catch {
      // said below as «no answer»
    }
    waiting.get(t)?.(answer);
  };
  const mine = ++ticket;
  return new Promise((resolve) => {
    const end = (a: PhoneAnswer) => {
      window.clearTimeout(timer);
      waiting.delete(mine);
      resolve(a);
    };
    const timer = window.setTimeout(() => end({ said: "لم يجب الهاتف." }), ANSWER_MS);
    waiting.set(mine, end);
    try {
      bridge()!.klasPhone!(JSON.stringify(ask), mine);
    } catch {
      end({ said: "لم يجب الهاتف." });
    }
  });
};

/** A long screen goes in parts: every step carries one. */
const PART = 5000;

export function screenText(a: PhoneAnswer, want: { find?: string; part?: number } = {}): string {
  const said = (a.said ?? "").trim();
  if (!a.lines) return said || "لا جواب.";
  let lines = a.lines;
  const find = want.find?.trim().toLowerCase();
  if (find) lines = lines.filter((l) => l.toLowerCase().includes(find));
  const parts: string[][] = [[]];
  let size = 0;
  for (const l of lines) {
    if (size + l.length > PART && size > 0) {
      parts.push([]);
      size = 0;
    }
    parts[parts.length - 1]!.push(l);
    size += l.length + 1;
  }
  const n = Math.min(Math.max(1, want.part ?? 1), parts.length);
  const body = parts[n - 1]!.join("\n") || (find ? `لا سطر فيه «${want.find}».` : "شاشة بلا كلمات - ربما صورة أو ما زالت تُفتح.");
  noteSeenIn(body);
  return [
    said,
    `<screen app="${a.label || a.app || "?"}">`,
    body,
    "</screen>",
    parts.length > 1 ? `(الجزء ${n} من ${parts.length}: phone_look part=${n < parts.length ? n + 1 : 1})` : "",
    a.hid ? "(أُخفي منها رمز أو رقم بطاقة: يعمله هو بنفسه)" : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function phoneTools(phone: Phone): AssistantTool[] {
  // one act at a time, even when several are asked for together
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(act: () => Promise<T>): Promise<T> => {
    const now = last.then(act);
    last = now.catch(() => undefined);
    return now;
  };
  const act = (ask: Record<string, unknown>, want: { find?: string; part?: number } = {}) => inTurn(async () => screenText(await phone(ask), want));
  const n = (v: unknown) => Math.trunc(Number(v)) || 0;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return [
    {
      name: "phone_look",
      description: "The app in front on his phone now: its words, and every button and box with its number. find = only the lines holding these words; part = the next part of a long screen.",
      schema: { type: "object", properties: { find: { type: "string" }, part: { type: "number" } } },
      run: (input) => act({ do: "look" }, { find: s(input.find), part: n(input.part) || 1 }),
    },
    {
      name: "phone_press",
      description: "Presses the thing with this number (hold = a long press), and returns the screen after it. Sending, deleting and buying ask him first by themselves.",
      schema: { type: "object", properties: { number: { type: "number" }, hold: { type: "boolean" } }, required: ["number"] },
      run: (input) => act({ do: "press", n: n(input.number), hold: input.hold === true }),
    },
    {
      name: "phone_write",
      description: "Writes text in the box with this number (replacing what is in it). enter = then the keyboard's own search/done key. It sends nothing by itself.",
      schema: { type: "object", properties: { number: { type: "number" }, text: { type: "string" }, enter: { type: "boolean" } }, required: ["number", "text"] },
      run: (input) => act({ do: "write", n: n(input.number), text: s(input.text), enter: input.enter === true }),
    },
    {
      name: "phone_scroll",
      description: "Moves the list down (or up) by about a screen. number = which list, when there are several.",
      schema: { type: "object", properties: { way: { type: "string", description: "down or up" }, number: { type: "number" } } },
      run: (input) => act({ do: "scroll", way: s(input.way) === "up" ? "up" : "down", n: n(input.number) }),
    },
    {
      name: "phone_go",
      description: "where = back, home, or recents (the open apps).",
      schema: { type: "object", properties: { where: { type: "string" } }, required: ["where"] },
      run: (input) => act({ do: "go", where: s(input.where) }),
    },
    {
      name: "phone_open",
      description: "Opens an app of the phone by the name under its icon (or its package).",
      schema: { type: "object", properties: { app: { type: "string" } }, required: ["app"] },
      run: (input) => act({ do: "open", app: s(input.app) }),
    },
    {
      name: "phone_photo",
      description: "A picture of the screen, for what is not written as text (a photo, a map, a page with no words). Not in banks' apps.",
      schema: { type: "object", properties: {} },
      run: () =>
        inTurn(async () => {
          const a = await phone({ do: "photo" });
          return a.jpeg ? { caption: a.said ?? "صورة الشاشة", jpegBase64: a.jpeg } : (a.said ?? "تعذّرت الصورة.");
        }),
    },
  ];
}
