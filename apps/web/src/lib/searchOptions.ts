import { codeQuery, parseCode } from "./clientNumbers";
import { matches, normalizeSearchText } from "./homeInsights";

/**
 * 🔎 A choice out of a long list (his Dec 28 2026 screenshot: «كيف يبحث شخص هنا» - hundreds of customers in the phone's
 * own menu, no search): what `components/SearchSelect.tsx` lists for the words typed.
 */
export interface SearchOption {
  id: string;
  name: string;
  /** Shown small beside the name and searched too: his phone, a device's customer… (tells two of the same name apart). */
  hint?: string;
}

/** The rows drawn at once: hundreds of buttons open slowly on a phone, and nobody scrolls through them. */
export const SEARCH_OPTIONS_SHOWN = 40;

/** What fits the words: the customer whose number «SL-KIT» it is, then names that start with them (else the order given), and how many more fit but are not shown. */
export function searchOptions(options: SearchOption[], query: string, limit = SEARCH_OPTIONS_SHOWN): { shown: SearchOption[]; more: number } {
  const q = normalizeSearchText(query);
  if (!q) return { shown: options.slice(0, limit), more: Math.max(0, options.length - limit) };
  const code = codeQuery(query);
  const his: SearchOption[] = [];
  const first: SearchOption[] = [];
  const rest: SearchOption[] = [];
  for (const o of options) {
    if (!matches(query, o.name, o.hint)) continue;
    (code !== null && parseCode(o.hint) === code ? his : normalizeSearchText(o.name).startsWith(q) ? first : rest).push(o);
  }
  const found = [...his, ...first, ...rest];
  return { shown: found.slice(0, limit), more: Math.max(0, found.length - limit) };
}

/** By name, the Arabic order. */
export function byName<T extends { name: string }>(options: T[]): T[] {
  return [...options].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
