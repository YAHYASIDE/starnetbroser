const test = require("node:test");
const assert = require("node:assert/strict");
const { pushTargets, deadTokens } = require("../pushTargets");

test("skips the writer and members without a token", () => {
  const members = [
    { uid: "a", fcm: "tok-a" },
    { uid: "b", fcm: "tok-b" },
    { uid: "c" },
    { uid: "d", fcm: "   " },
  ];
  assert.deepEqual(pushTargets(members, "a"), ["tok-b"]);
});

test("the same token is sent once", () => {
  const members = [{ uid: "b", fcm: "same" }, { uid: "c", fcm: "same" }];
  assert.deepEqual(pushTargets(members, "a"), ["same"]);
});

test("a dead token is reported, a delivered one is not", () => {
  const results = [{ error: { code: "messaging/registration-token-not-registered" } }, {}];
  assert.deepEqual(deadTokens(results, ["old", "fine"]), ["old"]);
});
