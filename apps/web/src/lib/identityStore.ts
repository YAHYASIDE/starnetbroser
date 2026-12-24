/**
 * 🪪 «بيانات التوثيق» (his Dec 2 2026 ask: Starlink's «Your Information» page filled by itself, per device): each device's legal name,
 * nationality, birth date and passport number. A passport number is personal data, so it lives under a PHONE-ONLY key (`starnet.`
 * prefix: never backed up, never team-synced) and is pushed to the Android shell (LocalBrowser.saveIdentity), which fills the page.
 * The passport photo and the selfie are kept only natively (one of each). Pure parts tested in identityStore.test.ts.
 */

export const IDENTITY_KEY = "starnet.identity";

export interface Identity {
  /** As on the passport (Latin capitals). */
  name: string;
  nationality: string;
  /** yyyy-mm-dd */
  birth: string;
  passport: string;
}

export type IdentityMap = Record<string, Identity>;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const isBirth = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function cleanIdentity(raw: unknown): Identity {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const birth = text(r.birth, 10);
  return {
    name: text(r.name, 80).replace(/\s+/g, " ").toUpperCase(),
    nationality: text(r.nationality, 60),
    birth: isBirth(birth) ? birth : "",
    passport: text(r.passport, 30).replace(/\s+/g, "").toUpperCase(),
  };
}

/** Enough to fill something: a name or a passport number. */
export const hasIdentity = (i: Identity | undefined): i is Identity => !!i && (i.name !== "" || i.passport !== "");

export function cleanIdentityMap(raw: unknown): IdentityMap {
  const out: IdentityMap = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const i = cleanIdentity(v);
    if (hasIdentity(i)) out[id] = i;
  }
  return out;
}

/** The JSON the native side keeps. */
export const identityJson = (map: IdentityMap) => JSON.stringify(cleanIdentityMap(map));

export function loadIdentityMap(): IdentityMap {
  if (typeof window === "undefined") return {};
  try {
    return cleanIdentityMap(JSON.parse(window.localStorage.getItem(IDENTITY_KEY) ?? "{}"));
  } catch {
    return {};
  }
}

export function saveIdentityMap(map: IdentityMap): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(IDENTITY_KEY, identityJson(map));
}

/** The map with one device's identity set (an empty one removes it). */
export function withIdentity(map: IdentityMap, accountId: string, raw: unknown): IdentityMap {
  const next = { ...map };
  const i = cleanIdentity(raw);
  if (hasIdentity(i)) next[accountId] = i;
  else delete next[accountId];
  return next;
}
