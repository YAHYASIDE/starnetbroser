/**
 * 🔴🟡 The alerts while the app is closed (his Nov 7 2026 question «هل تأتي والتطبيق مقفول؟» and his choice «نعم، عبر خدمة
 * الخلفية»). The phone's background service («رد البوت والتطبيق مغلق», AlertWatch.java) looks every minute or two. Since Dec 24 2026 on the
 * operator's Cloudflare (`cf`): one question about all the conversations, the reps' warnings and the team's alerts - «what is there after N»,
 * without the contents - and it reads only what it is going to tell. And as long as someone still writes on the older Firebase (chatTransport.ts):
 *  - every rep's warnings channel (`starnet/{space}/flags` - the rep's app already writes there);
 *  - the team's alerts (`starnet/{team space}/alerts`): a small sealed copy of each team member's alert (device, note,
 *    level, who), written by the member who made it - the alert itself still travels in the team link as before.
 * It only shows a notification; the app takes everything when it opens. Pure, plus the write of a team alert.
 */

import type { LinkConfig } from "./deviceLink";
import type { FlagChannel, OwnerFlag } from "./repFlags";

export function teamAlertsPath(spaceId: string): string {
  return `starnet/${spaceId}/alerts`;
}

/** A team alert's copy for the others' background service - no picture, the note kept short. */
export function teamAlertPayload(flag: Pick<OwnerFlag, "id" | "deviceName" | "note" | "level" | "by" | "at">, memberId: string): string {
  return JSON.stringify({
    id: flag.id,
    deviceName: flag.deviceName,
    note: flag.note.slice(0, 300),
    level: flag.level === "urgent" ? "urgent" : "normal",
    by: flag.by ?? "",
    member: memberId,
    at: flag.at,
  });
}

/** A Firestore document id for it (letters, digits, - only). */
export function teamAlertDocId(flag: Pick<OwnerFlag, "id" | "at">): string {
  return `${flag.at}-${flag.id}`.replace(/[^A-Za-z0-9-]/g, "").slice(0, 120);
}

/** One collection on Cloudflare that the background service follows. */
export interface CloudWatchCol {
  col: string;
  key: string;
  kind: "flag" | "alert" | "chat";
  /** 🚩 The rep who warns. */
  rep?: string;
  /** 💬 This phone's side in a rep's conversation (absent = the team's own, where `me` tells mine). */
  mine?: "owner" | "rep";
}
export interface CloudWatch {
  url: string;
  secret: string;
  path: string;
  /** Another link = the service starts over, from this number on. */
  mark: string;
  from: number;
  /** Whose documents it leaves out. */
  me: string;
  cols: CloudWatchCol[];
}

/** What the background service watches on this phone (JSON), or "" when there is nothing (no way to the others, no channel,
 * no team). The reps' Firebase channels are read only where they live (the phone that sends the copies). */
export function alertWatchConfig(input: {
  firebase: { apiKey: string; projectId: string } | null;
  channels: Record<string, FlagChannel>;
  repName: (repId: string) => string;
  link: Pick<LinkConfig, "spaceId" | "key" | "memberId" | "enabled"> | null;
  /** 💬 The conversations to announce (lib/chat.ts): `mine` = this phone's side («owner» / «rep»). */
  chats?: { conv: string; spaceId: string; key: string; mine: "owner" | "rep" }[];
  cloud?: CloudWatch | null;
  /** ⏱️ The gap between two looks while the app is closed (ms): the service default is 3 minutes. */
  everyMs?: number;
}): string {
  const channels = Object.entries(input.firebase ? input.channels : {}).map(([repId, c]) => ({ spaceId: c.spaceId, key: c.key, repName: input.repName(repId) }));
  const team = input.firebase && input.link && input.link.enabled !== false ? { spaceId: input.link.spaceId, key: input.link.key } : null;
  const chats = input.firebase ? (input.chats ?? []) : [];
  const cf = input.cloud && input.cloud.cols.length > 0 ? input.cloud : null;
  const old = channels.length > 0 || team !== null || chats.length > 0;
  if (!old && !cf) return "";
  return JSON.stringify({
    ...(old ? { apiKey: input.firebase!.apiKey, projectId: input.firebase!.projectId } : {}),
    me: input.link?.memberId ?? "",
    channels,
    team,
    chats,
    ...(cf ? { cf } : {}),
    ...(input.everyMs ? { everyMs: input.everyMs } : {}),
  });
}

/** Older than this, a team alert's copy is removed (by the member who writes the next one). */
export const TEAM_ALERT_KEEP_MS = 3 * 24 * 60 * 60 * 1000;

export function staleAlertIds(docs: { id: string; createTime?: string }[], now: number): string[] {
  return docs.filter((d) => d.createTime && now - Date.parse(d.createTime) > TEAM_ALERT_KEEP_MS).map((d) => d.id);
}
