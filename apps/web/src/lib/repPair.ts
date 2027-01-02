"use client";

/**
 * 🔗 A rep's phone is linked with ONE message, without the bot (his Dec 24 2026 «دقيقة وبدون البوت»): the operator taps «🔗 اربط هاتفه», the
 * rep gets it on WhatsApp, copies it, and pastes it on the first page of his app. His devices then arrive by themselves (repLinkPhone.ts).
 *
 * What the message carries is a random secret and the server's address - nothing else. The rep's token and code wait on the server sealed with
 * that secret (the server never sees it), for ONE phone, for 48 hours: the message is worth nothing afterwards, and a second phone that opens
 * it is refused. The token a rep already has is kept: his other link (the first version of the app) goes on working meanwhile.
 *
 * The code of the message: `STARNET-REP-` + base64url of [1 version][16 secret][4 which rep][4 check][the server's host].
 */

import { base64ToBytes, bytesToBase64 } from "./base64";
import { cfCall, cleanWorkerUrl, loadCfConfig, sha256Hex, type CfResult } from "./cfSync";
import { browserLinkStorage, loadLinkConfig } from "./deviceLink";
import type { FetchFn } from "./firestoreRest";
import { timedFetch } from "./lowNet";
import { flagLinkFor } from "./repCopySend";
import { loadRepCopy, saveRepCopy, type RepCopy } from "./repCopy";
import { ensureRepDeviceCode, formatRepDeviceCode, loadRepMode, saveRepMode } from "./repDeviceTransfer";
import { markFlagLinkSent, type FlagLink } from "./repFlags";
import { linkAgain, REP_LINK_NOW_EVENT, repPhoneId } from "./repLinkState";
import { loadRepresentativeStore } from "./repStore";
import { giveOwnBack } from "./repOwnKeep";
import { issueRepSync } from "./repSyncRun";
import { loadRepSyncTokens, type ServerRepInfo } from "./repSyncStore";
import { ACCOUNTS_KEY, hasRepWorkspace } from "./repWorkspace";
import { APK_DOWNLOAD_URL } from "./appUpdate";

const PREFIX = "STARNET-REP-";
const VERSION = 1;
const HEAD = 25;
/** How long a code waits for the rep's phone. */
export const PAIR_MS = 48 * 3_600_000;

// ---------------------------------------------------------------- the code (pure)

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** A short mark of the bytes: a code that was not copied whole is told so, instead of «no such code». */
function check(bytes: Uint8Array): Uint8Array {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return new Uint8Array([h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255]);
}

/** Which rep a code is for, without saying it: a phone that is another rep's refuses it before asking the server. */
export async function repMark(repId: string): Promise<string> {
  return (await sha256Hex(`starnet-rep:${repId}`)).slice(0, 8);
}

export interface PairCode {
  url: string;
  /** Hex. */
  secret: string;
  who: string;
}

export function pairCode(url: string, secret: Uint8Array, who: string): string {
  const host = new TextEncoder().encode(url.replace(/^https:\/\//i, ""));
  const body = new Uint8Array(1 + 16 + 4 + host.length);
  body[0] = VERSION;
  body.set(secret.slice(0, 16), 1);
  for (let i = 0; i < 4; i++) body[17 + i] = parseInt(who.slice(i * 2, i * 2 + 2), 16);
  body.set(host, 21);
  const out = new Uint8Array(HEAD + host.length);
  out.set(body.slice(0, 21));
  out.set(check(body), 21);
  out.set(host, HEAD);
  return PREFIX + bytesToBase64(out).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The code inside whatever he pasted (the whole message, or the code alone). «none» = no code in it · «cut» = not all of it. */
export function readPairCode(text: string): PairCode | "none" | "cut" {
  // the marks some phones add around left-to-right text inside an Arabic message
  const plain = text.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "");
  const at = plain.toUpperCase().lastIndexOf(PREFIX);
  if (at < 0) return "none";
  const code = /^[A-Za-z0-9_-]*/.exec(plain.slice(at + PREFIX.length))![0];
  try {
    const b64 = code.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = base64ToBytes(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    if (bytes.length <= HEAD || bytes[0] !== VERSION) return "cut";
    const body = new Uint8Array(bytes.length - 4);
    body.set(bytes.slice(0, 21));
    body.set(bytes.slice(HEAD), 21);
    if (hex(check(body)) !== hex(bytes.slice(21, HEAD))) return "cut";
    const url = cleanWorkerUrl(new TextDecoder().decode(bytes.slice(HEAD)));
    return url ? { url, secret: hex(bytes.slice(1, 17)), who: hex(bytes.slice(17, 21)) } : "cut";
  } catch {
    return "cut";
  }
}

/** What the rep receives on WhatsApp. */
export function pairMessage(repName: string, code: string): string {
  return [
    `🔗 مرحبًا ${repName}، هذا ربط هاتفك بتطبيق STAR NET.`,
    "",
    "1️⃣ ثبّت التطبيق أو حدّثه من هنا:",
    APK_DOWNLOAD_URL,
    "2️⃣ انسخ هذه الرسالة كلها.",
    "3️⃣ افتح التطبيق واضغط «الصق كود الربط» في الصفحة الأولى.",
    "(هاتفك مربوط من قبل؟ من الإعدادات ← «🔗 المزامنة مع المسؤول»)",
    "",
    code,
    "",
    "أجهزتك تصل وحدها بعدها. الكود لهاتفك أنت فقط ويعمل يومين - لا ترسله لأحد.",
  ].join("\n");
}

/** His phone is linked already and only his app is old: the update is enough (no code, no new link). */
export function updateMessage(repName: string): string {
  return [
    `📲 مرحبًا ${repName}، حدّث تطبيق STAR NET من هذا الرابط:`,
    APK_DOWNLOAD_URL,
    "",
    "ثبّته فوق القديم، ولا تحذف القديم.",
    "ثم افتح التطبيق واتركه مفتوحًا دقيقة - أجهزتك وجلساتها تصل وحدها بعدها، بلا بوت وبلا ملفات.",
  ].join("\n");
}

// ---------------------------------------------------------------- sealing what waits on the server

interface PairData {
  v: 1;
  token: string;
  code: string;
  repId: string;
  repName: string;
  percent: number;
  /** 🚩 The channel of his warnings and the chat. */
  flagLink?: FlagLink;
}

const pairId = (secret: string) => sha256Hex(`starnet-rep-pair:${secret}`);

/** The secret is random and long: one hash of it is a key. */
async function pairKey(secret: string): Promise<CryptoKey> {
  const bits = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`starnet-rep-pair-key:${secret}`));
  return crypto.subtle.importKey("raw", bits, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function sealPair(secret: string, data: PairData): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await pairKey(secret), new TextEncoder().encode(JSON.stringify(data)));
  return `${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(sealed))}`;
}

async function openPair(secret: string, text: string): Promise<PairData | null> {
  try {
    const [iv, sealed] = text.split(".");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(iv ?? "") as BufferSource }, await pairKey(secret), base64ToBytes(sealed ?? "") as BufferSource);
    const d = JSON.parse(new TextDecoder().decode(plain)) as Partial<PairData>;
    return typeof d.token === "string" && typeof d.code === "string" && formatRepDeviceCode(d.code) && typeof d.repId === "string" && d.repId ? (d as PairData) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- the operator

/** `elsewhere`: his phone is linked by another phone of the team, and this one did not get that link yet. */
export type PairMade = { ok: true; message: string; exp: string } | { ok: false; message: string; elsewhere?: true };

const SERVER_OLD = "خادم المزامنة لم يتحدّث بعد - أعد المحاولة بعد دقائق";

/** The last message made for him: still waiting for his phone (until `exp`), or taken. Null = none, or the server did not answer. */
export async function pairState(repId: string, opts: { fetchFn?: FetchFn } = {}): Promise<{ exp: string; takenAt: string | null } | null> {
  const cfg = loadCfConfig(browserLinkStorage());
  if (!cfg?.url || !cfg.secret) return null;
  const got = await cfCall<{ pair: { exp: string; takenAt: string | null } | null }>(cfg, "GET", "/v1/r2/pair", opts.fetchFn ?? timedFetch, { query: { repId } });
  return got.ok ? got.value.pair : null;
}

/**
 * «🔗 اربط هاتفه»: the message to send him. Any phone of the team can make it; a newer one closes the one before. His token is made only when
 * he has none (or it was cancelled).
 */
export async function makeRepPair(repId: string, opts: { fetchFn?: FetchFn; renew?: boolean } = {}): Promise<PairMade> {
  const fetchFn = opts.fetchFn ?? timedFetch;
  const cfg = loadCfConfig(browserLinkStorage());
  if (!cfg?.url || !cfg.secret) return { ok: false, message: "فعّل مزامنة Cloudflare على هذا الهاتف أولًا (الإعدادات ← النسخ)" };
  const rep = loadRepresentativeStore()[repId];
  if (!rep) return { ok: false, message: "المندوب غير موجود" };
  // a new token stops the phone he works with: never made only because this phone did not hear of his link yet
  if (!loadRepSyncTokens()[repId] && !opts.renew) {
    const got = await cfCall<{ reps: ServerRepInfo[] }>(cfg, "GET", "/v1/r2/reps", fetchFn);
    if (!got.ok) return { ok: false, message: got.code === "not_found" ? SERVER_OLD : got.message };
    if (got.value.reps.some((r) => r.repId === repId && !r.revoked)) return { ok: false, elsewhere: true, message: `ربط ${rep.name} موجود على هاتف آخر من هواتفك ولم يصل هذا الهاتف بعد - يصل مع مزامنة الفريق خلال دقائق` };
  }
  const code = ensureRepDeviceCode(repId);
  const flagLink = flagLinkFor(repId);
  const send = async (): Promise<{ got: CfResult<{ exp: string }>; text: string }> => {
    // 🗂️ what only his broken phone had waits for the new one before the message that links it exists
    const own = await giveOwnBack(repId);
    if (!own.ok) return { got: { ok: false, code: "network", status: 0, message: own.message }, text: "" };
    const secret = crypto.getRandomValues(new Uint8Array(16));
    const data: PairData = { v: 1, token: loadRepSyncTokens()[repId] ?? "", code, repId, repName: rep.name, percent: rep.commissionPercent, ...(flagLink ? { flagLink } : {}) };
    const got = await cfCall<{ exp: string }>(cfg, "POST", "/v1/r2/pair", fetchFn, { body: { id: await pairId(hex(secret)), repId, data: await sealPair(hex(secret), data), ms: PAIR_MS } });
    return { got, text: pairMessage(rep.name, pairCode(cfg.url, secret, await repMark(repId))) };
  };
  const issue = () => issueRepSync(repId);
  let fresh = false;
  if (!loadRepSyncTokens()[repId]) {
    const made = await issue();
    if (!made.ok) return made;
    fresh = true;
  }
  let sent = await send();
  // cancelled from another phone, and this one did not hear of it yet
  if (!sent.got.ok && sent.got.code === "no_token" && !fresh) {
    const made = await issue();
    if (!made.ok) return made;
    sent = await send();
  }
  if (!sent.got.ok) return { ok: false, message: sent.got.code === "not_found" ? SERVER_OLD : sent.got.message };
  if (flagLink) markFlagLinkSent(repId, flagLink.spaceId);
  return { ok: true, message: sent.text, exp: sent.got.value.exp };
}

// ---------------------------------------------------------------- the rep's phone

/** This phone is one of the team's. */
const isTeamPhone = (): boolean => {
  const storage = browserLinkStorage();
  return Boolean(loadCfConfig(storage)?.secret || loadLinkConfig(storage));
};

/** How many devices of its own a phone has (the samples a new app shows are nobody's). */
function ownDevices(): number {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(ACCOUNTS_KEY) ?? "[]");
    return Array.isArray(list) ? (list as { id?: unknown; deletedAt?: string }[]).filter((a) => a && !a.deletedAt && !String(a.id).startsWith("demo-")).length : 0;
  } catch {
    return 0;
  }
}

/** A phone with nothing on it: nobody's yet. */
export const phoneIsEmpty = (): boolean => !loadRepMode() && !hasRepWorkspace() && !isTeamPhone() && ownDevices() === 0;

/** 🛑 A rep's link replaces the devices of the phone it is opened on: never on a phone of the operator, or one with data of its own. */
export async function pairRefusal(who: string): Promise<string | null> {
  if (isTeamPhone()) return "🛑 هذا هاتف من هواتف المسؤول وفيه بياناته - يُفتح الكود على هاتف المندوب فقط";
  if (loadRepMode()) {
    const copy = loadRepCopy();
    return copy && (await repMark(copy.repId)) !== who ? `🛑 هذا الهاتف مربوط باسم «${copy.repName}» - اخرج من وضع المندوب أولًا (الإعدادات) ثم الصق الكود` : null;
  }
  if (hasRepWorkspace()) return null;
  const devices = ownDevices();
  // starts with words, not a digit (a leading number jumps to the wrong side in Arabic text)
  return devices > 0 ? `🛑 على هذا الهاتف أجهزة مسجّلة من قبل (${devices}) ليست لمندوب مربوط، والربط يستبدلها - لم يُربط. استعمل هاتف المندوب نفسه` : null;
}

export type PairTaken = { ok: true; repName: string } | { ok: false; message: string };

/** The rep pasted the message: this phone becomes his. His devices come at the next round of the link (asked for at once). */
export async function takeRepPair(text: string, opts: { fetchFn?: FetchFn; now?: Date } = {}): Promise<PairTaken> {
  const code = readPairCode(text);
  if (code === "none") return { ok: false, message: "لا كود في ما لصقته - انسخ رسالة المسؤول كلها ثم الصقها هنا" };
  if (code === "cut") return { ok: false, message: "الكود ناقص - انسخ الرسالة كلها (ضغطة طويلة عليها ← نسخ) ثم الصقها هنا" };
  const refused = await pairRefusal(code.who);
  if (refused) return { ok: false, message: refused };
  const phone = await repPhoneId();
  if (!phone) return { ok: false, message: "ذاكرة الهاتف لا تحفظ شيئًا - أفرغ مساحة ثم أعد المحاولة" };
  const got = await cfCall<{ data: string }>({ url: code.url, secret: "" }, "POST", "/v1/pair", opts.fetchFn ?? timedFetch, { body: { id: await pairId(code.secret), phone } });
  if (!got.ok) return { ok: false, message: got.code === "network" ? "لا اتصال - تأكد من الإنترنت ثم أعد المحاولة، الكود ما زال صالحًا" : got.message };
  const data = await openPair(code.secret, got.value.data);
  if (!data) return { ok: false, message: "تعذّر فتح الكود - اطلب من المسؤول كودًا جديدًا" };
  const before = loadRepCopy();
  const same = before?.repId === data.repId ? before : null;
  const next: RepCopy = {
    ...(same ?? { repId: data.repId, devices: [], rates: {}, sentAt: (opts.now ?? new Date()).toISOString() }),
    repName: data.repName,
    commissionPercent: data.percent,
    repSync: { url: code.url, token: data.token },
    ...(data.flagLink ? { flagLink: data.flagLink } : {}),
  };
  if (!saveRepCopy(next)) return { ok: false, message: "ذاكرة الهاتف ممتلئة - أفرغ مساحة ثم الصق الكود من جديد (ما زال صالحًا على هذا الهاتف)" };
  linkAgain();
  saveRepMode({ code: data.code, name: data.repName });
  window.dispatchEvent(new Event(REP_LINK_NOW_EVENT));
  return { ok: true, repName: data.repName };
}
