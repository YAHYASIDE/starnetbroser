/**
 * 🔔 «الفريق يعمل في الخلفية» (his Dec 9 2026 choice «خدمة تعمل دائمًا»): a phone's team link keeps running when the app
 * is closed. Android runs a small foreground service (LinkBackgroundService) that opens THIS app's page `/linkbg` in a
 * hidden WebView - the same origin, so the same data and settings. Only one of the two runs the link at a time:
 * the app in front always wins; the background one runs only when the app has not refreshed its lock for a minute
 * (lib/linkOwner.ts). Off by default; a phone-only setting (`starnet.linkBackground`), not in the backup.
 */

export const LINK_BACKGROUND_KEY = "starnet.linkBackground";

/** The background page's path (static export: /linkbg.html; also /linkbg and /linkbg/). */
export function isLinkBgPath(pathname: string): boolean {
  return /^\/linkbg(\.html|\/|$)/.test(pathname);
}

/** True inside the background WebView (no screen, no operator). */
export function inLinkBg(): boolean {
  try {
    return typeof window !== "undefined" && isLinkBgPath(window.location.pathname);
  } catch {
    return false;
  }
}

/** The native notification bridge the background WebView has instead of Capacitor. */
export function hasLinkBgBridge(): boolean {
  try {
    const bridge = (window as unknown as { StarnetLinkBg?: { postAppEvent?: unknown } }).StarnetLinkBg;
    return typeof bridge?.postAppEvent === "function";
  } catch {
    return false;
  }
}

export function linkBackgroundWanted(raw: string | null): boolean {
  return raw === "1";
}

export function loadLinkBackgroundWanted(): boolean {
  try {
    return linkBackgroundWanted(window.localStorage.getItem(LINK_BACKGROUND_KEY));
  } catch {
    return false;
  }
}

export function saveLinkBackgroundWanted(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(LINK_BACKGROUND_KEY, "1");
    else window.localStorage.removeItem(LINK_BACKGROUND_KEY);
  } catch {
    // storage unavailable - the choice is not kept
  }
}

/** 👀 Set by the background page after it changed something here: the app in front reloads its data once (its copy in
 * memory is older than what the background wrote). Phone-only. */
export const LINK_BG_WROTE_KEY = "starnet.linkBgWrote";
/** When this page was loaded - the app in front compares it with LINK_BG_WROTE_KEY. */
export const APP_LOADED_AT = Date.now();

/** Whether the app in front must reload: the background page wrote after this page was loaded. Pure. */
export function bgWroteAfterLoad(wroteAt: number, loadedAt: number): boolean {
  return Number.isFinite(wroteAt) && wroteAt > loadedAt;
}

/** The app in front (its screen is up): the background service's bridge says so. False when there is no bridge. */
export function appIsFrontNative(): boolean {
  try {
    const bridge = (window as unknown as { StarnetLinkBg?: { appFront?: () => boolean } }).StarnetLinkBg;
    return typeof bridge?.appFront === "function" && bridge.appFront() === true;
  } catch {
    return false;
  }
}

/** 📲 The rep's phone turns the background service on by itself once, when his copy brings the sync link (the operator's Dec 21
 * 2026 «مسار واحد في الخلفية»: the rep's sync works with the app closed). He can turn it off after; it is not turned on again. */
export const REP_BG_AUTO_KEY = "starnet.repBgAuto";

export function repBackgroundAutoDue(linked: boolean, done: string | null): boolean {
  return linked && done !== "1";
}

/** 👥 A phone of the team turns it on by itself once too (his Dec 26 2026 «أخذ جلسات الفريق يعمل وحده دائمًا… حتى والتطبيق مغلق»). Turned off after,
 * it stays off. */
export const TEAM_BG_AUTO_KEY = "starnet.teamBgAuto";
