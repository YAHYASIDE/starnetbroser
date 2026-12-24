import { describe, expect, it } from "vitest";
import { teamPhoneLines } from "./teamPhones";

const NOW = Date.parse("2026-12-24T12:00:00");
const base = { who: {}, waiting: [], offers: {}, oldUntil: NOW + 86_400_000, now: NOW };

describe("👥 the team's phones on the new system", () => {
  it("nobody yet: what to do", () => {
    expect(teamPhoneLines(base)).toEqual([{ level: "info", text: "لم يظهر هاتف آخر من الفريق بعد. حدّث التطبيق على هواتف الفريق وافتحه مرة" }]);
  });

  it("a phone that came: how many sign-ins it has, and since when", () => {
    const lines = teamPhoneLines({
      ...base,
      who: { m1: { name: "المسؤول 2", at: "" }, m2: { at: "" } },
      offers: { m1: { count: 812, at: NOW - 5 * 60_000 }, m9: { count: 3, at: NOW } },
    });
    expect(lines).toEqual([
      { level: "ok", text: "«المسؤول 2»: عنده جلسات 812 جهازًا · آخرها منذ 5 دقائق" },
      { level: "ok", text: "«هاتف بلا اسم»: لم يعرض جلسة بعد" },
    ]);
  });

  it("this phone is not one of the others: alone on the new system, he is told what to do", () => {
    const who = { me: { name: "YAHYA 1", at: "" }, m1: { name: "المسؤول 2", at: "" } };
    expect(teamPhoneLines({ ...base, who, me: "me" }).map((l) => l.text)).toEqual(["«المسؤول 2»: لم يعرض جلسة بعد"]);
    expect(teamPhoneLines({ ...base, who: { me: who.me }, me: "me" })[0]!.text).toContain("لم يظهر هاتف آخر من الفريق بعد");
  });

  it("a phone with the older app is on top, with the day the older way ends", () => {
    const input = { ...base, who: { m1: { name: "المسؤول 2", at: "" } }, waiting: [{ name: "اللابتوب" }], oldUntil: Date.parse("2027-01-07T12:00:00") };
    expect(teamPhoneLines(input)[0]).toEqual({ level: "warn", text: "«اللابتوب»: حدّث تطبيقه وافتحه مرة. إلى ذلك الحين يصله كل شيء بالطريق القديم، حتى 07/01" });
    expect(teamPhoneLines({ ...input, oldUntil: null })[0]!.text).toContain("لا تصله الدردشة ولا الجلسات قبل ذلك");
  });
});
