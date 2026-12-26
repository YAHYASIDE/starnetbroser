"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useKeptState } from "@/lib/dataReload";
import { pageCountFor } from "@/lib/paging";

/**
 * ⚡ A long list shown a page at a time (his Dec 21 2026 audit: the home page built all 1,045 device cards at once - 77,000
 * elements - so every letter typed in the search took seconds). The next page comes by itself as he scrolls near the end
 * (or with «عرض المزيد»). The count survives a data remount (useKeptState), so a team change never jumps him back up;
 * a new search / filter (`resetKey`) starts from the first page. `revealId` makes sure that item is built (a pick that
 * scrolls to it).
 */
export function PagedList<T>({
  items,
  render,
  idOf,
  keptKey,
  resetKey,
  revealId,
  page = 40,
  className,
}: {
  items: T[];
  render: (item: T) => ReactNode;
  idOf: (item: T) => string;
  keptKey: string;
  resetKey: string;
  revealId?: string | null;
  page?: number;
  className?: string;
}) {
  const [shown, setShown] = useKeptState<{ key: string; count: number }>(keptKey, { key: resetKey, count: page });
  const count = pageCountFor(shown, resetKey, page, items, idOf, revealId);
  useEffect(() => {
    if (shown.key !== resetKey || shown.count !== count) setShown({ key: resetKey, count });
  }, [shown, resetKey, count, setShown]);
  const more = useRef<HTMLButtonElement | null>(null);
  const left = items.length - count;
  useEffect(() => {
    const el = more.current;
    if (!el || left <= 0 || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((seen) => {
      if (seen.some((e) => e.isIntersecting)) setShown((s) => ({ key: resetKey, count: s.count + page }));
    }, { rootMargin: "900px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [left, page, resetKey, setShown]);
  return (
    <>
      <div className={className}>{items.slice(0, count).map(render)}</div>
      {left > 0 && (
        <button type="button" ref={more} className="btn-secondary paged-more" onClick={() => setShown({ key: resetKey, count: count + page })}>
          ⬇️ عرض المزيد (<bdi dir="ltr">{left.toLocaleString("en")}</bdi>)
        </button>
      )}
    </>
  );
}
