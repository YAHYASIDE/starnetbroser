import { describe, expect, it } from "vitest";
import { buildActivationMessage } from "./activationMessage";
import { isOwnMailAddress, OWN_MAIL_NOTE } from "./ownMail";
import { buildDeviceInfoMessage, buildFullDeviceMessage } from "./whatsapp";
import type { StarlinkAccountSummary } from "@starnet/shared";

// Fake data only. 📮 His Dec 16 2026 rule: an address on starnet-om.com never carries its password in a customer's message.
const own = { name: "demo-device", expectedEmail: "demo.user@starnet-om.com", expectedEmailPassword: "DemoPass-1", wifiPassword: "WifiPass1", kitNumber: "KIT1", subscriptionId: "S1", accountNumber: "A1" } as unknown as Parameters<typeof buildActivationMessage>[0];
const other = { ...own, expectedEmail: "demo.user@gmail.com" };

describe("📮 his own mail domain in a customer's message", () => {
  it("knows an address on it (any case), and nothing else", () => {
    expect(isOwnMailAddress("a@starnet-om.com")).toBe(true);
    expect(isOwnMailAddress(" A@STARNET-OM.COM ")).toBe(true);
    expect(isOwnMailAddress("a@gmail.com")).toBe(false);
    expect(isOwnMailAddress("a@starnet-om.com.evil.io")).toBe(false);
    expect(isOwnMailAddress(undefined)).toBe(false);
  });

  it("the activation message: no password line, the forwarding note in its place; the other lines stay", () => {
    const text = buildActivationMessage(own, "زبون", new Date(2026, 11, 16));
    expect(text).not.toContain("DemoPass-1");
    expect(text).not.toContain("كلمة مرور البريد الإلكتروني");
    expect(text).toContain(OWN_MAIL_NOTE);
    expect(text).toContain("demo.user@starnet-om.com");
    expect(text).toContain("كلمة مرور شبكة Wi-Fi*: WifiPass1");
  });

  it("any other domain keeps the password line and has no note", () => {
    const text = buildActivationMessage(other, "زبون", new Date(2026, 11, 16));
    expect(text).toContain("- *كلمة مرور البريد الإلكتروني*: DemoPass-1");
    expect(text).not.toContain(OWN_MAIL_NOTE);
  });

  it("the resent device data (both builders) follow the same rule, extra emails too", () => {
    const account = { ...own, id: "d1", extraEmails: [{ address: "extra@starnet-om.com", password: "ExtraPass-2" }, { address: "extra@outlook.com", password: "KeepMe-3" }] } as unknown as StarlinkAccountSummary;
    for (const text of [buildDeviceInfoMessage(account), buildFullDeviceMessage(account)]) {
      expect(text).not.toContain("DemoPass-1");
      expect(text).not.toContain("ExtraPass-2");
      expect(text).toContain("KeepMe-3");
      expect(text).toContain(OWN_MAIL_NOTE);
    }
    const plain = { ...other, id: "d2" } as unknown as StarlinkAccountSummary;
    for (const text of [buildDeviceInfoMessage(plain), buildFullDeviceMessage(plain)]) {
      expect(text).toContain("DemoPass-1");
      expect(text).not.toContain(OWN_MAIL_NOTE);
    }
  });
});
