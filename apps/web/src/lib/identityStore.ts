/**
 * 🪪 «بيانات التوثيق» (his Dec 2 2026 ask: Starlink's «Your Information» page filled by itself; Dec 27 2026: the same person «في كل
 * جهاز»): legal name, nationality, birth date and passport number, under «*» for every device, or under a device's id for its own. A passport number is personal data, so it lives under a PHONE-ONLY key (`starnet.`
 * prefix: never backed up, never team-synced) and is pushed to the Android shell (LocalBrowser.saveIdentity), which fills the page.
 * The document's photo is his to add on the page; a selfie is kept only natively. Pure parts tested in identityStore.test.ts.
 */

export const IDENTITY_KEY = "starnet.identity";

/** The person every device is filled with, unless it has its own. */
export const EVERY_DEVICE = "*";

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

/** Who every device is filled with: «*», else the one person he saved before for some devices when it is always the same one
 * (the same rule as the phone's `IdentityStore.pick`). */
export function everyDeviceIdentity(map: IdentityMap): Identity | undefined {
  if (hasIdentity(map[EVERY_DEVICE])) return map[EVERY_DEVICE];
  const people = Object.values(map).filter(hasIdentity);
  const key = (i: Identity) => JSON.stringify([i.name, i.nationality, i.birth, i.passport]);
  return people.length > 0 && people.every((i) => key(i) === key(people[0]!)) ? people[0] : undefined;
}

/** The devices with their own person. */
export const ownIdentityIds = (map: IdentityMap) => Object.keys(map).filter((id) => id !== EVERY_DEVICE && hasIdentity(map[id]));
