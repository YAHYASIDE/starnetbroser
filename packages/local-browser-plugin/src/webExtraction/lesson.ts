/**
 * 🎓 «علّمني خطوات» (his Dec 29 2026 ask: «يرى الشاشة… وأفعل الخطوات فيحفظها» - e.g. making a Starlink account and its
 * subscription): what a step IS, read from the page he is on in a device's browser. A step is the button / link / option
 * he pressed (its words, never its position alone) or the box he typed in (its name - NEVER what he typed). Later the same
 * step is found again on the page by its words, to guide him («🧭 أرشدني») or to press it («🤖 افعلها»). Pure DOM; the page
 * glue is lessonScript.ts and the app side LessonController.java.
 * Jan 1 2027: «يفعل كل شيء وحده» - what goes in each box is his answer while teaching (`put`), so a run writes the new account's own values.
 */

export type LessonField = "password" | "card" | "code" | "email" | "phone" | "text";

export interface LessonStep {
  kind: "tap" | "type" | "choose";
  /** The words on it (button text, aria-label, the box's label / placeholder), at most 80 letters. */
  label: string;
  /** "button", "link", "checkbox", "option", "input"… - helps tell two «Next» apart. */
  role: string;
  /** A box's kind; password / card / code are never typed for him and never pictured. */
  field?: LessonField;
  /** For «choose»: the option he picked (a country, a plan…). */
  option?: string;
  /** The page's path when he did it (no query, no names). */
  page: string;
  /** Where it was, as a share of the screen (0-1) - only to tell apart two that share their words. */
  x: number;
  y: number;
  /** What goes in this box / is picked here each time he runs it (his answer while teaching, LessonText.java `PUTS`): "first", "kit", "fixed"…;
   * "hand" = he does this step himself every time. */
  put?: string;
  /** Money or a commitment («Pay», «Subscribe», «Place order»…): asked every time before it is pressed. */
  money: boolean;
}

/** Words of a press that commits money or a subscription - the same idea as the recipes' MONEY_WORDS (assistantRecipes.ts). */
export const LESSON_MONEY_WORDS = [
  "دفع", "ادفع", "تحويل", "إرسال", "ارسال", "تأكيد", "تاكيد", "موافق", "شراء", "اشتر", "اشترك", "طلب", "سحب",
  "pay", "confirm", "submit", "send", "purchase", "buy", "order", "subscribe", "checkout", "place order", "activate", "transfer", "withdraw",
];

export function isMoneyWords(label: string): boolean {
  const lower = label.toLowerCase();
  return LESSON_MONEY_WORDS.some((word) => lower.includes(word));
}

const CLICKABLE = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"], [role="combobox"], [aria-haspopup]:not([aria-haspopup="false"]), summary, label';
const TYPABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="hidden"]), textarea';

/** A box that opens a list (a country, a plan): a press on it is a step of its own, unlike a press into a box he types in. */
const OPENER = '[role="combobox"], [aria-haspopup]:not([aria-haspopup="false"])';

function clean(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function normalizeLabel(text: string): string {
  return clean(text)
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .trim();
}

/** The words of an element as he sees them. */
function wordsOf(el: Element): string {
  // a list shows what is picked now: its name is what stays the same
  if (el.matches(OPENER)) {
    const name = boxLabel(el);
    if (name !== NO_NAME) return name;
  }
  const aria = el.getAttribute("aria-label");
  if (aria && clean(aria)) return clean(aria);
  const text = clean((el as HTMLElement).innerText ?? el.textContent);
  if (text) return text;
  const input = el as HTMLInputElement;
  return clean(input.value && (input.type === "submit" || input.type === "button") ? input.value : el.getAttribute("title") ?? el.getAttribute("alt") ?? "");
}

const NO_NAME = "خانة";

/** A box's name: its <label>, aria-label, placeholder or name - never its value. */
export function boxLabel(el: Element, doc: Document = el.ownerDocument): string {
  const id = el.getAttribute("id");
  const forLabel = id ? Array.from(doc.querySelectorAll("label")).find((l) => l.htmlFor === id) ?? null : null;
  const wrapping = el.closest("label");
  const labelledBy = el.getAttribute("aria-labelledby");
  const byRef = labelledBy ? doc.getElementById(labelledBy.split(" ")[0]!) : null;
  const wrappingText = wrapping ? clean((wrapping.textContent ?? "").replace((el as HTMLInputElement).value ?? "", "")) : "";
  return (
    clean(el.getAttribute("aria-label")) ||
    clean(forLabel?.textContent) ||
    clean(byRef?.textContent) ||
    wrappingText ||
    clean(el.getAttribute("placeholder")) ||
    clean(el.getAttribute("name")) ||
    NO_NAME
  );
}

export function fieldKind(el: Element): LessonField {
  const input = el as HTMLInputElement;
  const type = (input.type || "").toLowerCase();
  const hints = `${el.getAttribute("autocomplete") ?? ""} ${el.getAttribute("name") ?? ""} ${el.getAttribute("id") ?? ""} ${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("aria-label") ?? ""}`.toLowerCase();
  if (type === "password" || /password|passwd|pass\b|كلمة السر|كلمة المرور/.test(hints)) return "password";
  if (/postal|zip|postcode|الرمز البريدي/.test(hints)) return "text";
  if (/cc-|card|cvc|cvv|expir|security code|البطاقة/.test(hints)) return "card";
  if (el.getAttribute("autocomplete") === "one-time-code" || /otp|verification|code|الرمز|كود/.test(hints)) return "code";
  if (type === "email" || /email|e-mail|البريد/.test(hints)) return "email";
  if (type === "tel" || /phone|mobile|tel\b|الهاتف|الجوال/.test(hints)) return "phone";
  return "text";
}

export const isSecretField = (field: LessonField | undefined) => field === "password" || field === "card" || field === "code";

function roleOf(el: Element): string {
  const role = el.getAttribute("role");
  if (role) return role;
  const tag = el.tagName.toLowerCase();
  if (tag === "a") return "link";
  if (tag === "input") return (el as HTMLInputElement).type || "input";
  return tag;
}

function position(el: Element, win: Window): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  const w = win.innerWidth || 1;
  const h = win.innerHeight || 1;
  const share = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
  return { x: share((r.left + r.width / 2) / w), y: share((r.top + r.height / 2) / h) };
}

/** The step a press on `target` is, or null (a press on nothing that can be pressed, or into a box - typing is its own step). */
export function tapStep(target: Element, win: Window): LessonStep | null {
  const box = target.closest(TYPABLE);
  if ((box && !box.matches(OPENER)) || target.closest("select")) return null;
  const el = box ?? target.closest(CLICKABLE);
  if (!el) return null;
  const label = wordsOf(el);
  if (!label) return null;
  return { kind: "tap", label, role: roleOf(el), page: win.location.pathname, ...position(el, win), money: isMoneyWords(label) };
}

/** The step typing into `box` is (when he leaves it) - its name only. */
export function typeStep(box: Element, win: Window): LessonStep | null {
  if (!box.matches(TYPABLE)) return null;
  const field = fieldKind(box);
  return { kind: "type", label: boxLabel(box), role: "input", field, page: win.location.pathname, ...position(box, win), money: false };
}

/** The step picking an option of a list is. */
export function chooseStep(select: HTMLSelectElement, win: Window): LessonStep | null {
  const option = clean(select.selectedOptions[0]?.textContent);
  if (!option) return null;
  return { kind: "choose", label: boxLabel(select), role: "select", option, page: win.location.pathname, ...position(select, win), money: false };
}

/** Whether the page shows a filled secret right now (a typed password, a card box) - its picture is never kept. */
export function pageHasSecret(doc: Document): boolean {
  for (const box of Array.from(doc.querySelectorAll<HTMLInputElement>(TYPABLE))) {
    if (box.value && isSecretField(fieldKind(box))) return true;
  }
  return Array.from(doc.querySelectorAll("iframe")).some((f) => /stripe|adyen|braintree|checkout|payment|card/i.test(`${f.getAttribute("src") ?? ""} ${f.getAttribute("name") ?? ""} ${f.getAttribute("title") ?? ""}`));
}

function visible(el: Element): boolean {
  if ((el as HTMLElement).hidden || el.closest("[hidden], [aria-hidden='true']")) return false;
  const style = (el.ownerDocument.defaultView ?? window).getComputedStyle(el as HTMLElement);
  return style.display !== "none" && style.visibility !== "hidden";
}

const withoutDigits = (words: string) => words.replace(/\p{N}+/gu, "").replace(/\s+/g, " ").trim();

/** The element of a step on the page now: same words (and role), the nearest to where it was; null when it isn't there yet. */
export function findStep(doc: Document, step: LessonStep): Element | null {
  const win = doc.defaultView ?? window;
  const named: [Element, string][] = Array.from(doc.querySelectorAll(step.kind === "tap" ? `${CLICKABLE}, ${OPENER}` : step.kind === "type" ? TYPABLE : "select")).map((el) => [
    el,
    normalizeLabel(step.kind === "tap" ? wordsOf(el) : boxLabel(el, doc)),
  ]);
  const want = normalizeLabel(step.label);
  let candidates = named.filter(([, words]) => words === want).map(([el]) => el);
  // a count or a price in the words changes from one day to the next («Cart (1)»)
  const bare = withoutDigits(want);
  if (candidates.length === 0 && bare !== want && bare.length >= 3) candidates = named.filter(([, words]) => withoutDigits(words) === bare).map(([el]) => el);
  const shown = candidates.filter(visible);
  const pool = shown.length > 0 ? shown : candidates;
  if (pool.length === 0) return null;
  const score = (el: Element) => {
    const p = position(el, win);
    const sameRole = roleOf(el) === step.role ? 0 : 1;
    return sameRole * 10 + Math.abs(p.x - step.x) + Math.abs(p.y - step.y);
  };
  return pool.slice().sort((a, b) => score(a) - score(b))[0]!;
}

/** ✍️ Writes in a box the way he does (React sites only hear the native setter + its events). False when it stayed empty. */
export function putInBox(el: Element, value: string): boolean {
  const box = el as HTMLInputElement | HTMLTextAreaElement;
  const win = el.ownerDocument.defaultView ?? window;
  const proto = box.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
  box.scrollIntoView?.({ block: "center" });
  box.focus();
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(box, value);
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.dispatchEvent(new Event("change", { bubbles: true }));
  box.blur();
  return box.value !== "";
}

/** A press; a list that opens (MUI, Radix) listens to the finger going down, not to the click. */
function press(el: HTMLElement): void {
  el.scrollIntoView?.({ block: "center" });
  if (el.matches(OPENER)) {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
      const Kind = type.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
      el.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, button: 0 }));
    }
    el.focus();
  }
  el.click();
}

export type StepResult = "done" | "missing" | "yours" | "ask" | "skip";

/** «🤖 افعلها» for one step: press it / pick the option / write `value` (from the new account, or the fixed words he gave). A card or a code is
 * never written, a box he keeps for himself («hand») neither; a money step only with `approved` (the app asks him first). A box that already
 * holds something is left as it is. `next`: the step after it - given once this one was not found for a while; when that one is on the page,
 * this one is not needed today («skip», e.g. a cookies notice). */
export function doStep(doc: Document, step: LessonStep, { approved = false, value = "", next }: { approved?: boolean; value?: string; next?: LessonStep } = {}): StepResult {
  const el = findStep(doc, step);
  if (!el && next && !step.money && findStep(doc, next)) return "skip";
  if (step.kind === "type") {
    if (step.field === "card" || step.field === "code") return "yours";
    if (!el) return value ? "missing" : "yours";
    if ((el as HTMLInputElement).value && step.field !== "password") return "done";
    return value && step.put !== "hand" && putInBox(el, value) ? "done" : "yours";
  }
  if (step.put === "hand") return "yours";
  if (step.money && !approved) return "ask";
  if (!el) return "missing";
  if (step.kind === "choose") {
    const select = el as HTMLSelectElement;
    const want = normalizeLabel(step.option ?? "");
    const option = Array.from(select.options).find((o) => normalizeLabel(o.textContent ?? "") === want);
    if (!option) return "missing";
    select.value = option.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return "done";
  }
  press(el as HTMLElement);
  return "done";
}

/** Whether a press / a box he used is this step (to move the guide on). */
export function isStepTarget(target: Element, step: LessonStep, doc: Document): boolean {
  // he picks another country each time: any choice of the list is the step done
  if (step.put === "hand" && step.kind === "tap" && step.role === "option") return !!target.closest('[role="option"]');
  const el = findStep(doc, step);
  return !!el && (el === target || el.contains(target));
}
