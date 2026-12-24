/**
 * 🔐 The reps' link seals its records (second version, his Dec 24 2026 «دقيقة وبدون البوت»). Both phones already hold the rep's code and
 * his link token: from the two, ONE slow derivation (PBKDF2) gives this rep's two keys, kept on the phone - then every record is sealed
 * in a moment. (The first version derived the key again for every message: 283 devices took minutes, and closing the app started over.)
 *
 * A record's name is never on the server: it goes there as a keyed hash (`k`), its content's fingerprint as another (`h`). The name is
 * also inside the seal and is checked when a record is opened, so a record can't be passed off as another.
 */

import { base64ToBytes, bytesToBase64 } from "./base64";
import { hashText } from "./deviceSync";

/** This rep's two keys (hex): one seals, one makes the keyed hashes. */
export interface RepLinkKeys {
  aes: string;
  mac: string;
}

/** The record can't be opened: the two phones don't hold the same code (or the record was tampered with). */
export class LinkOpenError extends Error {
  constructor(message = "رمز المندوب ليس نفسه على الهاتفين") {
    super(message);
    this.name = "LinkOpenError";
  }
}

const KEYS = "starnet.repLinkKeys";
const PBKDF2_ITERATIONS = 210_000;

/** 🔑 A short mark of his link - the token and his code (to know either changed; neither is stored twice). */
export function linkMark(token: string, code: string): string {
  return hashText(`rep-link:${token}\n${code}`);
}

const utf8 = (text: string) => new TextEncoder().encode(text) as BufferSource;
const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function deriveRepLinkKeys(repId: string, code: string, token: string): Promise<RepLinkKeys> {
  const base = await crypto.subtle.importKey("raw", utf8(`${code}#${token}`), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: utf8(`starnet-rep-v2:${repId}`), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, base, 512));
  return { aes: toHex(bits.slice(0, 32)), mac: toHex(bits.slice(32)) };
}

interface StoredKeys extends RepLinkKeys {
  mark: string;
}

/** The rep's keys, derived the first time and kept on this phone (never in a backup, never shared). A new token or code derives them anew. */
export async function repLinkKeys(repId: string, code: string, token: string): Promise<RepLinkKeys> {
  const mark = linkMark(token, code);
  let all: Record<string, StoredKeys> = {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEYS) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) all = parsed as Record<string, StoredKeys>;
  } catch {
    all = {};
  }
  const have = all[repId];
  if (have && have.mark === mark && /^[0-9a-f]{64}$/.test(have.aes) && /^[0-9a-f]{64}$/.test(have.mac)) return { aes: have.aes, mac: have.mac };
  const keys = await deriveRepLinkKeys(repId, code, token);
  try {
    window.localStorage.setItem(KEYS, JSON.stringify({ ...all, [repId]: { mark, ...keys } }));
  } catch {
    // not kept: derived again the next time
  }
  return keys;
}

const aesKeys = new Map<string, Promise<CryptoKey>>();
const macKeys = new Map<string, Promise<CryptoKey>>();

function aesOf(hex: string): Promise<CryptoKey> {
  let key = aesKeys.get(hex);
  if (!key) aesKeys.set(hex, (key = crypto.subtle.importKey("raw", fromHex(hex) as BufferSource, { name: "AES-GCM" }, false, ["encrypt", "decrypt"])));
  return key;
}

async function mac(keys: RepLinkKeys, text: string): Promise<string> {
  let key = macKeys.get(keys.mac);
  if (!key) macKeys.set(keys.mac, (key = crypto.subtle.importKey("raw", fromHex(keys.mac) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])));
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", await key, utf8(text)))).slice(0, 32);
}

/** A name's keyed hash is asked for again every round: kept in memory. */
const names = new Map<string, string>();

/** The record's place on the server (its name is never there). */
export async function recKey(keys: RepLinkKeys, name: string): Promise<string> {
  const id = `${keys.mac}|${name}`;
  let k = names.get(id);
  if (!k) {
    k = await mac(keys, `k\n${name}`);
    if (names.size > 20_000) names.clear();
    names.set(id, k);
  }
  return k;
}

/** The fingerprint of a record's content - the same on both phones for the same content. */
export function contentHash(keys: RepLinkKeys, text: string): Promise<string> {
  return mac(keys, `h\n${text}`);
}

async function pump(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
}

/** A record sealed: compressed (a session's cookies repeat at thirty addresses - 30 times smaller), then encrypted. */
export async function sealRec(keys: RepLinkKeys, name: string, value: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify({ n: name, v: value }));
  const zip = typeof CompressionStream !== "undefined";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, await aesOf(keys.aes), (zip ? await pump(raw, new CompressionStream("gzip")) : raw) as BufferSource);
  return `${zip ? "z" : "p"}.${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(sealed))}`;
}

/** Opens a record. Throws LinkOpenError when the phones' codes differ, or when the record is not the one its place says (`k`). */
export async function openRec<T = unknown>(keys: RepLinkKeys, data: string, k?: string): Promise<{ name: string; value: T }> {
  const [form, iv, sealed] = data.split(".");
  let parsed: { n?: unknown; v?: unknown };
  try {
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(iv ?? "") as BufferSource }, await aesOf(keys.aes), base64ToBytes(sealed ?? "") as BufferSource));
    parsed = JSON.parse(new TextDecoder().decode(form === "z" ? await pump(plain, new DecompressionStream("gzip")) : plain)) as typeof parsed;
  } catch {
    throw new LinkOpenError();
  }
  if (typeof parsed.n !== "string") throw new LinkOpenError();
  if (k !== undefined && (await recKey(keys, parsed.n)) !== k) throw new LinkOpenError("السجل ليس الذي يقوله مكانه");
  return { name: parsed.n, value: parsed.v as T };
}
