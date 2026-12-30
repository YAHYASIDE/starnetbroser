/**
 * 🔑 His Claude key on this phone (`starnet.claudeKey`, never backed up or shared) - apart from lib/claudeClient.ts so a
 * screen can ask «is there a key?» without loading the SDK (his Dec 30 2026 «التطبيق بطيء جدًا»: the SDK was in the home
 * screen's code because 🎙️ asked this).
 */

const KEY = "starnet.claudeKey";

export function loadClaudeKey(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveClaudeKey(key: string): void {
  try {
    if (key.trim()) window.localStorage.setItem(KEY, key.trim());
    else window.localStorage.removeItem(KEY);
  } catch {
    // storage full
  }
}

export function hasClaudeKey(): boolean {
  return /^sk-ant-/.test(loadClaudeKey());
}
