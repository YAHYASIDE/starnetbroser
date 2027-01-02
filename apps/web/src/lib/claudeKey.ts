/**
 * 🔑 His Claude key on this phone (never backed up or shared) - apart from lib/claudeClient.ts so a screen can ask «is there a key?» without loading the SDK
 * (his Dec 30 2026 «التطبيق بطيء جدًا»: the SDK was in the home screen's code because 🎙️ asked this).
 *
 * 🔐 On Android the key itself is in the phone's vault (lib/phoneVault.ts) and `starnet.claudeKey` only says so. Where there is no vault (the computer, a very
 * old Android, a Keystore that refuses) it stays here as before: he never loses it.
 */

import { phoneVault, type Vault } from "./phoneVault";

const KEY = "starnet.claudeKey";
const SEALED = "vault";
const looksRight = (key: string) => /^sk-ant-/.test(key);

let vault: Vault = phoneVault;
/** For the tests. */
export const useVault = (v: Vault): void => void (vault = v);

function kept(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function keep(value: string): void {
  try {
    if (value) window.localStorage.setItem(KEY, value);
    else window.localStorage.removeItem(KEY);
  } catch {
    // storage full
  }
}

/** Is there a key? At once, without reading it. */
export function hasClaudeKey(): boolean {
  const k = kept();
  return k === SEALED || looksRight(k);
}

/** The key, for one call. "" = none. */
export async function readClaudeKey(): Promise<string> {
  const k = kept();
  if (k !== SEALED) return k;
  // not opened now, or sealed by another phone: "" and the note stays, so he is told to paste it again (lib/claudeClient.ts NO_KEY)
  const a = await vault("get", "claude");
  return a.ok ? (a.value ?? "") : "";
}

/** Sealed only when the vault gives the same key back. */
async function seal(key: string): Promise<boolean> {
  if (!(await vault("set", "claude", key)).ok) return false;
  const back = await vault("get", "claude");
  return back.ok && back.value === key;
}

export async function saveClaudeKey(key: string): Promise<void> {
  const k = key.trim();
  if (!k) {
    keep("");
    await vault("remove", "claude");
    return;
  }
  keep((await seal(k)) ? SEALED : k);
}

/** A key kept the old way moves to the vault, once. */
export async function sealOldClaudeKey(): Promise<boolean> {
  const k = kept();
  if (!looksRight(k) || !(await seal(k))) return false;
  // he may have changed it while the phone was sealing
  if (kept() !== k) return false;
  keep(SEALED);
  return true;
}
