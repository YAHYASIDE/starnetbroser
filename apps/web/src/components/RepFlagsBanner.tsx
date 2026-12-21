"use client";

import { tracked } from "@/lib/workSpans";
import { startFlagPulse } from "@/lib/linkPulse";
import { notifyPhone } from "@/lib/appEvents";
import { pushAlertWatch } from "@/lib/alertWatchRun";
import { useEffect, useState } from "react";
import { PartySheet } from "./AccountsSection";
import { loadRepresentativeStore } from "@/lib/repStore";
import { isRepWorkspace } from "@/lib/repMode";
import { loadRepCopy } from "@/lib/repCopy";
import { browserLinkStorage, isMainMember, loadLinkConfig } from "@/lib/deviceLink";
import { loadLiveSyncConfig } from "@/lib/liveSyncConfig";
import { FLAG_VISIBLE_MIN_MS, flagPollGap } from "@/lib/pollGap";
import { sendRepText, sendTelegramText } from "@/lib/telegram";
import {
  addIncomingFlags,
  canReviewFlag,
  flagsBarText,
  flagsToAnnounce,
  loadAnnouncedFlags,
  saveAnnouncedFlags,
  withAnnounced,
  loadFlagChannels,
  loadOutbox,
  loadOwnerFlags,
  markFlagSent,
  markOwnerFlagReviewed,
  openOwnerFlags,
  openFlagsOf,
  ownerFirebase,
  ownerFlagMessage,
  REP_FLAGS_CHANGED,
  repReviewedMessage,
  saveOutbox,
  saveOwnerFlags,
  unsentFlags,
  type OwnerFlag,
} from "@/lib/repFlags";
import { pullFlags, pushFlags } from "@/lib/repFlagLink";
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

/**
 * 🚩 The warnings' round while the app is open: on the rep's phone his outbox goes up (until it
 * arrives); on the operator's, every rep's channel is read - what came is kept, told on his own bot.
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
        if (rep) {
          const link = loadRepCopy()?.flagLink;
          const waiting = unsentFlags(loadOutbox());
          if (!link || waiting.length === 0) return;
          const { sent } = await pushFlags(link, waiting);
          let outbox = loadOutbox();
          for (const id of sent) outbox = markFlagSent(outbox, id);
          if (sent.length) saveOutbox(outbox);
          return;
        }
        const channels = loadFlagChannels();
        if (Object.keys(channels).length === 0) return;
        const firebase = ownerFirebase({ link: () => loadLinkConfig(browserLinkStorage()), live: loadLiveSyncConfig });
        if (!firebase) return;
        lastRound = Date.now();
        const { flags, sentAt } = await pullFlags(firebase, channels);
        if (flags.length === 0) {
          quiet += 1;
          return;
        }
        // 🔔 this phone rings for what it hasn't announced yet - even when another phone of the team read it first
        const before = loadOwnerFlags();
        const announce = flagsToAnnounce(flags, sentAt, loadAnnouncedFlags(), before);
        const { store, added } = addIncomingFlags(before, flags);
        quiet = added.length > 0 || announce.length > 0 ? 0 : quiet + 1;
        if (added.length) saveOwnerFlags(store);
        if (announce.length) saveAnnouncedFlags(withAnnounced(loadAnnouncedFlags(), announce.map((f) => f.id)));
        const reps = loadRepresentativeStore();
        const firstHere = new Set(added.map((f) => f.id));
        for (const f of announce) {
          const text = ownerFlagMessage(f, reps[f.repId]?.name ?? "");
          if (firstHere.has(f.id)) void sendTelegramText(text); // the bot once (the phone that stored it first)
          void notifyPhone(text);
        }
      } finally {
        busy = false;
      }
    };
    void tracked("تنبيهات المندوبين", round);
    // 🔴🟡 the background service watches the same channels (and the team's alerts) while the app is closed
    void pushAlertWatch(); // (a rep's phone: his chat with the operator)
    // ⚡ the operator listens to the reps' channels: a warning comes in the moment it is written
    let stopPulse: (() => void) | null = null;
    if (!rep) {
      const channels = Object.values(loadFlagChannels()).map((c) => c.spaceId);
      const firebase = ownerFirebase({ link: () => loadLinkConfig(browserLinkStorage()), live: loadLiveSyncConfig });
      if (firebase && channels.length > 0) {
        stopPulse = startFlagPulse(firebase, channels, () => {
          lastRound = Date.now();
          quiet = 0;
          void tracked("تنبيهات المندوبين", round);
        }, (state) => (live = state));
      }
    }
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
      stopPulse?.();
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
  // ⚠️ the rep's phone without his channel (an old copy): his warnings and the chat can't leave it - he must know
  const [repStuck, setRepStuck] = useState<number | null>(null);

  useEffect(() => {
    if (!isRepWorkspace()) return;
    const check = () => setRepStuck(loadRepCopy()?.flagLink ? null : unsentFlags(loadOutbox()).length);
    check();
    window.addEventListener(REP_FLAGS_CHANGED, check);
    window.addEventListener("starnet:rep-workspace", check);
    return () => {
      window.removeEventListener(REP_FLAGS_CHANGED, check);
      window.removeEventListener("starnet:rep-workspace", check);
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
        ⚠️ تنبيهاتك والدردشة لا تصل للمسؤول{repStuck > 0 ? ` (${repStuck} تنتظر)` : ""} - افتح آخر ملف نسخة أرسله لك في تيليغرام ← «فتح بـ STAR NET»، أو اطلب منه «📋 أرسل نسخته».
      </p>
    );
  }
  if (!flags.length) return null;
  const reps = loadRepresentativeStore();
  // 👥 a team alert is closed on YAHYA (his Nov 7 2026 choice)
  const link = loadLinkConfig(browserLinkStorage());
  const linked = Boolean(link?.enabled);
  const main = Boolean(link && isMainMember(link.memberId));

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
                  {canReviewFlag(f, linked, main) ? (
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
