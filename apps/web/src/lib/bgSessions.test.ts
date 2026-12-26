import { afterEach, describe, expect, it, vi } from "vitest";
import { BG_ANSWER_MS, bgCheckSession, bgExportSessions, bgImportSessions, bgSignInRun, hasBgSessions } from "./bgSessions";

// Fake values only.
type Win = { StarnetLinkBg?: unknown; __starnetSessions?: (t: number, text: string) => void };
const open = (bridge?: (op: string, arg: string) => unknown) => {
  const win: Win = {};
  if (bridge)
    win.StarnetLinkBg = {
      sessions: (op: string, arg: string, ticket: number) => void setTimeout(() => {
        const a = bridge(op, arg);
        if (a !== undefined) win.__starnetSessions?.(ticket, JSON.stringify(a));
      }, 1),
      signInRun: () => '{"signed":{}}',
    };
  vi.stubGlobal("window", win);
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("🔔 the background page's bridge to the devices' browsers", () => {
  it("reads, writes and checks; answers find their question", async () => {
    open((op, arg) => (op === "export" ? { sessions: Object.fromEntries((JSON.parse(arg) as string[]).map((id) => [id, { u: `c-${id}` }])) } : op === "import" ? { importedCount: Object.keys(JSON.parse(arg) as object).length } : { status: "loggedIn" }));
    expect(hasBgSessions()).toBe(true);
    const [a, b, c, d] = await Promise.all([bgExportSessions(["x"]), bgExportSessions(["y"]), bgImportSessions({ z: { u: "1" } }), bgCheckSession("x")]);
    expect(a.sessions).toEqual({ x: { u: "c-x" } });
    expect(b.sessions).toEqual({ y: { u: "c-y" } });
    expect(c).toEqual({ ok: true, importedCount: 1 });
    expect(d).toBe("loggedIn");
    expect(bgSignInRun()).toContain("signed");
  });
  it("a refusal, silence, and an older build are said, never waited on for good", async () => {
    open(() => ({ error: "refused" }));
    expect(await bgImportSessions({})).toEqual({ ok: false, importedCount: 0 });
    vi.useFakeTimers();
    open(() => undefined);
    const waiting = bgExportSessions(["x"]);
    await vi.advanceTimersByTimeAsync(BG_ANSWER_MS + 5);
    expect(await waiting).toEqual({ sessions: {}, error: "timeout" });
    open();
    expect(hasBgSessions()).toBe(false);
    expect(await bgCheckSession("x")).toBe("unknown");
    expect(bgSignInRun()).toBe("{}");
  });
});
