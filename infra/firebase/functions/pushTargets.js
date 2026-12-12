// Pure: which phones get the «sync now» push when one member moved a round. The writer is skipped
// (it already has its own change), and a member with no token yet is skipped.
function pushTargets(members, writerUid) {
  const tokens = [];
  for (const m of members) {
    if (!m || m.uid === writerUid) continue;
    if (typeof m.fcm === "string" && m.fcm.trim()) tokens.push(m.fcm.trim());
  }
  return [...new Set(tokens)];
}

// Tokens FCM says are dead (app removed, reinstalled) - they are dropped from the member docs.
function deadTokens(results, tokens) {
  const dead = [];
  results.forEach((r, i) => {
    const code = r && r.error && r.error.code;
    if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") dead.push(tokens[i]);
  });
  return dead;
}

module.exports = { pushTargets, deadTokens };
