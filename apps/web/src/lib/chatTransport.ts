"use client";

/**
 * 💬 The chat's trip (lib/chat.ts). Since Dec 24 2026 (his «نعم، الكل على Cloudflare») a message is a sealed document on the operator's own
 * Cloudflare (cloudDocs.ts): `t/chat/<id>` for the team, `r/<rep>/chat/<id>` between the team and a rep, taken by docsRound.ts.
 *
 * The older way - a sealed Firestore document `starnet/{space}/chat/{id}`, live through Firebase's listener - still carries:
 *  - a rep's conversation until his phone came to the new way (or he was never linked there);
 *  - everything else for two weeks at most, while a phone of the team was not updated yet (docsState.ts);
 *  - a team that runs without Cloudflare.
 * A message that goes both ways has one id: it is one message everywhere.
 */

import { countListened } from "./fbReads";
import { chatAtKey, chatCollection, parseChatPayload, repConv, TEAM_CONV, type ChatMessage } from "./chat";
import { docsLink, linkedReps, openDoc, repSpace, sealDoc, spaceKey, TEAM_SPACE } from "./cloudDocs";
import { cfOn } from "./cfSync";
import { browserLinkStorage, loadLinkConfig } from "./deviceLink";
import { oldWayOver, ownerOnDocs, repOnDocs, teamNeedsOldWay } from "./docsState";
import { teamLinkOn } from "./teamFirebase";
import { sealText } from "./deviceSyncCrypto";
import { deleteDocument, queryIdsBefore, writeDocument } from "./firestoreRest";
import { loadLiveSyncConfig } from "./liveSyncConfig";
import { loadRepCopy } from "./repCopy";
import { loadFlagChannels, ownerFirebase } from "./repFlags";
import { loadRepLink, phoneLink } from "./repLinkState";
import { isRepWorkspace } from "./repMode";
import { loadRepresentativeStore } from "./repStore";

/** 🔥 The older way: a space of the operator's Firebase, and its key. */
export interface FbRoute {
  apiKey: string;
  projectId: string;
  spaceId: string;
  key: string;
}

export interface ChatTarget {
  conv: string;
  title: string;
  /** ☁️ Its space on Cloudflare («t», «r/<rep id>»). */
  cloud?: string;
  /** 🔥 The older way, while someone in it still needs it. */
  fb?: FbRoute;
  /** The way the other side surely reads: a message is «sent» when it went there. */
  main: "cloud" | "fb";
}

function withRoutes(conv: string, title: string, cloud: string | null, fb: FbRoute | null, met: boolean): ChatTarget[] {
  if (!cloud && !fb) return [];
  return [{ conv, title, ...(cloud ? { cloud } : {}), ...(fb ? { fb } : {}), main: cloud && (met || !fb) ? "cloud" : "fb" }];
}

/** The conversations this phone can hold: the rep's own one on his phone; the team's and every rep's on the operator's. */
export function chatTargets(now: number = Date.now()): ChatTarget[] {
  if (isRepWorkspace()) {
    const copy = loadRepCopy();
    if (!copy) return [];
    const cloud = phoneLink() && !loadRepLink().stopped ? repSpace(copy.repId) : null;
    const met = cloud !== null && ownerOnDocs(copy.repId);
    // the operator's phones came to the new way and had their two weeks: Firebase is not needed any more
    const fb = copy.flagLink && !(met && oldWayOver(now)) ? copy.flagLink : null;
    return withRoutes(repConv(copy.repId), "المسؤول", cloud, fb && { apiKey: fb.apiKey, projectId: fb.projectId, spaceId: fb.spaceId, key: fb.key }, met);
  }
  const s = browserLinkStorage();
  const link = loadLinkConfig(s);
  const firebase = ownerFirebase({ link: () => link, live: loadLiveSyncConfig });
  const cloud = cfOn(s);
  const oldTeam = teamNeedsOldWay(now);
  const teamFb = firebase && link && teamLinkOn(s) && (!cloud || oldTeam) ? { ...firebase, spaceId: link.spaceId, key: link.key } : null;
  const out = withRoutes(TEAM_CONV, "👥 الفريق", cloud ? TEAM_SPACE : null, teamFb, true);
  const linked = new Set(cloud ? linkedReps() : []);
  const channels = loadFlagChannels();
  for (const [repId, rep] of Object.entries(loadRepresentativeStore())) {
    const met = linked.has(repId) && repOnDocs(repId);
    const channel = channels[repId];
    const fb = firebase && channel && (!met || oldTeam) ? { ...firebase, spaceId: channel.spaceId, key: channel.key } : null;
    out.push(...withRoutes(repConv(repId), `🤝 ${rep.name}`, linked.has(repId) ? repSpace(repId) : null, fb, met));
  }
  return out;
}

const DAY = 24 * 60 * 60 * 1000;
const KEEP_MS = 30 * DAY;

/** Sends one message; false when it couldn't (it stays «⏳» and goes again). */
export async function sendChat(target: ChatTarget, message: ChatMessage): Promise<boolean> {
  const [cloud, fb] = await Promise.all([target.cloud ? cloudSend(target.cloud, message) : null, target.fb ? fbSend(target.fb, message) : null]);
  return (target.main === "cloud" ? cloud : fb) === true;
}

async function cloudSend(space: string, message: ChatMessage): Promise<boolean> {
  try {
    const [link, key] = [await docsLink(), await spaceKey(space)];
    if (!link || !key) return false;
    return (await link.write([{ op: "put", col: `${space}/chat`, id: message.id, f: { sealed: await sealDoc(JSON.stringify(message), key) } }])).ok;
  } catch {
    return false;
  }
}

async function fbSend(fb: FbRoute, message: ChatMessage): Promise<boolean> {
  try {
    const sealed = await sealText(JSON.stringify(message), fb.key);
    const r = await writeDocument(fb, `${chatCollection(fb.spaceId)}/${message.id}`, { sealed: JSON.stringify(sealed), at: chatAtKey(message.at) });
    if (r.ok && Math.random() < 0.1) void pruneOldChat(fb);
    return r.ok;
  } catch {
    return false;
  }
}

/** Documents older than 30 days go (each phone keeps its own copy of what it read). */
async function pruneOldChat(fb: FbRoute): Promise<void> {
  const old = await queryIdsBefore(fb, `starnet/${fb.spaceId}`, "chat", "at", chatAtKey(Date.now() - KEEP_MS));
  if (!old.ok) return;
  for (const id of old.value) await deleteDocument(fb, `${chatCollection(fb.spaceId)}/${id}`);
}

/** Opens a document's `sealed` field into a message of the conversation, or null. */
export async function openChatDoc(conv: string, key: string, sealed: string | undefined, wrote?: "owner" | "rep"): Promise<ChatMessage | null> {
  const text = await openDoc(sealed, key);
  return text === null ? null : parseChatPayload(text, conv, wrote);
}

/** 📞 Firestore (Firebase's SDK, signed in anonymously) for a conversation's project - the call's live document. */
export async function firestoreFor(firebase: Pick<FbRoute, "apiKey" | "projectId">) {
  const [{ initializeApp, getApps }, { getAuth, signInAnonymously }, fs] = await Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore")]);
  const name = `starnet-link-${firebase.projectId}`;
  const app = getApps().find((a) => a.name === name) ?? initializeApp({ apiKey: firebase.apiKey, projectId: firebase.projectId, authDomain: `${firebase.projectId}.firebaseapp.com` }, name);
  const auth = getAuth(app);
  if (!auth.currentUser) await signInAnonymously(auth);
  return { db: fs.getFirestore(app), fs };
}

/**
 * 🔥 Listens to a conversation on Firebase: every message from `since` on (the sender's clock - a margin is taken by the caller).
 * Returns the stop function; `onState` false = it failed (the page says so).
 */
export function listenChat(conv: string, fb: FbRoute, since: number, onMessages: (messages: ChatMessage[]) => void, onState: (live: boolean) => void): () => void {
  let stopped = false;
  let unsubscribe: (() => void) | null = null;
  void (async () => {
    try {
      const { db, fs } = await firestoreFor(fb);
      if (stopped) return;
      unsubscribe = fs.onSnapshot(
        fs.query(fs.collection(db, "starnet", fb.spaceId, "chat"), fs.where("at", ">", chatAtKey(since))),
        (snap) => {
          onState(true);
          countListened(`starnet/${fb.spaceId}/chat`, snap.docChanges().length);
          const docs = snap.docChanges().filter((c) => c.type === "added").map((c) => c.doc.data() as { sealed?: string });
          if (docs.length === 0) return;
          void Promise.all(docs.map((d) => openChatDoc(conv, fb.key, d.sealed))).then((list) => {
            const messages = list.filter((m): m is ChatMessage => Boolean(m));
            if (messages.length) onMessages(messages);
          });
        },
        () => onState(false),
      );
    } catch {
      onState(false);
    }
  })();
  return () => {
    stopped = true;
    unsubscribe?.();
  };
}

// ---- ✓✓ read ----

/** ✓✓ «I read this conversation up to `at`» - one small document per reader (`chatRead/<who>`), on each way the conversation goes. `was`: this
 * phone's name on the older one. */
export async function sendChatRead(target: ChatTarget, who: string, at: number, was?: string): Promise<void> {
  const f = { at: chatAtKey(at) };
  await Promise.all([
    target.cloud ? docsLink().then((link) => link?.write([{ op: "put", col: `${target.cloud}/chatRead`, id: who, f }])) : null,
    target.fb ? writeDocument(target.fb, `starnet/${target.fb.spaceId}/chatRead/${was ?? who}`, f) : null,
  ]).catch(() => undefined);
}

/** ✓✓ 🔥 Listens to what the readers of a conversation saw. Returns the stop function. */
export function listenChatReads(fb: FbRoute, onRead: (who: string, at: number) => void): () => void {
  let stopped = false;
  let unsubscribe: (() => void) | null = null;
  void (async () => {
    try {
      const { db, fs } = await firestoreFor(fb);
      if (stopped) return;
      unsubscribe = fs.onSnapshot(fs.collection(db, "starnet", fb.spaceId, "chatRead"), (snap) => {
        countListened(`starnet/${fb.spaceId}/chatRead`, snap.docChanges().length);
        for (const c of snap.docChanges()) {
          if (c.type === "removed") continue;
          const at = Number((c.doc.data() as { at?: string }).at ?? 0);
          if (Number.isFinite(at) && at > 0) onRead(c.doc.id, at);
        }
      });
    } catch {
      // offline: ✓ stays ✓
    }
  })();
  return () => {
    stopped = true;
    unsubscribe?.();
  };
}
