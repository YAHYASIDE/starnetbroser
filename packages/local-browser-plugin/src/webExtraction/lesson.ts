/**
 * 🎓 «علّمني خطوات» (his Dec 29 2026 ask: «يرى الشاشة… وأفعل الخطوات فيحفظها» - e.g. making a Starlink account and its
 * subscription): what a step IS, read from the page he is on in a device's browser. A step is the button / link / option
 * he pressed (its words, never its position alone) or the box he typed in (its name - NEVER what he typed). Later the same
 * step is found again on the page by its words, to guide him («🧭 أرشدني») or to press it («🤖 افعلها»). Pure DOM; the page
 * glue is lessonScript.ts and the app side LessonController.java.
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

const CLICKABLE = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"], summary, label';
const TYPABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="hidden"]), textarea';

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
  const aria = el.getAttribute("aria-label");
  if (aria && clean(aria)) return clean(aria);
  const text = clean((el as HTMLElement).innerText ?? el.textContent);
  if (text) return text;
  const input = el as HTMLInputElement;
  return clean(input.value && (input.type === "submit" || input.type === "button") ? input.value : el.getAttribute("title") ?? el.getAttribute("alt") ?? "");
}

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
    "خانة"
  );
}

export function fieldKind(el: Element): LessonField {
  const input = el as HTMLInputElement;
  const type = (input.type || "").toLowerCase();
  const hints = `${el.getAttribute("autocomplete") ?? ""} ${el.getAttribute("name") ?? ""} ${el.getAttribute("id") ?? ""} ${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("aria-label") ?? ""}`.toLowerCase();
  if (type === "password" || /password|passwd|pass\b|كلمة السر|كلمة المرور/.test(hints)) return "password";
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
  if (target.closest(TYPABLE) || target.closest("select")) return null;
  const el = target.closest(CLICKABLE);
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

/** The element of a step on the page now: same words (and role), the nearest to where it was; null when it isn't there yet. */
export function findStep(doc: Document, step: LessonStep): Element | null {
  const win = doc.defaultView ?? window;
  const want = normalizeLabel(step.label);
  const candidates: Element[] =
    step.kind === "tap"
      ? Array.from(doc.querySelectorAll(CLICKABLE)).filter((el) => normalizeLabel(wordsOf(el)) === want)
      : step.kind === "type"
        ? Array.from(doc.querySelectorAll(TYPABLE)).filter((el) => normalizeLabel(boxLabel(el, doc)) === want)
        : Array.from(doc.querySelectorAll("select")).filter((el) => normalizeLabel(boxLabel(el, doc)) === want);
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

/** «🤖 افعلها» for one step: press it / pick the option. Never types, never presses a money step (the app asks him first and
 * then calls with `approved`). Returns what happened. */
export function doStep(doc: Document, step: LessonStep, approved = false): "done" | "missing" | "yours" | "ask" {
  if (step.kind === "type") return "yours";
  if (step.money && !approved) return "ask";
  const el = findStep(doc, step);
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
  (el as HTMLElement).scrollIntoView?.({ block: "center" });
  (el as HTMLElement).click();
  return "done";
}

/** Whether a press / a box he used is this step (to move the guide on). */
export function isStepTarget(target: Element, step: LessonStep, doc: Document): boolean {
  const el = findStep(doc, step);
  return !!el && (el === target || el.contains(target));
}
