/**
 * 👆 A second tap on the same button within this many ms is a repeat (a nervous double tap, or the same button pressed
 * again while the screen still shows nothing), not a new request. Each repeat used to open another session or page.
 */
export const REPEAT_TAP_MS = 450;

/** Buttons that must take every tap (a stepper's + pressed fast is several real taps). */
export const TAP_ALWAYS_ATTR = "data-tap-repeat";

const CLICKABLE = "button, a[href], [role=button], input[type=button], input[type=submit]";

/** True when this tap is a repeat of the last accepted tap on the same element. */
export function isRepeatTap(lastAcceptedAt: number | undefined, now: number, windowMs = REPEAT_TAP_MS): boolean {
  return lastAcceptedAt !== undefined && now - lastAcceptedAt < windowMs;
}

/**
 * Listens once for the whole page (capture phase, so it runs before the buttons' own handlers) and swallows repeat
 * taps on the same clickable element. A tap that is kept records its time; a swallowed one does not extend the window.
 * Returns the function that removes the listener.
 */
export function installTapGuard(target: Window = window, now: () => number = Date.now): () => void {
  const lastAccepted = new WeakMap<Element, number>();
  const onClick = (event: Event) => {
    const start = event.target instanceof Element ? event.target : null;
    const control = start?.closest(CLICKABLE) ?? null;
    if (!control || control.closest(`[${TAP_ALWAYS_ATTR}]`)) return;
    const at = now();
    if (isRepeatTap(lastAccepted.get(control), at)) {
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    lastAccepted.set(control, at);
  };
  target.addEventListener("click", onClick, { capture: true });
  return () => target.removeEventListener("click", onClick, { capture: true });
}
