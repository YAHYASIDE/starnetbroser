"use client";

import { tracked } from "@/lib/workSpans";
import { namedInterval } from "@/lib/workSpans";
import { LOW_NET_LINK_EVERY_MS, lowNetOn, timedFetch } from "@/lib/lowNet";
import { bigStore } from "@/lib/bigStorage";
import { requestDataReload } from "@/lib/dataReload";
import { shareOldCurrencyCode } from "@/lib/currencyPin";
import { CF_HINTS_EVENT, cfHints } from "@/lib/cfHints";
import { auditWanted, cfOn, runCfRound } from "@/lib/cfSync";
import { forgetDirty, markAllDirty, markDirty, putBack, takeDirty, type DirtyScan } from "@/lib/linkDirty";

import { useEffect } from "react";
import { SESSION_OFFERS_EVENT, sentToTeam } from "@/lib/cloudSessions";
import { browserLinkStorage, dropFirebaseBase, LINK_EXCLUDED_KEYS, LINK_SHARED_SETTINGS, loadLinkConfig, runLinkRound, trimLinkNotes } from "@/lib/deviceLink";
import { lookAtDocs, lookAtSessions } from "@/lib/docsRound";
import { hasBgSessions } from "@/lib/bgSessions";
import { signedToSend } from "@/lib/signInRun";
import { onSignInRun, readSignInRun } from "@/lib/signInRunNative";
import { loadRepMode } from "@/lib/repDeviceTransfer";
import { DOCS_WHO_EVENT } from "@/lib/docsState";
import { isLinkedWrite, startLinkPulse, startSessionPulse } from "@/lib/linkPulse";
import { demoAccounts } from "@/lib/demoData";
import { loadAccountScanTimes, loadLiveAccountIds } from "@/lib/demoAccountStore";
import { checkAccountSession, exportAccountSessions, importAccountSessions, isRunningInAndroidApp } from "@/lib/localBrowser";
import { sessionPlaces, watchesOldSessions } from "@/lib/sessionPlaces";
import { TEAM_FIREBASE_EVENT } from "@/lib/teamFirebase";
import { FAST_RECENT_MS, noteSessionsSkipped, runSessionPlaces, sentOverFirebase, SESSION_ROUND_MS } from "@/lib/teamSessions";
import { loadRecentLog } from "@/lib/recentDevices";
import { notifyPhone } from "@/lib/appEvents";
import { claimLinkOwner } from "@/lib/linkOwner";
import { APP_LOADED_AT, appIsFrontNative, bgWroteAfterLoad, inLinkBg, LINK_BG_WROTE_KEY, loadLinkBackgroundWanted, repBackgroundAutoDue, saveLinkBackgroundWanted, TEAM_BG_AUTO_KEY } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { dayLimitHit, LINK_BUSY_MS, linkPaceMs, noteMoved, quietMs } from "@/lib/repSyncPace";
import { activityNotification } from "@/lib/teamActivity";

/** Asks for one round now (Settings' «🔄 مزامنة الآن»). */
export const DEVICE_LINK_NOW_EVENT = "starnet:device-link-now";
/** Fired after each round (Settings shows the status). */
export const DEVICE_LINK_EVENT = "starnet:device-link";
/** Something written on this phone is with the team now: what it means for a rep goes to him at once (components/RepSyncRunner.tsx). */
export const TEAM_SENT_EVENT = "starnet:team-sent";
/** A shared store was saved on this page (`detail`: its key). */
export const SAVED_HERE_EVENT = "starnet:saved-here";
/** «📥 خذ جلسات الفريق»: every newer Starlink session from the team, now. */
export const TEAM_SESSIONS_NOW_EVENT = "starnet:team-sessions-now";
/** Fired after a sessions round ({ sent, taken, message }). */
export const TEAM_SESSIONS_EVENT = "starnet:team-sessions";
/** 📊 While sessions come in ({ done, total }). */
export const TEAM_SESSIONS_PROGRESS_EVENT = "starnet:team-sessions-progress";
/** A sessions round never holds the button longer than this. */
const SESSION_ROUND_LIMIT_MS = 4 * 60_000;
/** 🎞️ The sessions rounds work in slices (lib/teamSessions.ts `sessionPacer`): between slices the screen draws. */
const sessionPace = { pause: () => new Promise<void>((resolve) => void window.setTimeout(resolve, 0)), clock: () => performance.now() };
/** Back in the app: the sessions go again, at most this often. */
const SESSIONS_AGAIN_MS = 20_000;
/** 🔔 The background page (the app closed): a sessions round at least this often - it costs nothing when nothing moved. */
const BG_SESSIONS_MS = 2 * 60_000;
/** … and it asks the server what is offered at most this often. */
const BG_LOOK_MS = 45_000;
/** Offers left for the next short round (each asks a device's own browser first): it comes this soon. */
const SESSIONS_REST_MS = 60_000;

/** A round this often while the app is in use (his Nov 5 2026 choice: a change reaches the others in about 10 s); on Cloudflare rarer while
 * nothing moves (lib/repSyncPace.ts). On the older Firebase link, while its live listener works (lib/linkPulse.ts, his Nov 7 2026 «سريعة جدًا»),
 * only every 30 s, as a safety net. */
const EVERY_MS = LINK_BUSY_MS;
/** The timer is never exact: a round due within this is due now. */
const TIMER_SLACK_MS = 1_500;
/** 📵 After a round refused by a full phone: wait this long before the next automatic one. */
const STORAGE_FULL_PAUSE_MS = 5 * 60_000;
const EVERY_LIVE_MS = 30_000;
/** A save here goes out this soon after (several saves in a row: once). */
const SEND_AFTER_MS = 800;
/** How often «is he still in the middle of something?» is asked once a full round waits for it. */
const IDLE_CHECK_MS = 1_500;

/** No touch / typing this long = he paused (his Nov 9 2026 «يرجع للرئيسية، وما أكتبه يضيع» while another member worked:
 * the page was rebuilt in the middle of his work). */
const QUIET_MS = 15_000;
let lastTouch = 0;
/** ⚡ This page did not run a round for this long (the other page - app / background - held the link): what it wrote
 * meanwhile is unknown here, so the next round looks at everything (lib/linkDirty.ts). */
const UNSEEN_GAP_MS = 2 * 60_000;

/** The team's round running on this page now. The reps' round goes on from what it brings, and is told of news while it still writes them: it waits
 * for its end, or the server would call this phone «behind» and refuse (components/RepSyncRunner.tsx). */
let roundNow: Promise<void> | null = null;
export const teamRoundNow = (): Promise<void> | null => roundNow;

/** He isn't in the middle of something: no open sheet / dialog, no field being typed in, no conversation open, and
 * he hasn't touched or typed for QUIET_MS. A round that brings changes rebuilds the page, so it waits for this. */
export function isIdle(): boolean {
  // 🔔 the background page has no screen to disturb: it is always free
  if (inLinkBg()) return true;
  if (document.visibilityState !== "visible") return false;
  if (Date.now() - lastTouch < QUIET_MS) return false;
  if (document.querySelector("[data-keep-view], .chat-conversation, .call-card, .img-editor")) return false;
  if (document.querySelector('[role="dialog"], .party-sheet-backdrop, .dialog-backdrop')) return false;
  const active = document.activeElement;
  return !(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement);
}

/**
 * 🔗 The link team (lib/deviceLink.ts): a round every 8 s while the app is open and in front, and at once when it
 * comes back. In the middle of something (an open sheet, a field being typed in) only what changed here goes out;
 * the others' changes come in the moment he is done. When they landed, the page reloads so every screen reads them
 * (a screen holding the old list would otherwise write it back).
 */
/** 📲 Phone-only notes the background page writes for the reps' sync (his inbox, his requests, the sync lines): the open
 * page shows them again too. */
const RELOAD_ALSO = ["starnet.repInbox", "starnet.repRenewals", "starnet.repSyncState", "starnet.repPullState", "starnet.repLink", "starnet.repLinkReps", "starnet.repLinkLists"] as const;

/** 🔄 Takes into this page's memory what the other page wrote (lib/bigStorage.ts syncFromOthers). Never throws. */
export async function readOtherPage(bg: boolean): Promise<void> {
  try {
    const changed = (await bigStore()?.syncFromOthers()) ?? [];
    for (const k of changed) markDirty(k);
    if (!bg && changed.some((k) => k.startsWith("starnet_") || (RELOAD_ALSO as readonly string[]).includes(k))) requestDataReload();
  } catch {
    // the next round tries again
  }
}

/** 👥 A phone of the team on Cloudflare: the background service on once (lib/linkBackground.ts TEAM_BG_AUTO_KEY). */
function teamBackgroundOnce(): void {
  try {
    if (inLinkBg() || !isRunningInAndroidApp() || loadRepMode() || !repBackgroundAutoDue(cfOn(browserLinkStorage()), window.localStorage.getItem(TEAM_BG_AUTO_KEY))) return;
    window.localStorage.setItem(TEAM_BG_AUTO_KEY, "1");
    if (!loadLinkBackgroundWanted()) saveLinkBackgroundWanted(true);
    void applyLinkBackground();
  } catch {
    // storage unavailable - tried again on the next start
  }
}

export function DeviceLinkRunner() {
  // 👀 The app in front came back after the background page changed the data: its copy in memory is older. What the
  // background wrote is read again from IndexedDB and the open page re-reads in place (lib/bigStorage.ts syncFromOthers).
  // Before (Dec 21 2026 audit) the note «the background wrote» lived in the background page's own memory: never seen here.
  useEffect(() => {
    if (inLinkBg()) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!bigStore()) {
        // plain localStorage (no IndexedDB): both pages already share it - a reload only if the background wrote
        try {
          if (bgWroteAfterLoad(Number(window.localStorage.getItem(LINK_BG_WROTE_KEY)), APP_LOADED_AT)) window.location.reload();
        } catch {
          // storage unavailable - nothing to compare
        }
        return;
      }
      void readOtherPage(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  useEffect(() => {
    // 👥 this phone's older «رمز العملات» becomes the team's (once, when the team has none yet)
    shareOldCurrencyCode();
    // 🔔 the background service follows his choice (on = it keeps the team running with the app closed)
    void applyLinkBackground();
    const touched = () => {
      lastTouch = Date.now();
      noteMoved(lastTouch);
    };
    const touchEvents = ["pointerdown", "keydown", "input", "touchstart"] as const;
    for (const e of touchEvents) document.addEventListener(e, touched, { capture: true, passive: true });
    let running = false;
    /** Asked again while a round ran (another phone wrote, or a save here): one more round right after. */
    let again = false;
    /** A full round waits for him to finish what he is doing. */
    let waiting = false;
    /** The live listener works. */
    let live = false;
    let lastRound = 0;
    /** 📵 a full phone: no automatic round before this time (was a retry every 8 s that slowed the phone). */
    let pausedUntil = 0;
    let lastRan = 0;
    /** The server holds more of the team's changes than one round takes. */
    let more = false;
    const tick = async (force = false) => {
      // 🔔 the background page (no screen) runs whenever the app in front does not hold the link (lib/linkOwner.ts)
      const bg = inLinkBg();
      if (!bg && document.visibilityState !== "visible") return;
      // 🔔 the app is in front (its own screen holds the link): the background page stays idle
      if (bg && appIsFrontNative()) return;
      if (running) {
        again = true;
        return;
      }
      const storage = browserLinkStorage();
      // ☁️ the team's sync on Cloudflare (lib/cfSync.ts) replaces the Firebase link on a phone that joined it
      const onCf = cfOn(storage);
      if (!onCf && !loadLinkConfig(storage)?.enabled) return;
      if (!claimLinkOwner(bg ? "bg" : "app", Date.now())) return;
      // 📶 weak internet (his button): a round a minute, unless he asked for one
      if (!force && !more && lowNetOn() && Date.now() - lastRound < LOW_NET_LINK_EVERY_MS) return;
      if (!force && Date.now() < pausedUntil) return;
      const full = force || isIdle();
      waiting = !full;
      running = true;
      let ended = () => {};
      roundNow = new Promise<void>((resolve) => (ended = resolve));
      lastRound = Date.now();
      // ⚡ Cloudflare rounds look only at the stores written here since the last round (a full scan at the start, on
      // «مزامنة الآن», after a long gap and every 5 minutes) - never at all the data every 8 seconds
      if (onCf && lastRan > 0 && Date.now() - lastRan > UNSEEN_GAP_MS) markAllDirty();
      // 🔄 what the other page (the app in front / the background page) wrote since: read again before the round looks at
      // the data - the background page used to round with the copy it loaded when it started (the Dec 21 2026 audit)
      await readOtherPage(bg);
      const scan: DirtyScan | null = onCf ? takeDirty(Date.now(), force) : null;
      lastRan = Date.now();
      let result: Awaited<ReturnType<typeof runLinkRound>> | null = null;
      try {
        result = await tracked(onCf ? (scan?.all ? "ربط Cloudflare (فحص كامل)" : "ربط Cloudflare") : "ربط Firebase", () =>
          onCf
            ? runCfRound(storage, timedFetch, new Date(), { sendOnly: !full, keys: scan && !scan.all ? scan.keys : undefined, onWrote: forgetDirty, audit: auditWanted(storage, force), stop: () => bg && appIsFrontNative() })
            : runLinkRound(storage, timedFetch, new Date(), { sendOnly: !full }),
        );
        pausedUntil = result.storageFull ? Date.now() + STORAGE_FULL_PAUSE_MS : 0;
        if (result.sent > 0 || result.changedKeys.length > 0) noteMoved();
        if (result.sent > 0) window.dispatchEvent(new Event(TEAM_SENT_EVENT));
        more = Boolean(result.more);
        if (more) again = true;
        if (result.storageFull) window.dispatchEvent(new CustomEvent(DEVICE_LINK_EVENT, { detail: result }));
        if (!full) return;
        window.dispatchEvent(new CustomEvent(DEVICE_LINK_EVENT, { detail: result }));
        // 👥 a new device or money operation from another member: one notification for the round
        const text = activityNotification(result.incoming);
        if (text) await notifyPhone(text);
        // 🗑️ on YAHYA: another member deleted something - it waits for him
        // 🛡️ a phone of the team (an older build) tried to move / unpin a pinned rate - refused and corrected
        if (result.refused) await notifyPhone(`🛡️ رُفض تغيير سعر عملة مثبّت من جهاز في الفريق (${result.refused}) - التفاصيل في «العملات»`, "/currencies");
        if (result.pending) await notifyPhone(`🗑️ حذف من الفريق بانتظار موافقتك (${result.pending}) - الإعدادات ← 🔗 ربط الأجهزة`);
        // 🔄 the open page reads again in place - never a reload (it opened the home page under another page). At
        // once: a screen holding the old data could write it back over the team's change (what was open comes back -
        // useKeptState; the round itself only starts once he paused).
        if (result.changedKeys.length > 0) requestDataReload();
        // 👀 the background page changed the data: the app in front must read it again (its copy is older) - it reloads once
        if (bg && result.changedKeys.length > 0) {
          // … once what it wrote is in IndexedDB (the app reloads from there)
          await bigStore()
            ?.flush()
            .catch(() => undefined);
          try {
            window.localStorage.setItem(LINK_BG_WROTE_KEY, String(Date.now()));
          } catch {
            // the next change writes it again
          }
        }
      } finally {
        // a round that did not go through: its stores are still to be looked at
        if (scan && (!result || !result.ok)) putBack(scan);
        running = false;
        roundNow = null;
        ended();
        if (again) {
          again = false;
          window.setTimeout(() => void tick(), 50);
        }
      }
    };
    // 🔐 the devices' Starlink sessions in the team (lib/teamSessions.ts): every 30 minutes, or at once when asked
    // 🔐 his Dec 15 2026: a session never sent from here goes out only for a device opened or read by the sync in the last day (an old
    // restored session still carries a ticket by name); a device that looks signed in here is checked in its own browser before
    // an incoming session is put over it (lib/teamSessions.ts planTakes)
    const FRESH_MS = 24 * 60 * 60_000;
    let signedByRun: Record<string, number> = {};
    /** Told to the team already, as this page knows (a session that did not change is not written again). */
    const runTold: Record<string, number> = {};
    const sessionFreshness = () => {
      const log = loadRecentLog();
      const scans = loadAccountScanTimes(demoAccounts);
      // … or one this phone had already offered over Firebase, before the sessions moved to Cloudflare
      const offered = sentOverFirebase((k) => browserLinkStorage().getSetting(k));
      return (id: string) => {
        // 🔑 signed in by the run a moment ago (lib/signInRun.ts)
        if (Date.now() - (signedByRun[id] ?? 0) < FRESH_MS) return true;
        const opened = log[id] ? new Date(log[id]!).getTime() : NaN;
        return Boolean(offered[id]) || (Number.isFinite(opened) && Date.now() - opened < FRESH_MS) || Date.now() - (scans[id] ?? 0) < FRESH_MS;
      };
    };
    const sessionDeps = (accountIds: string[]) => {
      const storage = browserLinkStorage();
      return {
        accountIds,
        pace: sessionPace,
        exportSessions: (ids: string[], onError?: (m: string) => void) => exportAccountSessions(ids, false, { onError }),
        checkSession: (id: string) => checkAccountSession(id),
        isFresh: sessionFreshness(),
        importSessions: (sessions: Parameters<typeof importAccountSessions>[0]) => importAccountSessions(sessions),
        getSetting: (k: string) => storage.getSetting(k),
        setSetting: (k: string, v: string | null) => storage.setSetting(k, v),
      };
    };
    let sessionsBusy = false;
    let lastSessions = 0;
    const sessions = async (force = false) => {
      // ⚡ never every device's cookies with the app closed: the background page runs the short round alone (fastSessions)
      if (inLinkBg()) return;
      lastSessions = Date.now();
      const storage = browserLinkStorage();
      const skip = (message: string) => {
        // 🔐 a skipped round used to leave no trace (his Dec 15 2026: «5 قراءات فقط») - it is written under «👥 جلسات ودردشة الفريق»
        noteSessionsSkipped({ getSetting: (k) => storage.getSetting(k), setSetting: (k, v) => storage.setSetting(k, v) }, "full", message);
        if (force) window.dispatchEvent(new CustomEvent(TEAM_SESSIONS_EVENT, { detail: { ok: false, sent: 0, taken: 0, message } }));
      };
      if (sessionsBusy) return void skip("ما زال ينقل الجلسات - انتظر قليلًا ثم أعد");
      // 📶 weak internet: the sessions wait (they are the heaviest part of the link) unless he asked
      if (!force && lowNetOn()) return void skip("وضع الإنترنت الضعيف مفعّل - الجلسات تنتظر (اضغط «📥 خذ جلسات الفريق» لتأخذها الآن)");
      sessionsBusy = true;
      const accountIds = loadLiveAccountIds(demoAccounts);
      const { places, why } = await sessionPlaces(accountIds).catch(() => ({ places: [], why: "لا اتصال بالخادم الآن" }));
      if (places.length === 0) {
        sessionsBusy = false;
        return void skip(why ?? "");
      }
      // «📥 خذ جلسات الفريق»: what the others offer is asked for again, all of it
      if (force && cfOn(storage)) {
        const look = await lookAtDocs({ allSessions: true });
        if (!look.ok) {
          sessionsBusy = false;
          return void skip(look.error ?? "لا اتصال بالخادم الآن");
        }
      }
      // the round keeps running after the 4-minute message: «busy» ends when IT ends (two heavy rounds never overlap)
      let running: Promise<unknown> | null = null;
      try {
        let timer = 0;
        const limit = new Promise<{ ok: false; sent: 0; taken: 0; message: string }>((resolve) => {
          timer = window.setTimeout(() => {
            noteSessionsSkipped({ getSetting: (k) => storage.getSetting(k), setSetting: (k, v) => storage.setSetting(k, v) }, "full", "الجولة الكاملة لم تنتهِ خلال 4 دقائق (غالبًا قراءة جلسات كل الأجهزة بطيئة) - تتابع في الخلفية");
            resolve({ ok: false, sent: 0, taken: 0, message: "توقف نقل الجلسات (أكثر من 4 دقائق) - أعد «📥»" });
          }, SESSION_ROUND_LIMIT_MS);
        });
        const round = runSessionPlaces(
          { ...sessionDeps(accountIds), onProgress: (done, total) => window.dispatchEvent(new CustomEvent(TEAM_SESSIONS_PROGRESS_EVENT, { detail: { done, total } })) },
          places,
          { force },
        );
        running = round;
        const result = await Promise.race([round, limit]);
        window.clearTimeout(timer);
        restSoon(result);
        window.dispatchEvent(new CustomEvent(TEAM_SESSIONS_EVENT, { detail: result }));
      } finally {
        if (running) {
          const free = () => {
            sessionsBusy = false;
          };
          void (running as Promise<unknown>).then(free, free);
        } else sessionsBusy = false;
      }
    };
    // ⚡ his Nov 27 2026 «الأجهزة لا تأتيهم الجلسات إلا بعد وقت طويل»: a short round about the devices he just opened and the ones
    // another member offers newer - not every device's cookies (lib/teamSessions.ts runFastSessionRound). The full round
    // above stays as the 30-minute safety net and for «📥 خذ جلسات الفريق».
    let fastBusy = false;
    let fastAgain = false;
    /** 🔔 The app closed: the background page does it, when its bridge reaches the browsers and the app does not hold the link. */
    const bgMay = () => hasBgSessions() && cfOn(browserLinkStorage()) && !appIsFrontNative() && !lowNetOn() && claimLinkOwner("bg", Date.now());
    let restTimer = 0;
    // «دون زر» (his Dec 26 2026): offers whose device was not asked in this round (5 a round) go on by themselves, not in half an hour
    const restSoon = (r: { ok: boolean; waiting?: number }) => {
      if (!r.waiting) return;
      window.clearTimeout(restTimer);
      restTimer = window.setTimeout(() => void tracked("جلسات الفريق (سريعة)", fastSessions), SESSIONS_REST_MS);
    };
    const fastSessions = async () => {
      const bg = inLinkBg();
      if (bg && !bgMay()) return;
      if (fastBusy || sessionsBusy) {
        fastAgain = true;
        return;
      }
      fastBusy = true;
      try {
        if (bg) await readOtherPage(true);
        signedByRun = (await readSignInRun())?.signed ?? {};
        const accountIds = loadLiveAccountIds(demoAccounts);
        const { places } = await sessionPlaces(accountIds);
        if (places.length === 0) return;
        const log = loadRecentLog();
        const run = signedToSend(signedByRun, sentToTeam(), Date.now()).filter((id) => (runTold[id] ?? 0) < signedByRun[id]!);
        const touched = accountIds.filter((id) => log[id] && Date.now() - new Date(log[id]!).getTime() < FAST_RECENT_MS);
        const result = await runSessionPlaces(sessionDeps(accountIds), places, { touched: [...new Set([...touched, ...run])] });
        if (result.ok) for (const id of run) runTold[id] = signedByRun[id]!;
        restSoon(result);
        if (bg && result.taken > 0) window.localStorage.setItem(LINK_BG_WROTE_KEY, String(Date.now()));
        if (result.taken > 0) window.dispatchEvent(new Event(DEVICE_LINK_EVENT));
      } finally {
        fastBusy = false;
        if (fastAgain) {
          fastAgain = false;
          window.setTimeout(() => void tracked("جلسات الفريق (سريعة)", fastSessions), 15_000);
        }
      }
    };
    const firstSessions = window.setTimeout(() => void tracked("جلسات الفريق", () => sessions()), 30_000);
    const sessionsTimer = window.setInterval(() => void tracked("جلسات الفريق", () => sessions()), SESSION_ROUND_MS);
    const onSessionsNow = () => void tracked("جلسات الفريق", () => sessions(true));
    window.addEventListener(TEAM_SESSIONS_NOW_EVENT, onSessionsNow);
    // ⚡ his Nov 8 2026 report (a device YOUBE signed into stayed signed out here): a member's new sessions come in at
    // once (live), and mine go out when he comes back to the app from a device's browser (where he signs in)
    // back from a device's browser (where he signed in): its new session goes out within seconds (the fast round); the full
    // round only when it has not run for a while
    const sessionsSoon = () => {
      window.setTimeout(() => void tracked("جلسات الفريق (سريعة)", fastSessions), 3000);
      if (Date.now() - lastSessions > SESSIONS_AGAIN_MS * 90) void tracked("جلسات الفريق", () => sessions());
    };
    let stopSessionPulse: (() => void) | null = null;
    let sessionPulseTimer = 0;
    // another phone offers a session: ☁️ the look for the chat brought it (lib/docsRound.ts), 🔥 or the older listener
    const onOffers = () => {
      window.clearTimeout(sessionPulseTimer);
      sessionPulseTimer = window.setTimeout(() => void tracked("جلسات الفريق (سريعة)", fastSessions), 1500);
    };
    const startSessionsLive = () => {
      if (inLinkBg()) return;
      const config = loadLinkConfig(browserLinkStorage());
      if (stopSessionPulse || !config || !watchesOldSessions()) return;
      stopSessionPulse = startSessionPulse(config, onOffers);
    };
    startSessionsLive();
    // 🔑 the sign-in run finished a device: its session goes to the team at once
    let runTimer = 0;
    const stopRunListener = onSignInRun(() => {
      window.clearTimeout(runTimer);
      runTimer = window.setTimeout(() => void tracked("جلسات الفريق (سريعة)", fastSessions), 3000);
    });
    // 🔔 the app closed: what the others offer is asked for when the server's number moved (it comes with the team's round, lib/cfHints.ts)
    let bgLooked = -1;
    let bgLookedAt = 0;
    const bgLook = async () => {
      const d = cfHints(BG_SESSIONS_MS)?.d;
      if (d === undefined || d === bgLooked || Date.now() - bgLookedAt < BG_LOOK_MS || !bgMay()) return;
      bgLookedAt = Date.now();
      await readOtherPage(true);
      // (new offers start the short round by themselves: SESSION_OFFERS_EVENT)
      if (await lookAtSessions().catch(() => false)) bgLooked = d;
    };
    const bgSessionTimers = inLinkBg()
      ? [window.setInterval(() => void bgLook(), 15_000), window.setInterval(() => void tracked("جلسات الفريق (سريعة)", fastSessions), BG_SESSIONS_MS)]
      : [];
    const bgOnce = window.setTimeout(teamBackgroundOnce, 12_000);
    window.addEventListener(SESSION_OFFERS_EVENT, onOffers);
    const onSessionsVisible = () => document.visibilityState === "visible" && sessionsSoon();
    document.addEventListener("visibilitychange", onSessionsVisible);
    // 🧹 the link's own notes stay small: cut to 30 days / the newest lines once per start, and the Firebase copy of the
    // agreed state (350 KB) goes while Cloudflare runs (his Dec 12 2026 «لا تقرأها وتنظيف تلقائي»)
    const tidy = window.setTimeout(() => {
      try {
        const st = browserLinkStorage();
        trimLinkNotes(st);
        if (cfOn(st)) dropFirebaseBase(st);
      } catch {
        // a tidy-up never breaks the link
      }
    }, 20_000);
    const first = window.setTimeout(() => void tick(), 3000);
    const timer = window.setInterval(() => {
      const gap = cfOn(browserLinkStorage()) ? linkPaceMs({ bg: inLinkBg(), quietMs: quietMs(), limited: dayLimitHit() }) : live ? EVERY_LIVE_MS : EVERY_MS;
      if (Date.now() - lastRound < gap - TIMER_SLACK_MS) return;
      void tick();
    }, EVERY_MS);
    // 🔔 the server has something new for this phone: the fast pace again
    const onHints = () => noteMoved();
    window.addEventListener(CF_HINTS_EVENT, onHints);
    // ⚡ live: another phone wrote → our round at once (lib/linkPulse.ts)
    let stopPulse: (() => void) | null = null;
    const startPulse = () => {
      const config = loadLinkConfig(browserLinkStorage());
      if (stopPulse || !config?.enabled) return;
      stopPulse = startLinkPulse(config, () => void tick(), (state) => (live = state));
    };
    startPulse();
    const onLinkEvent = () => {
      startPulse();
      // the sessions' older listener stops with its switch, and once every phone came to Cloudflare
      if (stopSessionPulse && !watchesOldSessions()) {
        stopSessionPulse();
        stopSessionPulse = null;
      }
      startSessionsLive();
    };
    window.addEventListener(DEVICE_LINK_EVENT, onLinkEvent);
    window.addEventListener(TEAM_FIREBASE_EVENT, onLinkEvent);
    window.addEventListener(DOCS_WHO_EVENT, onLinkEvent);
    // 💾 a save on this phone goes out within a second
    let sendTimer = 0;
    const proto = Storage.prototype;
    const originalSetItem = proto.setItem;
    const originalRemoveItem = proto.removeItem;
    // ⚡ a store removed here is a change too (the next round sees it gone)
    proto.removeItem = function (this: Storage, key: string) {
      originalRemoveItem.call(this, key);
      if (this === window.localStorage && isLinkedWrite(key, LINK_SHARED_SETTINGS) && !(LINK_EXCLUDED_KEYS as readonly string[]).includes(key)) markDirty(key);
    };
    proto.setItem = function (this: Storage, key: string, value: string) {
      originalSetItem.call(this, key, value);
      if (this === window.localStorage && isLinkedWrite(key, LINK_SHARED_SETTINGS) && !(LINK_EXCLUDED_KEYS as readonly string[]).includes(key)) markDirty(key);
      // (what a round writes in also lands here - one extra quiet round, nothing to send)
      if (this === window.localStorage && isLinkedWrite(key, LINK_SHARED_SETTINGS) && !(LINK_EXCLUDED_KEYS as readonly string[]).includes(key)) {
        noteMoved();
        window.dispatchEvent(new CustomEvent(SAVED_HERE_EVENT, { detail: key }));
        window.clearTimeout(sendTimer);
        sendWaiting = true;
        sendTimer = window.setTimeout(() => {
          sendWaiting = false;
          void tick();
        }, SEND_AFTER_MS);
      }
    };
    const idleTimer = namedInterval("ربط الفريق (عند الخمول)", () => waiting && isIdle() && void tick(), IDLE_CHECK_MS);
    // 📤 the app leaves the screen (a quick close after a save): what waits to go out is sent now, not in 800 ms
    let sendWaiting = false;
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
      else if (sendWaiting) {
        sendWaiting = false;
        window.clearTimeout(sendTimer);
        void tick();
      }
    };
    const onNow = () => void tick(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(DEVICE_LINK_NOW_EVENT, onNow);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(tidy);
      window.clearInterval(timer);
      window.removeEventListener(CF_HINTS_EVENT, onHints);
      window.clearInterval(idleTimer);
      for (const e of touchEvents) document.removeEventListener(e, touched, { capture: true });
      window.clearTimeout(sendTimer);
      window.removeEventListener(DEVICE_LINK_EVENT, onLinkEvent);
      window.removeEventListener(TEAM_FIREBASE_EVENT, onLinkEvent);
      window.removeEventListener(DOCS_WHO_EVENT, onLinkEvent);
      window.removeEventListener(SESSION_OFFERS_EVENT, onOffers);
      stopPulse?.();
      proto.setItem = originalSetItem;
      proto.removeItem = originalRemoveItem;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(DEVICE_LINK_NOW_EVENT, onNow);
      window.clearTimeout(firstSessions);
      window.clearInterval(sessionsTimer);
      window.removeEventListener(TEAM_SESSIONS_NOW_EVENT, onSessionsNow);
      document.removeEventListener("visibilitychange", onSessionsVisible);
      window.clearTimeout(sessionPulseTimer);
      window.clearTimeout(restTimer);
      window.clearTimeout(runTimer);
      window.clearTimeout(bgOnce);
      for (const t of bgSessionTimers) window.clearInterval(t);
      stopRunListener();
      stopSessionPulse?.();
    };
  }, []);
  return null;
}
