/**
 * 🗂️ Where a rep's own copy is kept (repOwnCopy.ts), and how it survives a cancelled link.
 *
 * It is one document in the rep's space on the operator's Cloudflare, sealed with the key of his link. Linking a new phone keeps the link, so
 * the document stays. But «إلغاء الربط» (a phone that was lost or stolen) empties his whole space, and what was sealed for the old link opens
 * with nothing else: so just before, the operator's phone puts the copy aside in the TEAM's space (sealed with the team's key), and gives it
 * back when he is linked again. It is never laid in the operator's data.
 */

import { cfOn, loadCfConfig } from "./cfSync";
import { docsLink, openDoc, repSpace, sealDoc, spaceKey, TEAM_SPACE } from "./cloudDocs";
import { browserLinkStorage } from "./deviceLink";

export const ownCol = (repId: string) => `${repSpace(repId)}/own`;
/** Written by his phone … */
export const OWN_DOC = "phone";
/** … and by the operator's, after a cancelled link (the server lets a rep's phone write over nothing of the operator's). */
export const KEPT_DOC = "kept";
const ASIDE = `${TEAM_SPACE}/repOwn`;

type Moved = { ok: true } | { ok: false; message: string };

/** The copy in his space, opened; "" = none there. */
async function inHisSpace(link: NonNullable<Awaited<ReturnType<typeof docsLink>>>, repId: string): Promise<{ ok: true; text: string; any: boolean } | { ok: false; message: string }> {
  const got = await link.read({ get: [OWN_DOC, KEPT_DOC].map((id) => ({ col: ownCol(repId), id })) });
  if (!got.ok) return { ok: false, message: got.message };
  const key = await spaceKey(repSpace(repId));
  for (const id of [OWN_DOC, KEPT_DOC]) {
    const doc = got.value.docs.find((d) => d.id === id);
    const text = doc && key ? await openDoc(doc.f.sealed, key) : null;
    if (text) return { ok: true, text, any: true };
  }
  return { ok: true, text: "", any: got.value.docs.length > 0 };
}

const teamLink = async () => (cfOn(browserLinkStorage()) ? docsLink() : null);

/** Before his link is cancelled. A copy that can't be read (none yet, another phone made the link) is no reason to keep a lost phone linked. */
export async function putOwnAside(repId: string): Promise<Moved> {
  const link = await teamLink();
  const key = loadCfConfig(browserLinkStorage())?.key;
  if (!link || !key) return { ok: true };
  const got = await inHisSpace(link, repId);
  if (!got.ok) return got;
  if (!got.text) return { ok: true };
  const put = await link.write([{ op: "put", col: ASIDE, id: repId, f: { sealed: await sealDoc(got.text, key) } }]);
  return put.ok ? { ok: true } : { ok: false, message: put.message };
}

/** Before the message for his phone is made: his space has no copy (it was emptied), and one was put aside. */
export async function giveOwnBack(repId: string): Promise<Moved> {
  const link = await teamLink();
  const key = loadCfConfig(browserLinkStorage())?.key;
  if (!link || !key) return { ok: true };
  const [there, aside] = await Promise.all([inHisSpace(link, repId), link.read({ get: [{ col: ASIDE, id: repId }] })]);
  if (!there.ok) return there;
  if (!aside.ok) return { ok: false, message: aside.message };
  const his = await spaceKey(repSpace(repId));
  const text = await openDoc(aside.value.docs[0]?.f.sealed, key);
  if (there.any || !text || !his) return { ok: true };
  const put = await link.write([{ op: "put", col: ownCol(repId), id: KEPT_DOC, f: { sealed: await sealDoc(text, his) } }]);
  return put.ok ? { ok: true } : { ok: false, message: put.message };
}
