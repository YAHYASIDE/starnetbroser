"use client";

/**
 * 🚩 The rep's side of his warnings (repFlags.ts): what waits in his outbox goes to the operator's Cloudflare (`r/<his id>/flags`), and over the
 * older Firebase too while a phone of the operator's may still read only there (chatTransport.ts says which).
 */

import { docChunks, docsLink, sealDoc, spaceKey, type DocOp } from "./cloudDocs";
import { chatTargets } from "./chatTransport";
import { pushFlags } from "./repFlagLink";
import { loadOutbox, markFlagSent, saveOutbox, unsentFlags, type RepFlag } from "./repFlags";

async function toCloud(space: string, flags: RepFlag[]): Promise<{ sent: string[]; message?: string }> {
  const sent: string[] = [];
  try {
    const [link, key] = [await docsLink(), await spaceKey(space)];
    if (!link || !key) return { sent, message: "هاتفك غير مربوط" };
    const ops: DocOp[] = [];
    for (const f of flags) ops.push({ op: "put", col: `${space}/flags`, id: f.id, f: { sealed: await sealDoc(JSON.stringify(f), key) } });
    for (const chunk of docChunks(ops)) {
      const r = await link.write(chunk);
      if (!r.ok) return { sent, message: r.message };
      for (const op of chunk) if (op.op === "put") sent.push(op.id);
    }
    return { sent };
  } catch {
    return { sent, message: "تعذّر الإرسال" };
  }
}

/** Sends what is not sent yet and marks what arrived. `noWay` = this phone has no link to the operator (or it was cancelled). */
export async function sendWaitingFlags(): Promise<{ sent: string[]; noWay?: true; message?: string }> {
  const waiting = unsentFlags(loadOutbox());
  const target = chatTargets()[0];
  if (!target) return { sent: [], noWay: true };
  if (waiting.length === 0) return { sent: [] };
  const [cloud, fb] = await Promise.all([target.cloud ? toCloud(target.cloud, waiting) : null, target.fb ? pushFlags(target.fb, waiting).catch(() => ({ sent: [], message: "تعذّر الإرسال" })) : null]);
  const got = (target.main === "cloud" ? cloud : fb) ?? { sent: [] };
  if (got.sent.length > 0) saveOutbox(got.sent.reduce((outbox, id) => markFlagSent(outbox, id), loadOutbox()));
  return got;
}
