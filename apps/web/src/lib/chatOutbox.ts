"use client";

/** 💬 What this phone writes in the conversations: kept here at once, sent (chatTransport.ts), and sent again until it arrived («⏳»). */

import { addChatMessages, CHAT_EVENT, loadChat, saveChat, type ChatMessage } from "./chat";
import { fullChatMessage } from "./chatMediaKeep";
import { chatTargets, sendChat, type ChatTarget } from "./chatTransport";

const UNSENT_KEY = "starnet.chatUnsent";

export function loadUnsent(): string[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(UNSENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveUnsent(ids: string[]): void {
  try {
    window.localStorage.setItem(UNSENT_KEY, JSON.stringify([...new Set(ids)].slice(-200)));
  } catch {
    // storage full
  }
}

/** 💬 Sends a message from this phone («⏳» until it reached the server). */
export async function postChat(target: ChatTarget, message: ChatMessage): Promise<boolean> {
  saveChat(addChatMessages(loadChat(), [message]).store);
  saveUnsent([...loadUnsent(), message.id]);
  const ok = await sendChat(target, message);
  if (ok) saveUnsent(loadUnsent().filter((id) => id !== message.id));
  window.dispatchEvent(new Event(CHAT_EVENT));
  return ok;
}

let sending = false;

/** What did not arrive goes again (one whose conversation this phone can't reach now stays «⏳»: it was not sent). */
export async function sendUnsent(): Promise<void> {
  const unsent = loadUnsent();
  if (sending || unsent.length === 0) return;
  sending = true;
  try {
    const store = loadChat();
    const targets = chatTargets();
    const done = new Set<string>();
    for (const id of unsent) {
      const m = store[id];
      const target = m && targets.find((t) => t.conv === m.conv);
      if (!m || (target && (await sendChat(target, await fullChatMessage(m))))) done.add(id);
    }
    // written meanwhile: they stay
    saveUnsent(loadUnsent().filter((id) => !done.has(id)));
    if (done.size > 0) window.dispatchEvent(new Event(CHAT_EVENT));
  } finally {
    sending = false;
  }
}
