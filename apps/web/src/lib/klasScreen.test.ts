import { describe, expect, it } from "vitest";
import { screenOf, screenWords } from "./klasScreen";

describe("what «كلاص» sees of STAR NET", () => {
  it("the page's words, tidied and trimmed", () => {
    const s = screenOf("/clients", "  سالم   التجريبي \n\n\n عليه 5000 أوقية ");
    expect(s).toEqual({ route: "/clients", text: "سالم التجريبي \n عليه 5000 أوقية" });
    expect(screenWords(s)).toContain("STAR NET page /clients");
    expect(screenOf("/clients", "x".repeat(9000))!.text.length).toBe(3500);
  });

  it("never the codes page or the settings, and keys are masked", () => {
    expect(screenOf("/mailboxes", "رمز 123456")).toBeNull();
    expect(screenOf("/settings", "sk-ant-abc")).toBeNull();
    expect(screenOf("/", "مفتاح sk-ant-abc123")!.text).toBe("مفتاح •••");
    expect(screenWords(null)).toBe("");
  });
});
