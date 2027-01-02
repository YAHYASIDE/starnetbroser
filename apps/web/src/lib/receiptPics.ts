/**
 * 🗂️ The pictures of the archive (lib/receiptArchive.ts), asked from the phone: it keeps them as files, shares them with the managers' phones and copies them
 * to Google Drive by itself (native ReceiptShelf.java). No picture passes through the app's storage. Browser only.
 */

import { Capacitor } from "@capacitor/core";
import { getDriveEmail, isDriveLinked } from "./driveBackup";
import { lowNetOn } from "./lowNet";
import { cleanPics, picKey, type PicsAnswer } from "./receiptArchive";
import { isRepWorkspace } from "./repMode";
import { askKlas } from "./screenIndexRun";

const ask = async (pics: Record<string, unknown>): Promise<PicsAnswer | null> => (isRepWorkspace() ? null : cleanPics((await askKlas(JSON.stringify({ pics })))?.pics));

const EVERY_MS = 5 * 60_000;
let told = "";
let toldAt = 0;

/** Tells the phone where Drive is and that it may take a turn (at most one in ten minutes; `now` = this moment). */
export async function picsRound(now = false): Promise<PicsAnswer | null> {
  const turn = { do: "round", email: isDriveLinked() ? (getDriveEmail() ?? "") : "", slow: lowNetOn() };
  const text = JSON.stringify(turn);
  if (!now && text === told && Date.now() - toldAt < EVERY_MS) return null;
  const answer = await ask(now ? { ...turn, now } : turn);
  if (answer) {
    told = text;
    toldAt = Date.now();
  }
  return answer;
}

/** Which of these receipts' pictures are on the phone. Null = not on a phone, or an older build. */
export const wherePics = (refs: string[]) => ask({ do: "where", keys: refs.map(picKey) });
/** Brought from Google Drive in the background; `wherePics` tells when it is here. */
export const bringPic = (ref: string) => ask({ do: "get", key: picKey(ref) });
export const removePic = (ref: string) => ask({ do: "remove", key: picKey(ref) });
/** The phone's file as the page shows it. */
export const picUrl = (path: string) => Capacitor.convertFileSrc(path);
