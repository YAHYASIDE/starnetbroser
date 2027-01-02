import { bytesToBase64 } from "./base64";
import { makePacer, type Pace } from "./pacer";
/**
 * Password-based encryption for the "protected backup" feature (account list + login-session
 * cookies, see accountBackup.ts). PBKDF2-SHA256 (210,000 iterations - current OWASP guidance for
 * PBKDF2-HMAC-SHA256) derives an AES-256-GCM key from the user's password; AES-GCM's built-in
 * authentication tag is what turns "wrong password" and "corrupted/tampered file" into the exact
 * same safe failure (WrongPasswordError) instead of silently decrypting garbage. Nothing here
 * ever writes to disk or logs anything - it only ever returns/accepts plain in-memory values.
 */

const PBKDF2_ITERATIONS = 210_000;
const SALT_LENGTH_BYTES = 16;
const IV_LENGTH_BYTES = 12;

export interface EncryptedBackup {
  /** Schema version of this envelope shape - bumped only if the crypto parameters below change. */
  v: 1;
  /** Base64. Not secret - PBKDF2 salts are meant to be stored alongside the ciphertext. */
  salt: string;
  /** Base64. Not secret - an AES-GCM IV is safe to store in the clear. */
  iv: string;
  /** Base64. The only part that's actually opaque without the password. */
  ciphertext: string;
  /** 1 = the plaintext was gzip-compressed before encrypting (the phone / Drive backup file only - his Dec 2 2026 «النسخة تعلّق التطبيق»). */
  z?: 1;
}

async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export class WrongPasswordError extends Error {
  constructor() {
    super("كلمة المرور غير صحيحة أو الملف تالف");
    this.name = "WrongPasswordError";
  }
}

function toBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Serializes `data` as JSON and encrypts it with a key derived from `password`. A fresh random
 * salt and IV are generated on every call, so encrypting the same data twice with the same
 * password yields different ciphertext each time - never reuse an IV across encryptions, which
 * this guarantees by construction. */
export async function encryptBackup(data: unknown, password: string, opts: { compress?: boolean } = {}): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const key = await deriveKey(password, salt);
  const raw = new TextEncoder().encode(JSON.stringify(data));
  // compressed only when asked AND the browser can (the files other apps read keep the old plain shape)
  const compress = opts.compress === true && typeof CompressionStream !== "undefined";
  const plaintext = compress ? await gzip(raw) : raw;
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plaintext as BufferSource);
  return {
    v: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
    ...(compress ? { z: 1 as const } : {}),
  };
}

/** Reverses encryptBackup. Throws WrongPasswordError - and only that error type - for either a
 * wrong password or a corrupted/tampered ciphertext; AES-GCM's authentication check makes the two
 * indistinguishable by design, so callers must never assume a caught error here means the file is
 * definitely corrupt rather than just mistyped. */
export async function decryptBackup(backup: EncryptedBackup, password: string): Promise<unknown> {
  const salt = fromBase64(backup.salt);
  const iv = fromBase64(backup.iv);
  const key = await deriveKey(password, salt);
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      fromBase64(backup.ciphertext) as BufferSource,
    );
    const bytes = new Uint8Array(plaintext);
    return JSON.parse(new TextDecoder().decode(backup.z === 1 ? await gunzip(bytes) : bytes));
  } catch {
    throw new WrongPasswordError();
  }
}

/** Base64 of `bytes` in slices of 24 KB (a multiple of 3: the pieces join into the same text) with the screen drawing between. */
export async function bytesToBase64Sliced(bytes: Uint8Array, pace?: Pace): Promise<string> {
  const pacer = makePacer(pace);
  const STEP = 3 * 0x2000;
  const pieces: string[] = [];
  for (let i = 0; i < bytes.length; i += STEP) {
    pieces.push(bytesToBase64(bytes.subarray(i, i + STEP)));
    await pacer.tick();
  }
  return pieces.join("");
}

/**
 * 🍰 His Dec 13 2026 «بناء النسخة يجمّد الشاشة» (/ 3.2-3.5 s while the daily and the Drive copies were built): the same file as
 * `JSON.stringify(encryptBackup(...))` - but the plain text arrives as `parts` (their join is the JSON), is written into the
 * compressor piece by piece (the compressor and AES run off the page's thread), and the base64 is cut in slices, with the
 * screen drawing between steps. `readEncryptedBackupFile` reads it like any other copy.
 */
export async function encryptBackupFileSliced(parts: Iterable<string>, password: string, opts: { compress?: boolean; pace?: Pace } = {}): Promise<string> {
  const pacer = makePacer(opts.pace);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const key = await deriveKey(password, salt);
  const encoder = new TextEncoder();
  const compress = opts.compress === true && typeof CompressionStream !== "undefined";
  let plain: Uint8Array;
  if (compress) {
    const stream = new CompressionStream("gzip");
    const writer = stream.writable.getWriter();
    const reader = stream.readable.getReader();
    const out: Uint8Array[] = [];
    const reading = (async () => {
      for (;;) {
        const r = await reader.read();
        if (r.done) return;
        out.push(r.value as Uint8Array);
      }
    })();
    for (const part of parts) {
      await writer.write(encoder.encode(part));
      await pacer.tick();
    }
    await writer.close();
    await reading;
    plain = concatBytes(out);
  } else {
    const out: Uint8Array[] = [];
    for (const part of parts) {
      out.push(encoder.encode(part));
      await pacer.tick();
    }
    plain = concatBytes(out);
  }
  await pacer.now();
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plain as BufferSource));
  const b64 = await bytesToBase64Sliced(ciphertext, opts.pace);
  return `{"v":1,"salt":"${toBase64(salt)}","iv":"${toBase64(iv)}","ciphertext":"${b64}"${compress ? ',"z":1' : ""}}`;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

