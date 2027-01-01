import { describe, expect, it } from "vitest";
import { askedFields, askedText, mailOnDomain, seenNotes, seenPhone } from "./seenAccount";

describe("«إنشاء حساب» from a conversation", () => {
  it("keeps only the email's name, on his domain", () => {
    expect(mailOnDomain("Demo.One+5@gmail.com", "shop.example")).toBe("demo.one@shop.example");
    expect(mailOnDomain("demo91@shop.example", "shop.example")).toBe("demo91@shop.example");
    expect(mailOnDomain(undefined, "shop.example")).toBe("");
    expect(mailOnDomain("demo@example.com", "")).toBe("");
  });

  it("reads the number with its country", () => {
    expect(seenPhone("33000001")).toBe("22233000001");
    expect(seenPhone("+22390000001")).toBe("22390000001");
    expect(seenPhone(undefined)).toBe("");
  });

  it("asks for what is missing, in the form's order", () => {
    expect(askedFields({ name: "", phone: "", kit: " ", repId: undefined })).toEqual(["name", "phone", "kit", "rep"]);
    expect(askedText(askedFields({ name: "محمد سالم", phone: "22233000001", kit: "" }))).toBe("اكتب: رقم KIT، المندوب (إن وُجد)");
    expect(askedText(askedFields({ name: "محمد سالم", phone: "22233000001", kit: "KIT1", repId: "r1" }))).toContain("✓");
  });

  it("says where it came from and what to check", () => {
    expect(seenNotes({ name: "محمد سالم", kit: "KIT4M00000289VCB", fromPhoto: true, many: true, ownPhone: true, app: "واتساب" })).toHaveLength(5);
    expect(seenNotes({ mail: "demo@example.com" })).toEqual(["👁 أخذت من الشاشة: البريد."]);
    expect(seenNotes({})).toEqual([expect.stringContaining("لم أجد بريدًا")]);
  });
});
