// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { addCount, countListened, countRead, countWrite, flushFbCounts, loadFbCounts, MOVE_AT, pacificDay, partOfPath, partsOf, shareOf, totalOf } from "./fbReads";
import { deleteDocument, listDocuments, readDocument, writeDocument, type FetchFn } from "./firestoreRest";

/** 📊 His Dec 13 2026 «عدّاد تقريبي لقراءات Firebase التي فعلها هذا الهاتف اليوم». */

const config = { apiKey: "AIzaFAKE_key_for_tests_0000000000000", projectId: "demo-project" };

describe("what a path is for", () => {
  it("names the part of the app", () => {
    expect(partOfPath("starnet/sp/flags/f1")).toBe("flags");
    expect(partOfPath("starnet/sp/chat/m1")).toBe("chat");
    expect(partOfPath("starnet/sp/chatRead/me")).toBe("chat");
    expect(partOfPath("starnet/sp/sessions/m1__d1")).toBe("sessions");
    expect(partOfPath("starnet/sp/sessionIndex/m1")).toBe("sessions");
    expect(partOfPath("starnet/sp/team/members")).toBe("team");
    expect(partOfPath("starnet/sp/alerts/a1")).toBe("alerts");
    expect(partOfPath("starnet/sp/link/m1")).toBe("link");
    expect(partOfPath("something/else")).toBe("other");
  });
});

describe("the day is Firebase's own (Pacific)", () => {
  it("late evening in Oman is still the same Pacific day until 12:00 noon there", () => {
    expect(pacificDay(Date.parse("2026-12-13T05:00:00Z"))).toBe("2026-12-12");
    expect(pacificDay(Date.parse("2026-12-13T09:00:00Z"))).toBe("2026-12-13");
  });
});

describe("counts", () => {
  it("add per kind and part, keep 7 days, ignore nothing-counts", () => {
    let c = addCount({}, "2026-12-13", "r", "flags", 12);
    c = addCount(c, "2026-12-13", "r", "flags", 3);
    c = addCount(c, "2026-12-13", "r", "chat", 4);
    c = addCount(c, "2026-12-13", "w", "chat", 2);
    c = addCount(c, "2026-12-13", "r", "team", 0);
    expect(totalOf(c["2026-12-13"], "r")).toBe(19);
    expect(totalOf(c["2026-12-13"], "w")).toBe(2);
    expect(partsOf(c["2026-12-13"], "r")).toEqual([{ part: "flags", n: 15 }, { part: "chat", n: 4 }]);
    for (let d = 1; d <= 9; d++) c = addCount(c, `2026-12-0${d}`, "r", "other", 1);
    expect(Object.keys(c).length).toBe(7);
    expect(c["2026-12-13"]).toBeDefined();
  });

  it("the share of the free allowance and the 70 % line", () => {
    expect(shareOf(25_000)).toBe(0.5);
    expect(shareOf(36_000)).toBeGreaterThan(MOVE_AT);
    expect(MOVE_AT).toBe(0.7);
  });
});

describe("the REST calls count what Firestore charges", () => {
  beforeEach(() => window.localStorage.clear());

  it("one read per document listed (at least one), one per document read, a write per write", async () => {
    const fn: FetchFn = async (url, init) => {
      const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (url.includes("accounts:signUp")) return respond(200, { idToken: "t", refreshToken: "r", expiresIn: "3600" });
      if (init?.method === "PATCH" || init?.method === "DELETE") return respond(200, {});
      if (url.includes("/flags?pageSize")) return respond(200, { documents: [1, 2, 3].map((i) => ({ name: `x/documents/starnet/sp/flags/f${i}`, fields: { sealed: { stringValue: "s" } } })) });
      if (url.includes("/empty?pageSize")) return respond(200, {});
      return respond(200, { fields: { a: { stringValue: "b" } } });
    };
    await listDocuments(config, "starnet/sp/flags", fn);
    await listDocuments(config, "starnet/sp/empty", fn);
    await readDocument(config, "starnet/sp/team/members", fn);
    await writeDocument(config, "starnet/sp/chat/m1", { sealed: "x" }, fn);
    await deleteDocument(config, "starnet/sp/chat/old", fn);
    countListened("starnet/sp/chat", 2);
    countListened("starnet/sp/chat", 0);
    flushFbCounts(Date.parse("2026-12-13T12:00:00Z"));
    const day = loadFbCounts()["2026-12-13"]!;
    expect(day.r).toEqual({ flags: 3, other: 1, team: 1, chat: 2 }); // the empty listing is still one read
    expect(day.w).toEqual({ chat: 2 });
    countRead("starnet/sp/flags/x");
    countWrite("starnet/sp/sessions/a", 3);
    flushFbCounts(Date.parse("2026-12-13T13:00:00Z"));
    const again = loadFbCounts()["2026-12-13"]!;
    expect(again.r.flags).toBe(4);
    expect(again.w.sessions).toBe(3);
  });
});
