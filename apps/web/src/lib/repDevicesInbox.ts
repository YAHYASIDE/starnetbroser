"use client";

/**
 * 🔑 A rep's «أجهزتي وجلساتها» file waiting for the operator's «🔑 الأجهزة والجلسات فقط» (lib/repDevices.ts). Kept apart from
 * the changes inbox (repInbox.ts) on purpose: that one keeps only the newest file of a rep, so this one could replace his
 * waiting money items. Still encrypted with the rep's code; the newest file of each rep.
 */

export interface RepDevicesFile {
  id: string;
  repId: string;
  sentAt: string;
  receivedAt: string;
  /** Still encrypted (Starlink sessions inside) - opened only to review. */
  file: string;
  /** How many devices it carries (a number only). */
  count: number;
}

const KEY = "starnet_rep_devices_inbox_v1";
export const REP_DEVICES_EVENT = "starnet:rep-devices";

export function loadRepDevicesInbox(): RepDevicesFile[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as { files?: RepDevicesFile[] };
    return Array.isArray(parsed.files) ? parsed.files : [];
  } catch {
    return [];
  }
}

export function saveRepDevicesInbox(files: RepDevicesFile[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ files }));
    window.dispatchEvent(new Event(REP_DEVICES_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** The newest file of each rep replaces his older one. */
export function withDevicesFile(files: RepDevicesFile[], entry: RepDevicesFile): RepDevicesFile[] {
  return [...files.filter((f) => f.repId !== entry.repId), entry];
}
