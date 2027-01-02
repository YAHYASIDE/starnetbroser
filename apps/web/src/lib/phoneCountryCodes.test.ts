import { describe, expect, it } from "vitest";
import {
  combinePhoneNumber,
  detectPhone,
  dropDoubledCode,
  DEFAULT_PHONE_COUNTRY_CODE,
  isWholePhone,
  PHONE_COUNTRY_CODES,
  splitPhoneNumber,
} from "./phoneCountryCodes";
import { buildWhatsAppLink } from "./whatsapp";

describe("PHONE_COUNTRY_CODES", () => {
  it("orders Mauritania, Mali, Algeria, then Niger first, exactly in that order", () => {
    expect(PHONE_COUNTRY_CODES.slice(0, 4).map((c) => c.country)).toEqual([
      "موريتانيا",
      "مالي",
      "الجزائر",
      "النيجر",
    ]);
  });

  it("defaults to Mauritania", () => {
    expect(DEFAULT_PHONE_COUNTRY_CODE.country).toBe("موريتانيا");
    expect(DEFAULT_PHONE_COUNTRY_CODE.dialCode).toBe("+222");
  });

  it("has no duplicate dial codes", () => {
    const codes = PHONE_COUNTRY_CODES.map((c) => c.dialCode);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe("splitPhoneNumber", () => {
  it("splits a Mauritanian number into its dial code and local number", () => {
    expect(splitPhoneNumber("22212345678")).toEqual({ dialCode: "+222", localNumber: "12345678" });
  });

  it("splits a Malian number correctly rather than misreading it as Mauritanian", () => {
    expect(splitPhoneNumber("22398765432")).toEqual({ dialCode: "+223", localNumber: "98765432" });
  });

  it("matches the longest known dial code, never a shorter false-prefix match", () => {
    // Egypt is "+20" (2 digits); a number starting with "20" followed by more digits must not be
    // mistaken for some other, unrelated 2-digit-prefixed code.
    expect(splitPhoneNumber("201234567890")).toEqual({ dialCode: "+20", localNumber: "1234567890" });
  });

  it("falls back to Mauritania (the default) for a legacy number with no recognizable dial code", () => {
    expect(splitPhoneNumber("12345678")).toEqual({ dialCode: "+222", localNumber: "12345678" });
  });

  it("returns an empty local number and the default dial code for an empty/missing phone", () => {
    expect(splitPhoneNumber("")).toEqual({ dialCode: "+222", localNumber: "" });
    expect(splitPhoneNumber(undefined)).toEqual({ dialCode: "+222", localNumber: "" });
  });
});

describe("combinePhoneNumber", () => {
  it("joins a dial code and local number into the flat digits-only stored shape", () => {
    expect(combinePhoneNumber("+222", "12345678")).toBe("22212345678");
  });

  it("strips any non-digit characters from the local number first", () => {
    expect(combinePhoneNumber("+223", "98 76 54 32")).toBe("22398765432");
  });

  it("returns an empty string when there is no local number, never a bare country code", () => {
    expect(combinePhoneNumber("+222", "")).toBe("");
    expect(combinePhoneNumber("+213", "   ")).toBe("");
  });
});

describe("splitPhoneNumber / combinePhoneNumber round-trip", () => {
  it("recovers the exact same stored phone for every listed country", () => {
    for (const { dialCode } of PHONE_COUNTRY_CODES) {
      // «+1» is believed only with its full 11 digits
      const local = dialCode === "+1" ? "5551234500" : "55512345";
      const stored = combinePhoneNumber(dialCode, local);
      const { dialCode: recoveredCode, localNumber } = splitPhoneNumber(stored);
      expect(recoveredCode).toBe(dialCode);
      expect(localNumber).toBe(local);
    }
  });
});

// Fake numbers only.
describe("a number pasted from WhatsApp", () => {
  it("its country code goes to the country, the local number stays", () => {
    const mali = { dialCode: "+223", localNumber: "90000001" };
    for (const text of ["+223 90 00 00 01", "\u202a+223 90 00 00 01\u202c", "0022390000001", "22390000001", "(+223) 90-00-00-01", "+٢٢٣ ٩٠٠٠٠٠٠١"]) expect(detectPhone(text, "+222")).toEqual(mali);
    expect(detectPhone("+222 40 00 00 01", "+223")).toEqual({ dialCode: "+222", localNumber: "40000001" });
    expect(detectPhone("+33 6 00 00 00 01", "+222")).toEqual({ dialCode: "+33", localNumber: "600000001" });
    expect(detectPhone("+1 555 000 0001", "+222")).toEqual({ dialCode: "+1", localNumber: "5550000001" });
  });

  it("after a number already there, the one with «+» is meant", () => {
    expect(detectPhone("40000009+223 90 00 00 01", "+222")).toEqual({ dialCode: "+223", localNumber: "90000001" });
  });

  it("a local number stays local, whatever its first digits", () => {
    for (const local of ["22300001", "33000001", "44000001", "20000001"]) expect(detectPhone(local, "+222")).toEqual({ dialCode: "+222", localNumber: local });
    for (const local of ["33000001", "44000001", "20000001"]) expect(splitPhoneNumber(local)).toEqual({ dialCode: "+222", localNumber: local });
    expect(detectPhone("9010000001", "+234")).toEqual({ dialCode: "+234", localNumber: "9010000001" });
  });

  it("typed one digit after another, it ends the same", () => {
    let phone = { dialCode: "+222", localNumber: "" };
    for (const d of "+22390000001") phone = detectPhone(phone.localNumber + d, phone.dialCode);
    expect(phone).toEqual({ dialCode: "+223", localNumber: "90000001" });
  });

  it("a country not in the list keeps the whole number, never under +222", () => {
    const phone = detectPhone("+977 980 000 0001", "+222");
    expect(phone).toEqual({ dialCode: "+", localNumber: "9779800000001" });
    const stored = combinePhoneNumber(phone.dialCode, phone.localNumber);
    expect(stored).toBe("9779800000001");
    expect(splitPhoneNumber(stored)).toEqual(phone);
  });

  it("knows a whole number from a piece of text", () => {
    expect(["+223 90 00 00 01", "\u202a+223 90 00 00 01\u202c", "40000001"].map(isWholePhone)).toEqual([true, true, true]);
    expect(["90 00", "DEMO 90000001", ""].map(isWholePhone)).toEqual([false, false, false]);
  });
});

describe("a number saved with two codes (222 223 …)", () => {
  it("is read, opened and written to by its own", () => {
    expect(dropDoubledCode("22222390000001")).toBe("22390000001");
    expect(dropDoubledCode("22222240000001")).toBe("22240000001");
    expect(splitPhoneNumber("22222390000001")).toEqual({ dialCode: "+223", localNumber: "90000001" });
    expect(buildWhatsAppLink("22222390000001")).toBe("https://wa.me/22390000001");
  });

  it("a right one is left alone", () => {
    for (const ok of ["22222300001", "22240000001", "22390000001", "2222230"]) expect(dropDoubledCode(ok)).toBe(ok);
  });
});
