"use client";

import { tracked } from "@/lib/workSpans";
import { startFlagPulse } from "@/lib/linkPulse";
import { useEffect, useState } from "react";
import { PartySheet } from "./AccountsSection";
import { repIdOfConv } from "@/lib/chat";
import { chatTargets, type FbRoute } from "@/lib/chatTransport";
import { DOCS_WHO_EVENT } from "@/lib/docsState";
import { sendWaitingFlags } from "@/lib/flagSend";
import { takeRepFlags } from "@/lib/flagsIncoming";
import { REP_LINK_EVENT } from "@/lib/repLinkState";
import { loadRepresentativeStore } from "@/lib/repStore";
import { isRepWorkspace } from "@/lib/repMode";
import { teamSelf } from "@/lib/teamSelf";
import { FLAG_VISIBLE_MIN_MS, flagPollGap } from "@/lib/pollGap";
import { sendRepText } from "@/lib/telegram";
import {
  canReviewFlag,
  flagsBarText,
  loadOutbox,
  loadOwnerFlags,
  markOwnerFlagReviewed,
  openOwnerFlags,
  openFlagsOf,
  REP_FLAGS_CHANGED,
  repReviewedMessage,
  saveOwnerFlags,
  unsentFlags,
  type FlagChannel,
  type OwnerFlag,
} from "@/lib/repFlags";
import { pullFlags } from "@/lib/repFlagLink";
import { homeSearchHref } from "@/lib/homeActions";

/** Anything (the card's red line) can open the list. */
export const OPEN_REP_FLAGS = "starnet:open-rep-flags";

function when(at: number): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The open warnings of one device, live (the operator's card). */
export function useDeviceRepFlags(deviceId: string, enabled: boolean): OwnerFlag[] {
  const [flags, setFlags] = useState<OwnerFlag[]>([]);
  useEffect(() => {
    if (!enabled) return;
    // ⚡ one shared read of the store for all the cards (lib/repFlags.ts openFlagsOf) - the same array while nothing changed
    const reload = () => setFlags(openFlagsOf(deviceId));
    reload();
    window.addEventListener(REP_FLAGS_CHANGED, reload);
    return () => window.removeEventListener(REP_FLAGS_CHANGED, reload);
  }, [deviceId, enabled]);
  return flags;
}

/** The operator's check of the reps' channels: every 5 min while the live listener works (lib/linkPulse.ts startFlagPulse -
 * a warning then comes in at once); without it a gap that grows 2 → 10 min while nothing comes (lib/pollGap.ts, his Dec 13
 * 2026 cut of Firebase's free reads - it was every 45 s). The timer below only wakes every 45 s to ask «is it time?». */
const PULL_MS = 45_000;
/** The rep's unsent warnings go again this soon (nothing to send = no network at all). */
const PUSH_MS = 10_000;

/** 🔥 The reps whose warnings may still come only over the older Firebase channels (lib/chatTransport.ts). */
function oldChannels(): { firebase: FbRoute; channels: Record<string, FlagChannel> } | null {
  const old = chatTargets().flatMap(({ conv, fb }) => {
    const repId = repIdOfConv(conv);
    return repId && fb ? [{ repId, fb }] : [];
  });
  return old.length > 0 ? { firebase: old[0]!.fb, channels: Object.fromEntries(old.map(({ repId, fb }) => [repId, { spaceId: fb.spaceId, key: fb.key }])) } : null;
}

/**
 * 🚩 The warnings' round while the app is open: on the rep's phone his outbox goes up (until it arrives). On the operator's they come with
 * the look at Cloudflare (DocsRunner); here only the older Firebase channels are read, as long as a rep needs them.
 */
export function RepFlagRunner() {
  useEffect(() => {
    let busy = false;
    // looks in a row that found nothing new (the gap grows with it - lib/pollGap.ts)
    let quiet = 0;
    let live = false;
    let lastRound = Date.now();
    const rep = isRepWorkspace();
    const round = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        if (rep) return void (await sendWaitingFlags());
        const old = oldChannels();
        if (!old) return;
        lastRound = Date.now();
        const { flags, sentAt } = await pullFlags(old.firebase, old.channels);
        // 🔔 this phone rings for what it hasn't announced yet - even when another phone of the team read it first
        quiet = takeRepFlags(flags, sentAt).fresh ? 0 : quiet + 1;
      } finally {
        busy = false;
      }
    };
    void tracked("تنبيهات المندوبين", round);
    // ⚡ the operator listens to the reps' older channels: a warning comes in the moment it is written
    let pulse: { spaces: string; stop: () => void } | null = null;
    const startPulse = () => {
      const old = rep ? null : oldChannels();
      const spaces = Object.values(old?.channels ?? {}).map((c) => c.spaceId);
      if (pulse?.spaces === spaces.join()) return;
      pulse?.stop();
      live = false;
      pulse = old && {
        spaces: spaces.join(),
        stop: startFlagPulse(old.firebase, spaces, () => {
          lastRound = Date.now();
          quiet = 0;
          void tracked("تنبيهات المندوبين", round);
        }, (state) => (live = state)),
      };
    };
    startPulse();
    window.addEventListener(DOCS_WHO_EVENT, startPulse);
    const timer = window.setInterval(() => {
      if (!rep && Date.now() - lastRound < flagPollGap(live, quiet)) return;
      lastRound = Date.now();
      void tracked("تنبيهات المندوبين", round);
    }, rep ? PUSH_MS : PULL_MS);
    // coming back to the app looks again - but not more than once a minute (the operator's phone; a rep's outbox goes at once)
    const onVisible = () => {
      if (!rep && Date.now() - lastRound < FLAG_VISIBLE_MIN_MS) return;
      void tracked("تنبيهات المندوبين", round);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      pulse?.stop();
      window.removeEventListener(DOCS_WHO_EVENT, startPulse);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}

/**
 * 🚩 The operator's red bar on top of every page while a rep's warning is open (his Nov 3 2026
 * choices): it opens the list - the device, its email, the description, who and when - with
 * «📍 إظهار الجهاز» and «✓ راجعته» (the rep is told on the reps bot). Since Nov 7 2026 the team's alerts too
 * (🔴 / 🟡, by a member's name; only YAHYA closes them).
 */
export function RepFlagsBanner() {
  const [flags, setFlags] = useState<OwnerFlag[]>([]);
  const [open, setOpen] = useState(false);
  // ⚠️ the rep's phone with no way to the operator (never linked, or its link was cancelled): his warnings and the chat can't leave it - he
  // must know
  const [repStuck, setRepStuck] = useState<number | null>(null);

  useEffect(() => {
    if (!isRepWorkspace()) return;
    const check = () => setRepStuck(chatTargets().length > 0 ? null : unsentFlags(loadOutbox()).length);
    const events = [REP_FLAGS_CHANGED, "starnet:rep-workspace", REP_LINK_EVENT];
    check();
    for (const e of events) window.addEventListener(e, check);
    return () => {
      for (const e of events) window.removeEventListener(e, check);
    };
  }, []);

  useEffect(() => {
    if (isRepWorkspace()) return;
    const reload = () => setFlags(openOwnerFlags(loadOwnerFlags()));
    const show = () => setOpen(true);
    reload();
    window.addEventListener(REP_FLAGS_CHANGED, reload);
    window.addEventListener("storage", reload);
    window.addEventListener(OPEN_REP_FLAGS, show);
    return () => {
      window.removeEventListener(REP_FLAGS_CHANGED, reload);
      window.removeEventListener("storage", reload);
      window.removeEventListener(OPEN_REP_FLAGS, show);
    };
  }, []);

  // The page makes room for the bar while a warning is open.
  useEffect(() => {
    document.documentElement.classList.toggle("has-rep-flags", flags.length > 0);
    return () => document.documentElement.classList.remove("has-rep-flags");
  }, [flags.length]);

  if (repStuck !== null) {
    return (
      <p className="rep-stuck-note" role="alert">
        ⚠️ تنبيهاتك والدردشة لا تصل للمسؤول{repStuck > 0 ? ` (${repStuck} تنتظر)` : ""} - اطلب منه رسالة ربط جديدة والصقها في الإعدادات ← «🔗 المزامنة مع المسؤول».
      </p>
    );
  }
  if (!flags.length) return null;
  const reps = loadRepresentativeStore();
  // 👥 a team alert is closed on YAHYA (his Nov 7 2026 choice)
  const me = teamSelf();

  return (
    <>
      <button type="button" className="rep-flags-bar" role="alert" data-tour="rep-flags" onClick={() => setOpen(true)}>
        {flagsBarText(flags)}
      </button>
      {open && (
        <PartySheet title="🚩 التنبيهات والتحذيرات" onClose={() => setOpen(false)}>
          <ul className="rep-flags-list">
            {flags.map((f) => (
              <li key={f.id} className="rep-flags-item">
                <p className="rep-flags-who">
                  {f.repId ? `🤝 ${reps[f.repId]?.name ?? "المندوب"}` : `👤 ${f.by ?? "مسؤول"}`}
                  {f.level === "urgent" ? " · 🔴 عاجل" : f.level === "normal" ? " · 🟡 عادي" : ""} · <bdi dir="ltr">{when(f.at)}</bdi>
                </p>
                <p className="rep-flags-device">
                  📡 <strong dir="auto">{f.deviceName}</strong>
                  {f.email && f.email !== f.deviceName && (
                    <>
                      {" "}
                      · <bdi dir="ltr">{f.email}</bdi>
                    </>
                  )}
                </p>
                <p className="rep-flags-note" dir="auto">
                  📝 {f.note}
                </p>
                {f.image && <img className="rep-flags-photo" src={f.image} alt={`لقطة مع التنبيه على ${f.deviceName}`} />}
                <div className="rep-flags-actions">
                  <button
                    type="button"
                    className="dialog-secondary"
                    onClick={() => {
                      setOpen(false);
                      // a full visit: the home page reads its search only when it opens
                      window.location.assign(homeSearchHref(f.email || f.deviceName));
                    }}
                  >
                    📍 إظهار الجهاز
                  </button>
                  {canReviewFlag(f, Boolean(me), Boolean(me?.main)) ? (
                    <button
                      type="button"
                      className="dialog-primary"
                      onClick={() => {
                        const next = markOwnerFlagReviewed(loadOwnerFlags(), f.id);
                        saveOwnerFlags(next);
                        if (f.repId) void sendRepText(f.repId, repReviewedMessage(f));
                        if (!openOwnerFlags(next).length) setOpen(false);
                      }}
                    >
                      ✓ راجعته
                    </button>
                  ) : (
                    <span className="settings-hint">⏳ ينتظر أن يراجعه YAHYA</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </PartySheet>
      )}
    </>
  );
}
