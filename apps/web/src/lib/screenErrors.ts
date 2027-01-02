/**
 * 🧯 Screen errors (Dec 21 2026 audit): before, one exception while drawing a screen blanked the WHOLE app (no error
 * boundary) and stopped every background job. Now the screen alone shows «تعذّر عرض هذه الشاشة», the rest keeps working,
 * and the error is kept here (phone-only, not backed up) for 🩺 «فحص التعليق» - code names only, never data.
 */

export interface ScreenError {
  at: string;
  /** "screen" (the open page) or the background job's name. */
  where: string;
  page: string;
  message: string;
  /** The first lines of the component stack (component names only). */
  stack?: string;
}

export const SCREEN_ERRORS_KEY = "starnet.screenErrors";
const MAX = 20;

export function parseScreenErrors(raw: string | null): ScreenError[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is ScreenError => Boolean(x) && typeof x === "object" && typeof (x as ScreenError).message === "string") : [];
  } catch {
    return [];
  }
}

/** Newest first, at most 20; the same error on the same screen within a minute is one line. */
export function addScreenError(list: ScreenError[], next: ScreenError): ScreenError[] {
  const last = list[0];
  if (last && last.message === next.message && last.where === next.where && last.page === next.page && Math.abs(Date.parse(next.at) - Date.parse(last.at)) < 60_000) return list;
  return [{ ...next, message: next.message.slice(0, 300), stack: next.stack?.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 6).join("\n") }, ...list].slice(0, MAX);
}

export function recordScreenError(where: string, error: unknown, componentStack = ""): void {
  try {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    const page = typeof window === "undefined" ? "" : window.location.pathname;
    const ls = window.localStorage;
    const next = addScreenError(parseScreenErrors(ls.getItem(SCREEN_ERRORS_KEY)), { at: new Date().toISOString(), where, page, message, stack: componentStack });
    ls.setItem(SCREEN_ERRORS_KEY, JSON.stringify(next));
  } catch {
    // the record is a help only
  }
}
