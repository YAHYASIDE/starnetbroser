"use client";

/**
 * 💬 What came into the conversations - whichever way it came (Cloudflare: docsRound.ts, or the older Firebase listener: ChatRunner): kept,
 * and told once - a call rings, a card's answer is recorded, a message is announced unless its conversation is on the screen.
 */

import { notifyPhone } from "./appEvents";
import { CALL_INCOMING_EVENT, shouldRing } from "./callSignal";
import { addChatMessages, chatNotification, isMine, loadChat, saveChat, type ChatMessage, type ChatSide } from "./chat";
import { loadChatListPrefs } from "./chatList";
import { recordChatRating } from "./chatOpsSend";
import { isRepWorkspace } from "./repMode";
import { teamSelf } from "./teamSelf";

/** The chat page on the screen now, and the conversation open in it - no notification for that one, and the look is every few seconds. */
export const chatView: { open: boolean; conv: string | null } = { open: false, conv: null };
/** Fired with { conv, live } when a conversation can be followed / can't. */
export const CHAT_LIVE_EVENT = "starnet:chat-live";
/** Asks for one look now (the chat page opened) - components/DocsRunner.tsx. */
export const DOCS_NOW_EVENT = "starnet:docs-now";

/** A message older than this is not announced (it came late: the phone was off). */
export const ANNOUNCE_MS = 10 * 60 * 1000;

/** This phone in the conversations. */
export function chatSide(): ChatSide {
  if (isRepWorkspace()) return { rep: true, memberId: "" };
  const me = teamSelf();
  return { rep: false, memberId: me?.id ?? "", ...(me?.was ? { was: me.was } : {}) };
}

/** 📞 A call message rings here (CallManager: the phone's ringtone + a full-screen call notification). */
export function ring(m: ChatMessage): void {
  window.dispatchEvent(new CustomEvent(CALL_INCOMING_EVENT, { detail: { conv: m.conv, id: m.call!.id, by: m.by } }));
}

/** False = the phone had no room to keep them (they are taken again later, and told then). */
export function takeChatMessages(messages: ChatMessage[], now: number = Date.now()): boolean {
  const { store, added } = addChatMessages(loadChat(), messages);
  if (added.length === 0) return true;
  if (!saveChat(store)) return false;
  const side = chatSide();
  for (const m of added) {
    if (m.deleteOf) continue; // a «delete for everyone» - never announced
    // 💳 the rep's «✅ / ❌» on a card → the same ratings as the money bot's buttons
    if (m.opRate) {
      if (!side.rep) recordChatRating(m);
      if (!m.text) continue; // «✅ جيد» stays quiet
    }
    const mine = isMine(m, side);
    if (m.call && shouldRing(m, mine, now)) {
      ring(m);
      continue;
    }
    if (mine || chatView.conv === m.conv || now - m.at > ANNOUNCE_MS) continue;
    if (loadChatListPrefs().muted.includes(m.conv)) continue; // 🔕
    void notifyPhone(chatNotification(m), "/chat");
  }
  return true;
}
