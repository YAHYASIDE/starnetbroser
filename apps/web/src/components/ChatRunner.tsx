"use client";

import { LOW_NET_CHAT_RETRY_MS, lowNetOn } from "@/lib/lowNet";
import { namedInterval } from "@/lib/workSpans";
import { useEffect } from "react";
import { CHAT_EVENT, isMine, loadChat, messagesOf, saveChatSeen } from "@/lib/chat";
import { ANNOUNCE_MS, CHAT_LIVE_EVENT, chatSide, ring, takeChatMessages } from "@/lib/chatIncoming";
import { chatTargets, listenChat, listenChatReads } from "@/lib/chatTransport";
import { postChat, sendUnsent } from "@/lib/chatOutbox";
import { stashChatMedia } from "@/lib/chatMediaKeep";
import { postNewOpCards } from "@/lib/chatOpsSend";
import { DOCS_WHO_EVENT } from "@/lib/docsState";
import { TEAM_FIREBASE_EVENT } from "@/lib/teamFirebase";
import { teamMemberName } from "./TeamFlagSheet";
import { shouldRing } from "@/lib/callSignal";

const FIRST_LOOK_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * 💬 The chat while the app is open: what couldn't go out goes again every 15 s, a call that came while the phone slept still rings, new
 * operations become cards. What comes in over Cloudflare comes with DocsRunner; here are only the listeners of the older Firebase way, for the
 * conversations that still need it (lib/chatTransport.ts).
 */
export function ChatRunner() {
  useEffect(() => {
    const stops = new Map<string, () => void>();
    const start = () => {
      const old = chatTargets().filter((t) => t.fb);
      const wanted = new Set(old.map((t) => `${t.conv}|${t.fb!.spaceId}`));
      for (const [k, stop] of stops) {
        if (wanted.has(k)) continue;
        stop();
        stops.delete(k);
      }
      for (const { conv, fb, main } of old) {
        const k = `${conv}|${fb!.spaceId}`;
        if (stops.has(k)) continue;
        const last = messagesOf(loadChat(), conv).at(-1)?.at;
        const since = last ? last - ANNOUNCE_MS : Date.now() - FIRST_LOOK_MS;
        const stopReads = listenChatReads(fb!, (who, at) => saveChatSeen(conv, who, at));
        const stopChat = listenChat(
          conv,
          fb!,
          since,
          (messages) => void takeChatMessages(messages),
          (live) => main === "fb" && window.dispatchEvent(new CustomEvent(CHAT_LIVE_EVENT, { detail: { conv, live } })),
        );
        stops.set(k, () => {
          stopReads();
          stopChat();
        });
      }
    };
    let lastRetry = 0;
    const retry = async (force = false) => {
      // 📶 weak internet (his button): unsent messages are tried once a minute
      if (!force && lowNetOn() && Date.now() - lastRetry < LOW_NET_CHAT_RETRY_MS) return;
      lastRetry = Date.now();
      await sendUnsent();
    };
    // 📞 back in the app: a call that came while it slept still rings if it's still ringing (CallManager checks)
    const ringMissed = () => {
      const now = Date.now();
      const side = chatSide();
      for (const m of Object.values(loadChat())) if (m.call && !m.deleteOf && shouldRing(m, isMine(m, side), now)) ring(m);
    };
    start();
    void retry(true);
    const firstLook = window.setTimeout(ringMissed, 1500); // opened from the call notification: CallManager is listening by then
    // 💳 new money operations → cards in each rep's conversation (the reference phone; chatOpsSend.ts)
    const by = () => {
      const n = teamMemberName();
      return n === "أنا" ? "المسؤول" : n;
    };
    const cards = () => !lowNetOn() && void postNewOpCards(postChat, by(), chatSide().memberId || undefined).catch(() => undefined);
    const firstCards = window.setTimeout(cards, 20_000);
    const cardsTimer = namedInterval("بطاقات العمليات (محادثة)", cards, 60_000);
    const timer = namedInterval("محادثة الفريق (إعادة)", () => retry(), 15_000);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      start();
      void retry();
      ringMissed();
    };
    document.addEventListener("visibilitychange", onVisible);
    // 👥 the older way starts or stops being needed (his switch, or a phone came to the new way)
    window.addEventListener(TEAM_FIREBASE_EVENT, start);
    window.addEventListener(DOCS_WHO_EVENT, start);
    // 💾 pictures / voices / files move to their own store a moment after they're saved (nothing is ever dropped)
    let stashTimer = 0;
    const onChat = () => {
      window.clearTimeout(stashTimer);
      stashTimer = window.setTimeout(() => void stashChatMedia(), 1500);
    };
    window.addEventListener(CHAT_EVENT, onChat);
    onChat();
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(firstLook);
      window.clearTimeout(firstCards);
      window.clearInterval(cardsTimer);
      window.clearTimeout(stashTimer);
      window.removeEventListener(CHAT_EVENT, onChat);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(TEAM_FIREBASE_EVENT, start);
      window.removeEventListener(DOCS_WHO_EVENT, start);
      for (const stop of stops.values()) stop();
    };
  }, []);
  return null;
}
