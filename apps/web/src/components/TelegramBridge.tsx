"use client";

import { tracked } from "@/lib/workSpans";
import { businessSignature, refreshDue } from "@/lib/changeSignal";
import { useEffect } from "react";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import {
  isRepsBotConnected,
  isTelegramConnected,
  isTelegramInstant,
  pollRepsBot,
  pollTelegram,
  sendRepKeyboardOnce,
  setTelegramInstant,
  takeTelegramInbox,
  telegramConnection,
} from "@/lib/telegram";
import { answerRepMessage, answerRepStatementPdf, answerTelegramCommand, recordRepOpRating, refreshTelegramReplies } from "@/lib/telegramCommands";
import { handleRepMenuRecord } from "@/lib/repMenuRecords";

const INBOX_EVERY_MS = 3000;
const POLL_EVERY_MS = 4000;
const REPLIES_EVERY_MS = 60000;
/** The answers are rebuilt at least this often even when nothing changed (they depend on today). */
const REPLIES_MAX_AGE_MS = 10 * 60_000;

/**
 * The app's side of the Telegram bots (the data lives only on this phone).
 * - Replies with the app closed on (default): the native service reads the bots; while the app is
 *   in front it hands every message here to answer with live data, and when closed it answers
 *   from the texts prepared here (refreshed every minute and when the app goes to the background).
 * - Off: the app reads the bots itself, only while it's open.
 */
export function TelegramBridge() {
  useEffect(() => {
    if (!isRunningInAndroidApp()) return;
    let busy = false;
    let lastPoll = 0;
    let lastReplies = 0;
    let lastRefresh: { signal: ReturnType<typeof businessSignature>; at: number } | null = null;
    const anyBot = () => isTelegramConnected() || isRepsBotConnected();

    void telegramConnection().then(() => {
      if (anyBot()) void setTelegramInstant(isTelegramInstant());
      void sendRepKeyboardOnce();
    });

    const tick = async () => {
      if (busy || document.visibilityState !== "visible" || !anyBot()) return;
      busy = true;
      try {
        // The service may be off (switched off, or Android refused to start it): then the app
        // reads the bots itself while open - never nobody answering.
        const inbox = isTelegramInstant() ? await takeTelegramInbox() : { messages: [], running: false };
        for (const message of inbox.messages) {
          // 📄 «كشف PDF» under an account of «كشفي» (money bot): made and sent now.
          if (message.kind === "repStatementPdf") {
            await answerRepStatementPdf(message.data);
            continue;
          }
          // ✅ / ❌ under an operation message of the money bot (lib/repOpRatings.ts).
          if (message.kind === "repOpRating") {
            recordRepOpRating(message.data);
            continue;
          }
          if (await handleRepMenuRecord(message)) continue;
          if (message.bot === "reps") await answerRepMessage(message, message.replied);
          // 💰 The money bot is always answered by the service - here it's only recorded.
          else if (message.bot === "money") await answerRepMessage(message, true, "money");
          else if (message.bot === "alerts") continue;
          else await answerTelegramCommand(message.text);
        }
        if (inbox.running) {
          if (Date.now() - lastReplies >= REPLIES_EVERY_MS) {
            lastReplies = Date.now();
            // ⚡ his Dec 13 2026 «بوت تيليجرام 1923ms»: this rebuilt every answer from ALL the data each minute. Now only when a
            // business store changed (or 10 minutes passed: the answers also depend on today) - like the reps' statements.
            const signal = businessSignature(window.localStorage, { day: new Date().toDateString() });
            if (refreshDue(lastRefresh, signal, Date.now(), REPLIES_MAX_AGE_MS)) {
              await refreshTelegramReplies();
              lastRefresh = { signal, at: Date.now() };
            }
          }
        } else if (Date.now() - lastPoll >= POLL_EVERY_MS) {
          lastPoll = Date.now();
          if (isTelegramConnected()) for (const text of await pollTelegram()) await answerTelegramCommand(text);
          if (isRepsBotConnected()) for (const message of await pollRepsBot()) await answerRepMessage(message);
        }
      } finally {
        busy = false;
      }
    };

    // Leaving the app: hand over the freshest answers for while it's closed.
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && anyBot() && isTelegramInstant()) void refreshTelegramReplies();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const first = window.setTimeout(() => void tracked("بوت تيليجرام", tick), 2000);
    const every = window.setInterval(() => void tracked("بوت تيليجرام", tick), INBOX_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, []);
  return null;
}
