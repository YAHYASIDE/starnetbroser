/**
 * 👁️ The page as «كلاص» sees it (his Dec 29 2026 «لا يستطيع حتى رؤية الشاشة»): the words on it in reading order, and every button and box
 * with a number, so it can say «press 12». Read from the LIVE page each time (never a copy taken when it was called). An open sheet hides
 * what is under it, as for him. His Dec 30 2026 choice «ومعها كلمات سر الأجهزة»: the settings page and the devices' passwords too. Never the codes page,
 * a card number, a login code, or the keys and PINs of the settings.
 */

import { noteSeen, noteSeenIn } from "./klasSeen";
import { withoutSecrets } from "./klasData";

export const PAGE_PART = 5000;
const PRIVATE_ROUTES = [/^\/mailboxes/, /^\/login/, /^\/pin/];
/** The settings hold his own keys and codes: every secret-looking box there is his. */
const onSettings = () => typeof window !== "undefined" && /^\/settings/.test(window.location.pathname);
export const isPrivatePage = (route: string) => PRIVATE_ROUTES.some((r) => r.test(route));

const CONTROL = "button, a[href], input, select, textarea, summary, [role=button], [role=tab], [role=option], [role=menuitem], [role=switch], [role=checkbox]";
const INLINE = new Set(["SPAN", "B", "STRONG", "BDI", "I", "EM", "SMALL", "U", "MARK", "CODE", "SUP", "SUB"]);
const SKIP = new Set(["SCRIPT", "STYLE", "SVG", "NOSCRIPT", "TEMPLATE", "NEXTJS-PORTAL", "CANVAS", "VIDEO", "IFRAME"]);
/** On any other page a password is a device's: allowed. */
const LOCKED_BOX = /رمز (?:ال)?(?:تحقق|دخول|أمان|امان)|الرقم السري|مفتاح|\bpin\b|otp|cvv|cvc|token|secret|رقم البطاقة|card/i;
const SECRET_BOX = /كلمة (?:ال)?(?:سر|مرور)|الرقم السري|رمز|كود|مفتاح|pass|pin|otp|cvv|cvc|token|secret|code|رقم البطاقة|card/i;

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** Words fit to leave the phone: keys, card numbers and what follows «كلمة المرور» / «رمز» / CVV are masked. */
export function safeWords(text: string, settings = onSettings()): string {
  const words = String(withoutSecrets(text)).replace(/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g, "••••");
  if (!settings) noteSeenIn(words);
  if (!settings) return words.replace(/((?:رمز (?:ال)?(?:تحقق|دخول|أمان|امان)|الرقم السري|رمزك|\bPIN|CVV|CVC|OTP|verification code)\s*(?:هو|is)?\s*[:：]?\s*)(?=[^\s\u0600-\u06FF«»[\]]*\d)[^\s«»[\]]+/giu, "$1•••");
  return words.replace(/((?:كلمة (?:ال)?(?:سر|مرور)|الرقم السري|رمز|كود|password|PIN|CVV|CVC)\s*[:：]?\s*)(?=[^\s\u0600-\u06FF«»[\]]*\d)[^\s«»[\]]+/giu, "$1•••");
}

function isShown(el: Element): boolean {
  if (el.hasAttribute("hidden") || (el as HTMLElement).inert) return false;
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  // a wrapper with no box of its own (the app's outer one is such) counts as hidden for the browser, but its content shows
  if (style.display === "contents") return true;
  const check = (el as Element & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
  return !check || check.call(el, { visibilityProperty: true });
}

const isBox = (el: Element): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);

export function boxName(el: Element): string {
  const labels = (el as HTMLInputElement).labels;
  const label = labels?.length ? clean([...labels].map((l) => [...l.childNodes].filter((n) => !(n instanceof Element && (n === el || n.contains(el)))).map((n) => n.textContent).join(" ")).join(" ")) : "";
  return clean(el.getAttribute("aria-label")) || label || clean(el.getAttribute("placeholder")) || clean(el.getAttribute("title")) || clean(el.getAttribute("name"));
}

export function isSecretBox(el: Element): boolean {
  if (onSettings() && (el as HTMLInputElement).type === "password") return true;
  return (onSettings() ? SECRET_BOX : LOCKED_BOX).test(`${boxName(el)} ${el.getAttribute("name") ?? ""} ${el.getAttribute("autocomplete") ?? ""}`);
}

/** What a button is called: its label, else its own words. */
export function controlName(el: Element): string {
  if (isBox(el)) return boxName(el);
  const words = clean((el as HTMLElement).innerText ?? el.textContent);
  const label = clean(el.getAttribute("aria-label")) || clean(el.getAttribute("title"));
  return (words && label && !words.includes(label) && words.length < 4 ? label : words || label).slice(0, 140);
}

/** Numbers stay with their button from one look to the next, so two presses decided from one look both hit what they meant. */
export class PageNumbers {
  private byEl = new WeakMap<Element, number>();
  private byN = new Map<number, WeakRef<Element>>();
  private next = 1;
  of(el: Element): number {
    const had = this.byEl.get(el);
    if (had) return had;
    const n = this.next++;
    this.byEl.set(el, n);
    this.byN.set(n, new WeakRef(el));
    return n;
  }
  get(n: number): HTMLElement | null {
    const el = this.byN.get(n)?.deref();
    return el?.isConnected && isShown(el) ? (el as HTMLElement) : null;
  }
}

function describe(el: Element, n: number): string {
  const off = (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true" ? " (غير متاح الآن)" : "";
  const name = controlName(el);
  if (isBox(el)) {
    if (isSecretBox(el)) return `[${n}] خانة سرية «${name}» - يملؤها هو`;
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) return `[${n}] ${el.checked ? "☑" : "☐"} «${name}»${off}`;
    if (el instanceof HTMLInputElement && el.type === "file") return `[${n}] اختيار ملف «${name}» - يختاره هو`;
    if (el instanceof HTMLSelectElement) return `[${n}] قائمة «${name}» = «${clean(el.selectedOptions[0]?.text)}» من: ${[...el.options].slice(0, 25).map((o) => clean(o.text)).join("، ")}${off}`;
    if (SECRET_BOX.test(name)) noteSeen(el.value);
    return `[${n}] خانة «${name}» = «${(el as HTMLInputElement).type === "password" ? (el.value ? "•••" : "") : clean(el.value).slice(0, 200)}»${off}`;
  }
  const on = el.getAttribute("aria-pressed") === "true" || el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-checked") === "true" ? " ✓" : "";
  return `[${n}] ${el.tagName === "A" ? "رابط" : "زر"} «${name || "بلا اسم"}»${on}${off}`;
}

/** The sheet or dialog on top, else the whole page. «كلاص» itself (data-klas) is never part of it. */
export function topLayer(doc: Document = document): Element {
  const open = [...doc.querySelectorAll('[aria-modal="true"], [role="dialog"]')].filter((d) => !d.closest("[data-klas]") && isShown(d));
  return open[open.length - 1] ?? doc.body;
}

export function readPage(numbers: PageNumbers, doc: Document = document): string[] {
  const lines: string[] = [];
  let run = "";
  const flush = () => {
    const words = clean(run);
    if (words) lines.push(words);
    run = "";
  };
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      run += node.textContent ?? "";
      return;
    }
    if (!(node instanceof Element)) return;
    if (SKIP.has(node.tagName.toUpperCase()) || node.hasAttribute("data-klas") || !isShown(node)) return;
    if (node.matches(CONTROL)) {
      if ((node as HTMLInputElement).type === "hidden") return;
      flush();
      const inner = !isBox(node) && node.querySelector(CONTROL) !== null;
      lines.push(describe(node, numbers.of(node)));
      if (inner) {
        node.querySelectorAll(CONTROL).forEach((c) => isShown(c) && lines.push(`  ${describe(c, numbers.of(c))}`));
      }
      return;
    }
    const block = !INLINE.has(node.tagName);
    if (block) flush();
    else run += " ";
    node.childNodes.forEach(walk);
    if (block) flush();
    else run += " ";
  };
  walk(topLayer(doc));
  flush();
  return lines;
}

/** What goes to «كلاص»: the page's lines (only those with `find`'s words, when asked), one part of them at a time. */
export function pageWords(route: string, numbers: PageNumbers, opts: { find?: string; part?: number } = {}, doc: Document = document): string {
  if (isPrivatePage(route)) return `صفحة ${route}: لا تراها (فيها رموز ومفاتيح). اطلب منه أن يعملها بنفسه.`;
  const words = clean(opts.find).split(" ").filter(Boolean);
  const all = readPage(numbers, doc).filter((l) => words.every((w) => l.includes(w)));
  const parts: string[] = [""];
  for (const l of all) {
    if (parts[parts.length - 1]!.length + l.length > PAGE_PART) parts.push("");
    parts[parts.length - 1] += `${l}\n`;
  }
  const part = Math.min(Math.max(1, Math.round(opts.part ?? 1)), parts.length);
  const sheet = topLayer(doc) === doc.body ? "" : " (نافذة مفتوحة فوقها)";
  const more = parts.length > 1 ? `\n(الجزء ${part} من ${parts.length} - اطلب part أو ابحث بـ find)` : "";
  return `صفحة ${route}${sheet}:\n${safeWords(parts[part - 1]!.trim()) || "لا شيء يطابق"}${more}`;
}
