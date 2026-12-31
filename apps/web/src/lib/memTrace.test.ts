import { describe, expect, it } from "vitest";
import { addSample, jsHeapSample, makeSample, memoryLine, MEM_KEEP, parseMemTrace, sampleBefore } from "./memTrace";

describe("📈 the memory trace (his Dec 14 2026)", () => {
  it("reads the JS heap in MB where the WebView tells, nothing elsewhere", () => {
    expect(jsHeapSample({ memory: { usedJSHeapSize: 120 * 1048576, jsHeapSizeLimit: 512 * 1048576 } })).toEqual({ js: 120, jsLimit: 512 });
    expect(jsHeapSample({})).toEqual({});
    expect(jsHeapSample(undefined)).toEqual({});
  });

  it("a sample carries the app's memory and the killing line, and flags low memory / hidden", () => {
    const s = makeSample(1000, { js: 90 }, { totalPssMb: 850, javaHeapMb: 120, nativeHeapMb: 300, availMb: 400, thresholdMb: 280, lowMemory: true }, true);
    expect(s).toEqual({ at: 1000, js: 90, pss: 850, java: 120, native: 300, avail: 400, line: 280, low: true, hidden: true });
    expect(makeSample(5, {}, null, false)).toEqual({ at: 5 });
  });

  it("keeps the newest samples in time order, never more than the limit", () => {
    let list = parseMemTrace(null);
    for (let i = 0; i < MEM_KEEP + 10; i++) list = addSample(list, { at: i * 1000 });
    expect(list).toHaveLength(MEM_KEEP);
    expect(list[0]!.at).toBe(10 * 1000);
    expect(addSample([{ at: 5 }], { at: 1 }).map((s) => s.at)).toEqual([1, 5]);
  });

  it("the last value before a close is the newest sample at or before it, and only if it is near", () => {
    const list = [{ at: 1000 }, { at: 61_000, pss: 700 }, { at: 121_000, pss: 900 }];
    expect(sampleBefore(list, 130_000)?.pss).toBe(900);
    expect(sampleBefore(list, 100_000)?.pss).toBe(700);
    expect(sampleBefore(list, 500)).toBeNull();
    expect(sampleBefore(list, 121_000 + 11 * 60_000)).toBeNull();
  });

  it("survives garbage in storage", () => {
    expect(parseMemTrace("not json")).toEqual([]);
    expect(parseMemTrace('{"a":1}')).toEqual([]);
    expect(parseMemTrace('[{"at":1},{"x":2},3]')).toEqual([{ at: 1 }]);
  });

  it("the line says what the phone held", () => {
    expect(memoryLine({ at: 1, js: 90, jsLimit: 512, pss: 850, java: 120, native: 300, avail: 400, line: 280, low: true })).toBe(
      "JS 90MB/512 · التطبيق 850MB · (Java 120 · native 300) · حر 400MB (القتل عند 280) · ⚠️ ذاكرة الهاتف منخفضة",
    );
    expect(memoryLine({ at: 1 })).toBe("لا قياس");
  });
  it("shows where the rest of the app's memory is when Android tells", () => {
    const s = makeSample(1, {}, { totalPssMb: 1400, javaHeapMb: 40, nativeHeapMb: 48, graphicsMb: 1100, codeMb: 120, otherMb: 60 }, false);
    expect(memoryLine(s)).toContain("(رسوم 1100 · كود 120 · أخرى 60)");
    expect(memoryLine(makeSample(1, {}, { totalPssMb: 300 }, false))).not.toContain("رسوم");
  });
});
