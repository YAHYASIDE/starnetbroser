/**
 * 🔐 Secrets kept by the phone itself (PhoneVault.java): sealed with a key made inside Android's Keystore, which no page, backup or copy of the app's files can
 * read. Two ways to the same place: the app's page through the plugin, the hidden page through its bridge.
 */

import { LocalBrowser } from "@starnet/local-browser-plugin";
import { isRunningInAndroidApp } from "./localBrowser";

export type VaultName = "claude";

export interface VaultAnswer {
  ok: boolean;
  /** get: the secret; null = there is none, or this phone can no longer open it. */
  value?: string | null;
}

export type Vault = (op: "get" | "set" | "remove", name: VaultName, value?: string) => Promise<VaultAnswer>;

interface Bridge {
  phoneSecret?(op: string, name: string, value: string): string;
}

const NO: VaultAnswer = { ok: false };

export const phoneVault: Vault = async (op, name, value = "") => {
  try {
    const bridge = typeof window === "undefined" ? undefined : (window as unknown as { StarnetLinkBg?: Bridge }).StarnetLinkBg;
    if (typeof bridge?.phoneSecret === "function") return JSON.parse(bridge.phoneSecret(op, name, value)) as VaultAnswer;
    if (!isRunningInAndroidApp()) return NO;
    return await LocalBrowser.phoneSecret({ op, name, value });
  } catch {
    return NO;
  }
};
