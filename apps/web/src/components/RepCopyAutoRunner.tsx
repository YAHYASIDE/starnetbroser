"use client";

import { tracked } from "@/lib/workSpans";
import { businessSignature, sameSignature } from "@/lib/changeSignal";
import { lowNetOn } from "@/lib/lowNet";
import { loadCurrencyStore } from "@/lib/currencyStore";
import { useEffect } from "react";
import { tellOwner } from "@/lib/appEvents";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { demoAccounts } from "@/lib/demoData";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { AUTO_COPY_QUIET_MS, RATES_QUIET_MS, autoCopyKey, decideAutoCopy, loadAutoCopyStates, loadSentRates, markSentRates, copyExtrasFingerprint, saveAutoCopyStates } from "@/lib/repCopyAuto";
import { flagFirebase, sendRepCopy } from "@/lib/repCopySend";
import { repNeedsFlagLink } from "@/lib/repFlags";
import { repPhoneKey } from "@/lib/repDeviceTransfer";
import { isRepWorkspace } from "@/lib/repMode";
import { listRepresentatives, loadRepresentativeStore } from "@/lib/repStore";
import { repOnLink } from "@/lib/repSyncStore";
import { loadScheduledSyncs } from "@/lib/scheduledSyncs";
import { loadRepChats } from "@/lib/telegram";

/** Every 15 s: a rate change reaches the reps within about half a minute (RATES_QUIET_MS). */
const EVERY_MS = 15_000;
/** ⚡ A round that found nothing to do and saw no business store change is not repeated for this long (his Dec 12 2026:
 * «نسخة المندوبين» froze YAHYA 1's screen 3.5 s - each round parsed his devices and compared every rep's copy). Settings
 * that are not business stores (a rep's newly linked phone) are picked up by the next full round. */
const FULL_EVERY_MS = 3 * 60_000;

/** 📤 «نسخة المندوب تلقائيًا» (lib/repCopyAuto.ts): once a minute while the app is open, each rep
 * whose copy is out of date and unchanged for 10 minutes gets his copy through the reps bot - only a rep whose phone is not linked yet. */
export function RepCopyAutoRunner() {
  useEffect(() => {
    if (!isRunningInAndroidApp() || isRepWorkspace()) return;
    let busy = false;
    // 🚩 a rep whose phone hasn't got his warnings' channel gets one copy at once (even with the
    // automatic copy off) - tried again at most every 10 minutes.
    const linkTried: Record<string, number> = {};
    let lastSignal: ReturnType<typeof businessSignature> | null = null;
    let settledAt = 0;
    const tick = async () => {
      if (busy) return;
      // 📶 weak internet (his button): the automatic copies wait
      if (lowNetOn()) return;
      // ⚡ nothing pending, no business store written, and a full round ran lately: nothing to look at
      const signal = businessSignature(window.localStorage);
      if (settledAt > 0 && Date.now() - settledAt < FULL_EVERY_MS && sameSignature(lastSignal, signal)) return;
      busy = true;
      try {
        const hasFirebase = flagFirebase() !== null;
        const auto = loadScheduledSyncs().repCopy;
        if (!auto && !hasFirebase) return;
        const accounts = loadDemoAccounts(demoAccounts);
        const chats = loadRepChats();
        const states = loadAutoCopyStates();
        const next: typeof states = {};
        const now = Date.now();
        let first = true;
        for (const rep of listRepresentatives(loadRepresentativeStore())) {
          // ⚡ one rep at a time - the screen gets a turn between them (a copy is built per rep)
          if (!first) await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
          first = false;
          // 🔗 his phone is on the link: everything reaches it by itself, no copy goes through the bot (his Dec 24 2026 «بدون البوت»)
          if (repOnLink(rep.id)) continue;
          // Only by the bot, to his own linked phone - never the share sheet.
          if (!chats[rep.id] || !repPhoneKey(rep.id)) continue;
          if (repNeedsFlagLink(rep.id, hasFirebase) && now - (linkTried[rep.id] ?? 0) > 10 * 60_000) {
            linkTried[rep.id] = now;
            const sent = await sendRepCopy(rep, accounts);
            if (sent.ok) await tellOwner(`🚩 أُرسلت نسخة ${rep.name} وحدها - تحذيراته تصلك الآن`);
            continue;
          }
          if (!auto) {
            if (states[rep.id]) next[rep.id] = states[rep.id]!;
            continue;
          }
          // 💱 a rate he changed goes out too (his Nov 18 2026 ask); the first time, today's rates are only recorded
          const sentRates = loadSentRates();
          const rates = copyExtrasFingerprint(loadCurrencyStore(), accounts, rep.id);
          if (sentRates[rep.id] === undefined) markSentRates(rep.id, rates);
          // 💱 a rate / pin change goes out within seconds, a device change after 10 quiet minutes
          const ratesMoved = sentRates[rep.id] !== undefined && sentRates[rep.id] !== rates;
          const step = decideAutoCopy(states[rep.id], autoCopyKey(accounts, rep.id, undefined, rates, sentRates[rep.id] ?? rates), now, ratesMoved ? RATES_QUIET_MS : AUTO_COPY_QUIET_MS);
          if (step.state) next[rep.id] = step.state;
          if (!step.send) continue;
          const sent = await sendRepCopy(rep, accounts);
          if (sent.ok) {
            delete next[rep.id];
            await tellOwner(`📤 أُرسلت نسخة ${rep.name} وحدها (${sent.devices} جهاز)`);
          } else if (step.state) {
            next[rep.id] = { ...step.state, failedAt: now };
          }
        }
        saveAutoCopyStates(next);
        // settled = no copy waiting for its quiet time and none failed: the next rounds can skip until a store changes
        if (Object.keys(next).length === 0) {
          lastSignal = signal;
          settledAt = Date.now();
        } else {
          settledAt = 0;
        }
      } finally {
        busy = false;
      }
    };
    const first = window.setTimeout(() => void tracked("نسخة المندوبين", tick), 8000);
    const timer = window.setInterval(() => void tracked("نسخة المندوبين", tick), EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
