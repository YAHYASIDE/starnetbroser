/**
 * 💳 When a device's page asks the app to show his cards. His Dec 26 2026 report: «كل زر أضغطه تظهر لي خانة
 * البطاقات لا تجعلها تظهر دائمًا إلا في خانة البطاقة: الاسم أو رقم البطاقة». It used to follow the FOCUS of any
 * field of the form: closing a dialog, coming back from another app or a button that moves the focus gives the
 * field its focus again, and the address / postal / id boxes counted too. Now only a real finger tap that lands
 * on an empty card-number or name-on-card box asks.
 */
import { cardFieldKind, type CardFieldKind } from "./cardFill";

/** A tap that opens the field by itself (a label or a wrapper that moves the focus) focuses it this soon after. */
const TAP_TO_FOCUS_MS = 800;
/** The label over / the padding around a box still counts as the box. */
const AROUND_PX = 28;
/** A box about an identity document is not the card's name, whatever its wording. */
const ID_BOX = /passport|identity|\bdni\b|الهوية|الجواز/i;

/** The boxes that show his cards: the card's number and the name on it - nothing else of the form. */
export function asksForCards(target: EventTarget | Element | null): CardFieldKind | null {
  const kind = cardFieldKind(target);
  if (kind !== "number" && kind !== "name") return null;
  const el = target as HTMLInputElement;
  if (el.tagName !== "INPUT" || el.disabled || el.readOnly) return null;
  // Something is typed there already: he is correcting it, not asking for a card.
  if (el.value.trim() !== "") return null;
  if (kind === "name" && ID_BOX.test([el.name, el.id, el.placeholder, el.getAttribute("aria-label")].join(" "))) return null;
  return kind;
}

function isButton(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest("button, a[href], [role='button'], [role='link'], input[type='submit'], input[type='button']");
}

/** Calls `ask` once per real tap on one of those boxes. `real` = is this event a person's (isTrusted). */
export function watchCardTaps(doc: Document, ask: (kind: CardFieldKind) => void, now: () => number = Date.now, real: (e: Event) => boolean = (e) => e.isTrusted): void {
  let tap: { at: number; x: number; y: number } | null = null;
  const fire = (kind: CardFieldKind) => {
    tap = null;
    ask(kind);
  };
  doc.addEventListener(
    "pointerdown",
    (e) => {
      if (!real(e)) return;
      const p = e as PointerEvent;
      tap = isButton(e.target) ? null : { at: now(), x: p.clientX, y: p.clientY };
    },
    true,
  );
  // The usual case: the finger lands on the box itself. (A long press for «لصق» makes no click - no list.)
  doc.addEventListener(
    "click",
    (e) => {
      if (!real(e) || !tap) return;
      const kind = asksForCards(e.target);
      if (kind) fire(kind);
    },
    true,
  );
  // The finger lands on the label / frame of the box and the page moves the focus into it.
  doc.addEventListener(
    "focusin",
    (e) => {
      if (!tap || now() - tap.at > TAP_TO_FOCUS_MS) return;
      const kind = asksForCards(e.target);
      if (!kind) return;
      const box = (e.target as Element).getBoundingClientRect();
      const inside = tap.x >= box.left - AROUND_PX && tap.x <= box.right + AROUND_PX && tap.y >= box.top - AROUND_PX && tap.y <= box.bottom + AROUND_PX;
      if (inside) fire(kind);
    },
    true,
  );
}
