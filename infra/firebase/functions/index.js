// Fires when a phone moves its round head (starnet/{space}/link/{member}): every other member's phone
// gets a high-priority data push, which wakes the app to sync now. Nothing is written except removing a dead token.
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { pushTargets, deadTokens } = require("./pushTargets");

initializeApp();

exports.notifyTeamOnRound = onDocumentWritten("starnet/{space}/link/{member}", async (event) => {
  if (!event.data || !event.data.after.exists) return;
  const { space, member } = event.params;
  const db = getFirestore();
  const snap = await db.collection(`starnet/${space}/members`).get();
  const members = snap.docs.map((d) => ({ uid: d.id, fcm: d.get("fcm") }));
  const tokens = pushTargets(members, member);
  if (tokens.length === 0) return;

  const res = await getMessaging().sendEachForMulticast({
    tokens,
    data: { type: "sync", space },
    android: { priority: "high" },
  });
  const dead = deadTokens(res.responses, tokens);
  for (const token of dead) {
    const owner = snap.docs.find((d) => d.get("fcm") === token);
    if (owner) await owner.ref.update({ fcm: FieldValue.delete() });
  }
});
