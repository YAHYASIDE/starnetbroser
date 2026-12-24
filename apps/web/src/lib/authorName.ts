/**
 * ✍️ The name this phone writes on what it records (lib/authorMark.ts): on a rep's phone his name; on a phone of the
 * team its name in the link («اسم هذا الهاتف (يظهر على ما يسجّله)» - Cloudflare, else the older Firebase link). The
 * last name found is remembered, so a phone taken off the link keeps signing with it. Reads the stored settings directly
 * (no link / rep modules) so every store can call it.
 */

const CF_CONFIG = "starnet.cfSync";
const LINK_CONFIG = "starnet.deviceLink";
const REP_BASE = "starnet.repBase";
const REP_COPY = "starnet_rep_copy_v1";
/** The last name found (a phone setting - not backed up, not shared). */
export const AUTHOR_NAME_KEY = "starnet.authorName";

function nameIn(raw: string | null, field: string): string {
  if (!raw) return "";
  try {
    const v = (JSON.parse(raw) as Record<string, unknown> | null)?.[field];
    return typeof v === "string" ? v.trim() : "";
  } catch {
    return "";
  }
}

/** Pure: which name wins, from the stored texts. */
export function pickAuthorName(read: (key: string) => string | null): string {
  if (read(REP_BASE) !== null) {
    const rep = nameIn(read(REP_COPY), "repName");
    if (rep) return rep;
  }
  return nameIn(read(CF_CONFIG), "name") || nameIn(read(LINK_CONFIG), "name");
}

export function currentAuthor(): string {
  if (typeof window === "undefined") return "";
  try {
    const ls = window.localStorage;
    const found = pickAuthorName((k) => ls.getItem(k));
    if (found) {
      if (ls.getItem(AUTHOR_NAME_KEY) !== found) ls.setItem(AUTHOR_NAME_KEY, found);
      return found;
    }
    return (ls.getItem(AUTHOR_NAME_KEY) ?? "").trim();
  } catch {
    return "";
  }
}
