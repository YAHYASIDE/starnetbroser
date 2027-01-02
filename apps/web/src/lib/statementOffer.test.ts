import { describe, expect, it } from "vitest";
import { isShortcutRoute } from "./shortcuts";
import { parseStatementRoute, pictureSends, statementRoute } from "./statementOffer";

describe("🖼️ «أرسل له كشف حسابه» after an operation", () => {
  it("one button to the customer; with no number he picks the chat", () => {
    expect(pictureSends({ kind: "customer" }, "+222 90000009")).toEqual([{ label: "🖼️ أرسل له كشف حسابه", phone: "22290000009" }]);
    const none = pictureSends({ kind: "customer" }, undefined);
    expect(none).toHaveLength(1);
    expect(none[0]!.phone).toBeUndefined();
  });
  it("a rep's customer: his choice, a side with no number is not offered", () => {
    const rep = { kind: "rep", repId: "r1", repName: "تجريبي", number: "22290000001", customer: { name: "زبون" } } as const;
    expect(pictureSends(rep, "+222 90000009").map((s) => s.phone)).toEqual(["22290000001", "22290000009"]);
    expect(pictureSends(rep, undefined).map((s) => s.phone)).toEqual(["22290000001"]);
    expect(pictureSends({ kind: "repNoPhone", repId: "r1", repName: "تجريبي" }, undefined)).toHaveLength(1);
  });
  it("the page the phone opens says whose statement it is", () => {
    for (const of of [{ clientId: "c-1" }, { deviceId: "d 2" }]) {
      expect(isShortcutRoute(statementRoute(of))).toBe(true);
      expect(parseStatementRoute(statementRoute(of))).toEqual(of);
    }
    expect(parseStatementRoute("/clients")).toBeNull();
  });
});
