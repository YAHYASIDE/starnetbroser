/** 🎓 «شاهدني وتعلّم»: his own presses on STAR NET's pages, as the names of the buttons and boxes - never what he typed, and nothing on the
 * codes page or the settings. */

import { controlName, isPrivatePage, isSecretBox, safeWords } from "./klasPage";

const BUTTONS = "button, a[href], summary, [role=button], [role=tab], [role=option], [role=menuitem], [role=switch], input[type=checkbox], input[type=radio]";

export function watchPresses(onStep: (step: string) => void, route: () => string, doc: Document = document): () => void {
  const seen = (event: Event, pick: (t: Element) => Element | null, mark: string) => {
    const el = event.target instanceof Element ? pick(event.target) : null;
    if (!el || el.closest("[data-klas]") || isPrivatePage(route())) return;
    const name = safeWords(controlName(el));
    if (name && !isSecretBox(el)) onStep(`${mark} ${name}`);
  };
  const onClick = (e: Event) => seen(e, (t) => t.closest(BUTTONS), "👆");
  const onInput = (e: Event) => seen(e, (t) => (t.matches("textarea, select, input:not([type=checkbox]):not([type=radio])") ? t : null), "✍️");
  doc.addEventListener("click", onClick, true);
  doc.addEventListener("input", onInput, true);
  return () => {
    doc.removeEventListener("click", onClick, true);
    doc.removeEventListener("input", onInput, true);
  };
}
