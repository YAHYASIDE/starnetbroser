import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The phone's regex engine is not the computer's: it reads «[: … :]» as the name of a class («[:alpha:]») and refuses the whole pattern when the name
 * means nothing. A pattern refused while a class loads closes the app - it did on every long press of «كلاص» (his Dec 31 2026 report), with every
 * Java test green. So no set starts with «:» when a «:]» follows it.
 */
const DIR = join(__dirname, "../android/src/main/java/com/starnetbroser/localbrowser");

describe("patterns the phone would refuse", () => {
  it("no «[:» with a «:]» after it", () => {
    const bad = readdirSync(DIR)
      .filter((f) => f.endsWith(".java"))
      .flatMap((f) => readFileSync(join(DIR, f), "utf8").split("\n").flatMap((line, i) => (/\[:[^"]*:\]/.test(line) ? [`${f}:${i + 1}`] : [])));
    expect(bad).toEqual([]);
  });
});
