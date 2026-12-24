"use client";

/**
 * 🔴🟡 The app's side of the alerts while it is closed (lib/alertWatch.ts): it tells the background service what to
 * watch, and writes a sealed copy of each team alert made here for the others' background service.
 */

import { loadChatListPrefs } from "./chatList";
import { alertWatchConfig, staleAlertIds, teamAlertDocId, teamAlertPayload, teamAlertsPath, type CloudWatch, type CloudWatchCol } from "./alertWatch";
import { TEAM_CONV } from "./chat";
import { chatTargets, type ChatTarget } from "./chatTransport";
import { docChunks, docsLink, repOfSpace, sealDoc, spaceKey, TEAM_SPACE, type DocOp } from "./cloudDocs";
import { sealText } from "./deviceSyncCrypto";
import { loadDocsSeen } from "./docsState";
import { deleteDocument, listDocuments, writeDocument } from "./firestoreRest";
import { setAlertWatch } from "./localBrowser";
import { ALERT_WATCH_CLOUD_EVERY_MS, ALERT_WATCH_CLOUD_REP_EVERY_MS, ALERT_WATCH_EVERY_MS, ALERT_WATCH_REP_EVERY_MS } from "./pollGap";
import { loadFlagChannels, type OwnerFlag } from "./repFlags";
import { isRepWorkspace } from "./repMode";
import { loadRepresentativeStore } from "./repStore";
import { teamSelf } from "./teamSelf";

/** ☁️ Every conversation here that goes over Cloudflare, with the reps' warnings and the team's alerts. */
async function cloudWatch(targets: ChatTarget[], muted: Set<string>, rep: boolean): Promise<CloudWatch | null> {
  const link = await docsLink();
  if (!link) return null;
  const reps = loadRepresentativeStore();
  const cols: CloudWatchCol[] = [];
  for (const { conv, cloud } of targets) {
    const key = cloud ? await spaceKey(cloud) : null;
    if (!cloud || !key) continue;
    const repId = repOfSpace(cloud);
    if (!repId) cols.push({ col: `${cloud}/alerts`, key, kind: "alert" });
    else if (!rep) cols.push({ col: `${cloud}/flags`, key, kind: "flag", rep: reps[repId]?.name ?? "" });
    // 🔕 a muted conversation is not announced while the app is closed either
    if (!muted.has(conv)) cols.push({ col: `${cloud}/chat`, key, kind: "chat", ...(repId ? { mine: rep ? ("rep" as const) : ("owner" as const) } : {}) });
  }
  const seen = loadDocsSeen();
  return { ...link.door, mark: link.mark, from: seen.mark === link.mark ? seen.top : 0, me: link.by, cols };
}

/**
 * Hands the background service its watch list (Android only); the service's state, or null. On Cloudflare every phone of the team watches
 * everything. What still goes over the older Firebase is watched as before: the reps' channels (warnings + chat) by the main phone (YAHYA) or a
 * phone without a team only - its free reads would not carry every phone reading every rep - and the team's by every member. A rep's phone
 * watches its own conversation with the operator.
 */
export async function pushAlertWatch(): Promise<{ running: boolean; readsToday?: number } | null> {
  const rep = isRepWorkspace();
  const muted = new Set(loadChatListPrefs().muted);
  const targets = chatTargets();
  const cloud = await cloudWatch(targets, muted, rep).catch(() => null);
  const old = targets.filter((t) => t.fb);
  const fb = old[0]?.fb;
  const everyMs = fb ? (rep ? ALERT_WATCH_REP_EVERY_MS : ALERT_WATCH_EVERY_MS) : rep ? ALERT_WATCH_CLOUD_REP_EVERY_MS : ALERT_WATCH_CLOUD_EVERY_MS;
  const firebase = fb ? { apiKey: fb.apiKey, projectId: fb.projectId } : null;
  const me = teamSelf();
  const watchReps = !me || me.main;
  const chats = old
    .filter((t) => (rep || t.conv === TEAM_CONV || watchReps) && !muted.has(t.conv))
    .map((t) => ({ conv: t.conv, spaceId: t.fb!.spaceId, key: t.fb!.key, mine: rep ? ("rep" as const) : ("owner" as const) }));
  if (rep) return setAlertWatch(alertWatchConfig({ firebase, channels: {}, repName: () => "", link: null, chats, cloud, everyMs }));
  const reps = loadRepresentativeStore();
  const teamFb = old.find((t) => t.conv === TEAM_CONV)?.fb;
  const stillThere = new Set(old.map((t) => t.conv));
  return setAlertWatch(
    alertWatchConfig({
      firebase,
      channels: watchReps ? Object.fromEntries(Object.entries(loadFlagChannels()).filter(([repId]) => stillThere.has(`rep:${repId}`))) : {},
      repName: (id) => reps[id]?.name ?? "",
      link: me ? { spaceId: teamFb?.spaceId ?? "", key: teamFb?.key ?? "", memberId: me.id, enabled: Boolean(teamFb) } : null,
      chats,
      cloud,
      everyMs,
    }),
  );
}

/** 👥 The team alerts made on this phone: a sealed copy each where the others' phones look while the app is closed
 * (`t/alerts` on Cloudflare; `starnet/{team}/alerts` while a phone still looks there). Best effort - the alert itself
 * travels in the link. Old copies go: on Cloudflare with docsRound.ts, on Firebase here, after 3 days. */
export async function announceTeamFlags(flags: OwnerFlag[]): Promise<void> {
  const me = teamSelf();
  const team = chatTargets().find((t) => t.conv === TEAM_CONV);
  const mine = flags.filter((f) => f.by && !f.repId);
  if (!me || !team || mine.length === 0) return;
  await Promise.all([team.cloud ? toCloud(mine, me.id) : null, team.fb ? toFirebase(team.fb, mine, me.id) : null]).catch(() => undefined); // offline: the link still carries the alert
}

async function toCloud(flags: OwnerFlag[], me: string): Promise<void> {
  const [link, key] = [await docsLink(), await spaceKey(TEAM_SPACE)];
  if (!link || !key) return;
  const ops: DocOp[] = [];
  for (const f of flags) ops.push({ op: "put", col: `${TEAM_SPACE}/alerts`, id: teamAlertDocId(f), f: { sealed: await sealDoc(teamAlertPayload(f, me), key) } });
  for (const part of docChunks(ops)) await link.write(part);
}

async function toFirebase(fb: NonNullable<ChatTarget["fb"]>, flags: OwnerFlag[], me: string): Promise<void> {
  for (const flag of flags) {
    const sealed = await sealText(teamAlertPayload(flag, me), fb.key);
    await writeDocument(fb, `${teamAlertsPath(fb.spaceId)}/${teamAlertDocId(flag)}`, { sealed: JSON.stringify(sealed) });
  }
  const listed = await listDocuments(fb, teamAlertsPath(fb.spaceId));
  if (listed.ok) for (const id of staleAlertIds(listed.value, Date.now())) await deleteDocument(fb, `${teamAlertsPath(fb.spaceId)}/${id}`);
}
