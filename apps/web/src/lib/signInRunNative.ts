"use client";

/** 🔑 The phone's side of «أعد تسجيل الدخول تلقائيًا» and the message to the reps (the rules: lib/signInRun.ts). */

import { LocalBrowser } from "@starnet/local-browser-plugin";
import { bgSignInRun } from "./bgSessions";
import { newChatMessage, repConv } from "./chat";
import { postChat } from "./chatOutbox";
import { chatTargets } from "./chatTransport";
import { inLinkBg } from "./linkBackground";
import { isRunningInAndroidApp } from "./localBrowser";
import { pushMailDomain } from "./mailDomain";
import { parseSignInRun, repDevicesToTell, repSignInText, type RepAsked, type SignInJob, type SignInPlan, type SignInRun } from "./signInRun";
import { teamSelf } from "./teamSelf";

export async function readSignInRun(): Promise<SignInRun | null> {
  if (inLinkBg()) return parseSignInRun(bgSignInRun());
  if (!isRunningInAndroidApp()) return null;
  try {
    return parseSignInRun((await LocalBrowser.signInRun()).json);
  } catch {
    return null; // an older build
  }
}

/** null = started; else why not (NOT_STARTED_TEXT). */
export async function startSignInRun(jobs: SignInJob[], trial: boolean, extra: string): Promise<string | null> {
  if (!isRunningInAndroidApp()) return "unsupported";
  try {
    await pushMailDomain();
    const r = await LocalBrowser.startSignInRun({ accounts: jobs.map((j) => ({ accountId: j.id, accountName: j.name, email: j.email, password: j.password })), trial, extra });
    return r.started ? null : (r.reason ?? "refused");
  } catch {
    return "unsupported";
  }
}

export async function stopSignInRun(): Promise<void> {
  try {
    await LocalBrowser.stopSignInRun();
  } catch {
    // not running
  }
}

/** Told whenever the run moves; the returned function stops listening. */
export function onSignInRun(told: () => void): () => void {
  if (!isRunningInAndroidApp()) return () => undefined;
  const handle = LocalBrowser.addListener("signInRun", told).catch(() => null);
  return () => void handle.then((h) => h?.remove());
}

const ASKED_KEY = "starnet.repSignInAsked";

function loadAsked(): RepAsked {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(ASKED_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as RepAsked) : {};
  } catch {
    return {};
  }
}

export interface RepsTold {
  /** Rep → how many devices he was told of now. */
  told: Record<string, number>;
  /** All his devices were told in the last days. */
  before: string[];
  /** No chat with him: his phone is not linked. */
  unreachable: string[];
}

/** 🔔 «سجّل الدخول في جهازك X»: one message in each rep's chat - it rings on his phone even with his app closed. */
export async function tellReps(reps: SignInPlan["reps"], now: number = Date.now()): Promise<RepsTold> {
  const asked = loadAsked();
  const out: RepsTold = { told: {}, before: [], unreachable: [] };
  const targets = chatTargets();
  const me = teamSelf();
  for (const [repId, list] of Object.entries(reps)) {
    const tell = repDevicesToTell(list, asked[repId], now);
    if (tell.length === 0) {
      out.before.push(repId);
      continue;
    }
    const target = targets.find((t) => t.conv === repConv(repId));
    const message = target && newChatMessage({ conv: target.conv, from: "owner", by: me?.name || "المسؤول", ...(me?.id ? { member: me.id } : {}), text: repSignInText(tell.map((d) => d.name)) });
    if (!target || !message) {
      out.unreachable.push(repId);
      continue;
    }
    // not sent now = «⏳» in the chat, it goes by itself later
    await postChat(target, message);
    out.told[repId] = tell.length;
    asked[repId] = { ...Object.fromEntries(Object.entries(asked[repId] ?? {}).filter(([, at]) => now - at < 30 * 24 * 60 * 60 * 1000)), ...Object.fromEntries(tell.map((d) => [d.id, now])) };
    try {
      window.localStorage.setItem(ASKED_KEY, JSON.stringify(asked));
    } catch {
      // told again next time at worst
    }
  }
  return out;
}
