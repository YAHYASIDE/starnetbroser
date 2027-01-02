import { describe, expect, it, vi } from "vitest";
import { lineOver, type CallDoc, type CallWay } from "./callLink";

const KEY = "a".repeat(64);

/** A way whose document lives here; `down` = no connection to it. */
function fakeWay(key = KEY) {
  const s = { doc: null as Record<string, string> | null, down: false, listeners: new Set<(d: CallDoc) => void>(), fail: null as (() => void) | null, hurried: 0 };
  const write = async (f: Record<string, string>) => {
    if (s.down) throw new Error("no connection");
    s.doc = { ...s.doc, ...f };
    for (const l of [...s.listeners]) l(s.doc);
    return true;
  };
  const way: CallWay = {
    key,
    create: (f) => {
      s.doc = null;
      return write(f);
    },
    set: write,
    async read() {
      if (s.down) throw new Error("no connection");
      return s.doc;
    },
    follow(on, failed) {
      s.fail = failed;
      s.listeners.add(on);
      if (s.doc) on(s.doc);
      return { stop: () => s.listeners.delete(on), hurry: () => (s.hurried += 1) };
    },
  };
  return { way, s };
}
const soon = () => new Promise((r) => setTimeout(r, 20));

describe("📞 a call over the ways there are", () => {
  it("the caller puts it on each; the first answer is the call's, and the phones ringing on the other stop", async () => {
    const [cloud, old] = [fakeWay(), fakeWay()];
    const caller = lineOver([cloud.way, old.way], true);
    expect(await caller.open("v=0 offer")).toBe(true);
    expect(cloud.s.doc!.state).toBe("ringing");
    expect(old.s.doc!.state).toBe("ringing");
    expect(JSON.stringify([cloud.s.doc, old.s.doc])).not.toContain("v=0"); // sealed on both
    const heard: CallDoc[] = [];
    caller.follow((d) => heard.push(d), () => undefined);

    // a phone that has only the old way answers there
    const callee = lineOver([old.way], false);
    expect(await callee.look()).toMatchObject({ state: "ringing", offer: "v=0 offer" });
    expect(await callee.set({ state: "answered", answer: "v=0 answer" })).toBe(true);
    await soon();
    expect(heard.at(-1)).toMatchObject({ state: "answered", answer: "v=0 answer" });
    // the phones on the other way see it was taken
    expect(cloud.s.doc!.state).toBe("answered");
    expect(await lineOver([cloud.way, old.way], false).look()).toEqual({ state: "answered" });

    // from here on it lives on that way only
    const n = heard.length;
    await cloud.way.set({ state: "ended" });
    await soon();
    expect(heard).toHaveLength(n);
    await caller.set({ reoffer: "again", rev: "1" });
    expect(old.s.doc!.rev).toBe("1");
    expect(cloud.s.doc!.rev).toBeUndefined();
  });

  it("declined on one way: the other phones stop ringing too", async () => {
    const [cloud, old] = [fakeWay(), fakeWay()];
    const caller = lineOver([cloud.way, old.way], true);
    await caller.open("offer");
    const heard: CallDoc[] = [];
    caller.follow((d) => heard.push(d), () => undefined);
    await lineOver([cloud.way], false).set({ state: "declined" });
    await soon();
    expect(heard.at(-1)!.state).toBe("declined");
    expect(old.s.doc!.state).toBe("ended");
  });

  it("the caller hangs up before an answer: on every way", async () => {
    const [cloud, old] = [fakeWay(), fakeWay()];
    const caller = lineOver([cloud.way, old.way], true);
    await caller.open("offer");
    await caller.set({ state: "ended" });
    expect([cloud.s.doc!.state, old.s.doc!.state]).toEqual(["ended", "ended"]);
  });

  it("a way without a connection does not stop the call", async () => {
    const [cloud, old] = [fakeWay(), fakeWay()];
    cloud.s.down = true;
    const caller = lineOver([cloud.way, old.way], true);
    expect(await caller.open("offer")).toBe(true);
    // the one called can't read the first way now: it rings from the second
    expect(await lineOver([cloud.way, old.way], false).look()).toMatchObject({ state: "ringing", offer: "offer" });
    old.s.down = true;
    expect(await caller.open("offer")).toBe(false);
  });

  it("an offer sealed with another key does not ring here", async () => {
    const [mine, theirs] = [fakeWay(), fakeWay("b".repeat(64))];
    await lineOver([mine.way], true).open("offer");
    theirs.s.doc = mine.s.doc;
    expect(await lineOver([theirs.way], false).look()).toBeNull();
    expect(await lineOver([theirs.way, mine.way], false).look()).toMatchObject({ offer: "offer" });
  });

  it("failed = no way can be followed any more; closed = nothing is heard", async () => {
    const [cloud, old] = [fakeWay(), fakeWay()];
    const line = lineOver([cloud.way, old.way], true);
    const failed = vi.fn();
    const heard = vi.fn();
    line.follow(heard, failed);
    line.hurry();
    expect([cloud.s.hurried, old.s.hurried]).toEqual([1, 1]);
    cloud.s.fail!();
    expect(failed).not.toHaveBeenCalled();
    old.s.fail!();
    expect(failed).toHaveBeenCalledTimes(1);

    const again = lineOver([fakeWay().way, old.way], true);
    again.follow(heard, failed);
    again.close();
    await old.way.set({ state: "answered" });
    await soon();
    expect(heard).not.toHaveBeenCalled();
  });
});
