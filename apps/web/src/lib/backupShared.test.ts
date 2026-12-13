import { beforeEach, describe, expect, it } from "vitest";
import { forgetSharedBackup, REUSE_MS, sharedBackup, writeInPieces } from "./backupShared";

const ok = (text: string) => ({ ok: true as const, fileContents: text });

describe("🤝 one backup build, shared by the daily copy and the Drive copy", () => {
  beforeEach(() => forgetSharedBackup());

  it("two builds started together are one build: the second joins the first", async () => {
    let builds = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const build = async () => {
      builds += 1;
      await gate;
      return ok("file-1");
    };
    const a = sharedBackup("pw|3", false, build);
    const b = sharedBackup("pw|3", false, build);
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(builds).toBe(1);
    expect(ra.result).toEqual(rb.result);
    expect([ra.reused, rb.reused].sort()).toEqual([false, true]);
  });

  it("a file built a few minutes ago is handed over again; an old one, another password or a forced tap builds again", async () => {
    let t = 1_000;
    let builds = 0;
    const build = async () => ok(`file-${(builds += 1)}`);
    const now = () => t;
    expect((await sharedBackup("pw|3", false, build, now)).result).toEqual(ok("file-1"));
    t += 5 * 60_000;
    const again = await sharedBackup("pw|3", false, build, now);
    expect(again).toEqual({ result: ok("file-1"), reused: true });
    expect((await sharedBackup("other|3", false, build, now)).result).toEqual(ok("file-2"));
    expect((await sharedBackup("pw|3", true, build, now)).result).toEqual(ok("file-3"));
    t += REUSE_MS + 1;
    expect((await sharedBackup("pw|3", false, build, now)).result).toEqual(ok("file-4"));
  });

  it("a failed build is never kept", async () => {
    let builds = 0;
    const build = async () => (builds += 1) === 1 ? { ok: false as const, message: "x" } : ok("file");
    expect((await sharedBackup("pw|3", false, build)).result.ok).toBe(false);
    expect((await sharedBackup("pw|3", false, build)).result.ok).toBe(true);
    expect(builds).toBe(2);
  });

  it("writes the text in pieces, the first one creating the file, with a pause between pieces", async () => {
    const got: [string, boolean][] = [];
    let pauses = 0;
    await writeInPieces("abcdefghij", async (p, first) => void got.push([p, first]), async () => void (pauses += 1), 4);
    expect(got).toEqual([["abcd", true], ["efgh", false], ["ij", false]]);
    expect(pauses).toBe(2);
    expect(got.map((g) => g[0]).join("")).toBe("abcdefghij");
  });
});
