/**
 * ⚡ How many items of a long list are built now (components/PagedList.tsx). `shown` is what was shown for which list
 * (`key`); a new list (another search / filter) starts again at one page; `revealId` grows the count until that item is in.
 */
export function pageCountFor<T>(
  shown: { key: string; count: number },
  key: string,
  page: number,
  items: T[],
  idOf: (item: T) => string,
  revealId?: string | null,
): number {
  let count = shown.key === key ? Math.max(page, shown.count) : page;
  if (revealId) {
    const at = items.findIndex((x) => idOf(x) === revealId);
    if (at >= count) count = Math.ceil((at + 1) / page) * page;
  }
  return Math.min(count, Math.max(items.length, page));
}
