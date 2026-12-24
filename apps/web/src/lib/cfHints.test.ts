// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cfHints, noteCfHints, noteRepDocs, repDocsHint, resetCfHints } from "./cfHints";

afterEach(() => resetCfHints());

describe("🔔 the four numbers that ride on every answer", () => {
  it("an answer with nothing on it leaves the last numbers alone", () => {
    noteCfHints({ u: 1, w: 2, d: 3, b: 4 }, 1_000);
    noteCfHints(null, 2_000);
    noteCfHints({}, 2_000);
    noteCfHints({ u: 1 }, 2_000);
    expect(cfHints(10_000, 2_000)).toEqual({ u: 1, w: 2, d: 3, b: 4 });
  });

  it("an older Worker that does not send `w` counts it as 0, not as unknown", () => {
    noteCfHints({ u: 1, d: 3, b: 4 }, 1_000);
    expect(cfHints(10_000, 1_000)).toEqual({ u: 1, w: 0, d: 3, b: 4 });
  });

  it("the event fires only when a number moved, not on every answer", () => {
    let fired = 0;
    const onHint = () => (fired += 1);
    window.addEventListener("starnet:cf-hints", onHint);
    noteCfHints({ u: 1, w: 1, d: 1, b: 1 }, 1_000);
    expect(fired).toBe(1);
    noteCfHints({ u: 1, w: 1, d: 1, b: 1 }, 1_500);
    expect(fired).toBe(1);
    noteCfHints({ u: 2, w: 1, d: 1, b: 1 }, 2_000);
    expect(fired).toBe(2);
    window.removeEventListener("starnet:cf-hints", onHint);
  });

  it("past its age the hint is gone - the server must be asked again", () => {
    noteCfHints({ u: 1, w: 1, d: 1, b: 1 }, 1_000);
    expect(cfHints(5_000, 5_999)).not.toBeNull();
    expect(cfHints(5_000, 6_001)).toBeNull();
  });
});

describe("🔔 a rep's phone: the one number of his own space", () => {
  it("is told apart from the team's four numbers, and ages the same way", () => {
    expect(repDocsHint(10_000, 0)).toBeNull();
    noteRepDocs(7, 1_000);
    expect(repDocsHint(10_000, 1_000)).toBe(7);
    expect(cfHints(10_000, 1_000)).toBeNull();
    expect(repDocsHint(500, 1_600)).toBeNull();
  });

  it("a number that did not move does not wake anybody", () => {
    let fired = 0;
    const onHint = () => (fired += 1);
    window.addEventListener("starnet:cf-hints", onHint);
    noteRepDocs(3, 1_000);
    noteRepDocs(3, 2_000);
    expect(fired).toBe(1);
    noteRepDocs(4, 3_000);
    expect(fired).toBe(2);
    noteRepDocs("not a number", 4_000);
    expect(fired).toBe(2);
    window.removeEventListener("starnet:cf-hints", onHint);
  });
});
