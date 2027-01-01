import { useLayoutEffect, useRef, type RefObject } from "react";
import { pickReorderAnchor, type CardBox } from "@/lib/reorderAnchor";

/**
 * 📍 The list keeps the screen where he was when its order changes (his Jan 1 2027 «لا ترجعوني فوق»): the customer he just worked on
 * still moves to the top, but the page no longer follows it up. Cards carry `data-reorder-id`. The old layout is measured while the
 * old order is still on screen (during the render that brings the new order), the page is corrected before it is painted.
 */
export function useKeepScrollOnReorder(ids: string[], list: RefObject<HTMLElement | null>) {
  const shown = useRef<string[]>(ids);
  const pending = useRef<{ id: string; top: number } | null>(null);
  const key = ids.join("\n");
  if (typeof window !== "undefined" && key !== shown.current.join("\n") && list.current && window.scrollY > 0) {
    const boxes: CardBox[] = [];
    list.current.querySelectorAll<HTMLElement>(":scope > [data-reorder-id]").forEach((el) => {
      const r = el.getBoundingClientRect();
      boxes.push({ id: el.dataset.reorderId!, top: r.top, bottom: r.bottom });
    });
    pending.current = pickReorderAnchor(shown.current, ids, boxes, window.innerHeight);
  }
  useLayoutEffect(() => {
    shown.current = ids;
    const anchor = pending.current;
    pending.current = null;
    if (!anchor || !list.current) return;
    const el = list.current.querySelector<HTMLElement>(`:scope > [data-reorder-id="${CSS.escape(anchor.id)}"]`);
    if (!el) return;
    const moved = el.getBoundingClientRect().top - anchor.top;
    if (Math.abs(moved) > 1) window.scrollBy(0, moved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
