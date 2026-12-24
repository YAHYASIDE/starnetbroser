/**
 * 🔁 «المكرر» (his Nov 28 2026 «أريد أن يظهر لي المتكرر، الإيميلات أو الأسماء، وخط أو شيء يظهر أنه مكرر هنا وهنا في كل الحسابات
 * التي عند المندوبين»): two devices with the same email, or the same name, are a likely double entry (the same device added
 * twice, or one customer's device given to two reps). Found over every device that is not deleted; the statement rows of a
 * device in such a group carry a red mark with where else it is. Pure - tested in duplicateDevices.test.ts.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";

type Dev = Pick<StarlinkAccountSummary, "id" | "name" | "starlinkAccountEmail" | "expectedEmail" | "deletedAt">;

export type DupKind = "email" | "name";

export interface DupGroup {
  kind: DupKind;
  /** The shared value as it is written on the first device (for display). */
  value: string;
  ids: string[];
}

/** What a device is compared by: lower case, no spaces / marks, Arabic letter forms joined. */
export function normalizeName(text: string | undefined): string {
  return (text ?? "")
    .toLowerCase()
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ً-ْ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function deviceEmail(d: Dev): string {
  return (d.starlinkAccountEmail || d.expectedEmail || "").trim().toLowerCase();
}

/** Every email shared by 2+ devices and every name shared by 2+ devices (a name shorter than 2 characters is ignored). */
export function findDuplicates(accounts: Dev[]): DupGroup[] {
  const live = accounts.filter((a) => !a.deletedAt);
  const groups: DupGroup[] = [];
  const by = (kind: DupKind, key: (d: Dev) => string, show: (d: Dev) => string) => {
    const map = new Map<string, Dev[]>();
    for (const d of live) {
      const k = key(d);
      if (!k || (kind === "name" && k.length < 2)) continue;
      map.set(k, [...(map.get(k) ?? []), d]);
    }
    for (const list of map.values()) if (list.length > 1) groups.push({ kind, value: show(list[0]!), ids: list.map((d) => d.id) });
  };
  by("email", deviceEmail, (d) => deviceEmail(d));
  by("name", (d) => normalizeName(d.name), (d) => d.name.trim());
  return groups;
}

/** device id → the groups it is in. */
export function duplicatesByDevice(groups: DupGroup[]): Map<string, DupGroup[]> {
  const out = new Map<string, DupGroup[]>();
  for (const g of groups) for (const id of g.ids) out.set(id, [...(out.get(id) ?? []), g]);
  return out;
}

/** The mark on a device's row: «🔁 مكرر · نفس الإيميل في: جهاز B، جهاز C» (null = not duplicated). */
export function duplicateMark(deviceId: string | undefined, byDevice: Map<string, DupGroup[]>, nameOf: (id: string) => string): string | null {
  if (!deviceId) return null;
  const groups = byDevice.get(deviceId);
  if (!groups?.length) return null;
  const parts = groups.map((g) => {
    // (only the names that are written: this runs for every row of a long statement)
    const others = g.ids.filter((id) => id !== deviceId);
    return `${g.kind === "email" ? "نفس الإيميل" : "نفس الاسم"} في: ${others.slice(0, 3).map((id) => nameOf(id) || "بلا اسم").join("، ")}${others.length > 3 ? ` و${others.length - 3} أخرى` : ""}`;
  });
  return `🔁 مكرر · ${parts.join(" · ")}`;
}

/** «🔁 3 إيميلات مكررة · 2 أسماء مكررة» for the page's chip (null = none). */
export function duplicatesSummary(groups: DupGroup[]): string | null {
  const e = groups.filter((g) => g.kind === "email").length;
  const n = groups.filter((g) => g.kind === "name").length;
  if (e + n === 0) return null;
  return `🔁 ${[e ? `${e} إيميل مكرر` : "", n ? `${n} اسم مكرر` : ""].filter(Boolean).join(" · ")}`;
}
