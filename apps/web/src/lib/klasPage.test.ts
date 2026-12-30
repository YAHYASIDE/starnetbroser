// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { asksFirst, klasHands } from "./klasHands";
import { PageNumbers, pageWords, safeWords } from "./klasPage";
import { withoutSeen } from "./klasSeen";
import { watchPresses } from "./klasWatch";

const numberOf = (words: string, name: string) => Number(words.match(new RegExp(`\\[(\\d+)\\][^\\n]*«${name}`))?.[1]);

describe("👁️ what «كلاص» sees", () => {
  beforeEach(() => (document.body.innerHTML = ""));

  it("the page's words in order, with a number on every button and box; itself and hidden things are not there", () => {
    document.body.innerHTML = `<main><h1>الزبائن</h1><p>عليه <b>5000</b> أوقية</p><button>إضافة زبون</button>
      <label>الاسم <input value="سالم"></label><select aria-label="العملة"><option>أوقية</option><option selected>سيفا</option></select>
      <button disabled>حفظ</button><div style="display:none">مخفي</div></main><div data-klas><button>إرسال</button></div>`;
    const seen = pageWords("/clients", new PageNumbers());
    expect(seen).toContain("عليه 5000 أوقية");
    expect(seen).toMatch(/\[\d+\] زر «إضافة زبون»/);
    expect(seen).toMatch(/خانة «الاسم» = «سالم»/);
    expect(seen).toMatch(/قائمة «العملة» = «سيفا» من: أوقية، سيفا/);
    expect(seen).toContain("«حفظ» (غير متاح الآن)");
    expect(seen).not.toContain("مخفي");
    expect(seen).not.toContain("إرسال");
  });

  it("a wrapper without a box of its own (the app's outer one) doesn't hide the page", () => {
    const proto = Element.prototype as unknown as { checkVisibility?: () => boolean };
    proto.checkVisibility = function (this: Element) {
      return getComputedStyle(this).display !== "contents";
    };
    document.body.innerHTML = `<div style="display:contents"><main><button>إضافة زبون</button></main></div>`;
    expect(pageWords("/clients", new PageNumbers())).toContain("إضافة زبون");
    delete proto.checkVisibility;
  });

  it("an open sheet is what it sees, as for him", () => {
    document.body.innerHTML = `<main><button>تحت</button></main><div role="dialog" aria-modal="true"><button>فوق</button></div>`;
    const seen = pageWords("/", new PageNumbers());
    expect(seen).toContain("فوق");
    expect(seen).not.toContain("تحت");
  });

  it("the devices' passwords and the settings page are seen (his Dec 30 2026 choice); a card, a login code, his keys and the codes page never", () => {
    document.body.innerHTML = `<input aria-label="كلمة المرور" value="DemoPass-2"><input aria-label="رمز التحقق" value="482913"><p>البطاقة 4000 0000 0000 0002</p><p>كلمة المرور: DemoPass-3</p><p>رمز الدخول: 482914</p><p>CVV: 123</p>`;
    const seen = pageWords("/", new PageNumbers());
    expect(seen).toContain("DemoPass-2");
    expect(seen).toContain("DemoPass-3");
    expect(seen).not.toMatch(/0002|48291|: 123/);
    // what it saw is not kept
    expect(withoutSeen("هي DemoPass-2 و DemoPass-3")).toBe("هي ••• و •••");
    expect(pageWords("/mailboxes", new PageNumbers())).not.toContain("[");
    expect(safeWords("الهاتف 90000001، المبلغ 12500")).toBe("الهاتف 90000001، المبلغ 12500");

    window.history.replaceState(null, "", "/settings");
    document.body.innerHTML = `<input type="password" aria-label="مفتاح" value="DemoKey-1"><input aria-label="رمز التطبيق" value="DemoPin-1"><button>حفظ</button>`;
    const settings = pageWords("/settings", new PageNumbers());
    expect(settings).toContain("حفظ");
    expect(settings).not.toMatch(/DemoKey|DemoPin/);
    window.history.replaceState(null, "", "/");
  });

  it("a long page comes in parts, and can be searched", () => {
    document.body.innerHTML = Array.from({ length: 400 }, (_, i) => `<p>سطر رقم ${i} من هذه الصفحة الطويلة</p>`).join("");
    const n = new PageNumbers();
    expect(pageWords("/", n)).toContain("الجزء 1 من");
    expect(pageWords("/", n, { part: 2 })).not.toContain("سطر رقم 0 ");
    expect(pageWords("/", n, { find: "رقم 399" })).toContain("سطر رقم 399");
  });
});

describe("👆 its hands", () => {
  const steps: string[] = [];
  const asked: string[] = [];
  let yes = false;
  let stopped = false;
  const numbers = new PageNumbers();
  const tools = klasHands({ route: () => "/clients", go: () => {}, confirm: async (q) => (asked.push(q), yes), onStep: (s) => void steps.push(s), stopped: () => stopped }, numbers);
  const run = (name: string, input: Record<string, unknown>) => Promise.resolve(tools.find((t) => t.name === name)!.run(input)) as Promise<string>;

  beforeEach(() => {
    steps.length = asked.length = 0;
    yes = stopped = false;
  });

  it("opens a form, fills it as the keyboard does and saves; two acts asked for together run one after the other", async () => {
    document.body.innerHTML = `<button id="add">إضافة زبون</button><div id="form"></div>`;
    let typed = "";
    let saved = "";
    document.getElementById("add")!.onclick = () => {
      document.getElementById("form")!.innerHTML = `<input aria-label="الاسم"><button>حفظ</button>`;
      document.querySelector("input")!.addEventListener("input", (e) => (typed = (e.target as HTMLInputElement).value));
      [...document.querySelectorAll("button")].at(-1)!.onclick = () => (saved = typed);
    };
    const opened = await run("press", { number: numberOf(await run("look_at_screen", {}), "إضافة زبون") });
    await Promise.all([run("fill", { number: numberOf(opened, "الاسم"), text: "سالم" }), run("press", { number: numberOf(opened, "حفظ") })]);
    expect(saved).toBe("سالم");
    expect(steps).toEqual(["👆 إضافة زبون", "✍️ الاسم", "👆 حفظ"]);
  });

  it("deleting waits for his yes; «لا» presses nothing", async () => {
    let gone = 0;
    document.body.innerHTML = `<button>🗑 حذف الزبون</button>`;
    document.querySelector("button")!.onclick = () => gone++;
    const n = numberOf(await run("look_at_screen", {}), "🗑 حذف");
    expect(await run("press", { number: n })).toContain("قال لا");
    expect(gone).toBe(0);
    yes = true;
    await run("press", { number: n });
    expect(gone).toBe(1);
    expect(asked).toHaveLength(2);
  });

  it("a code box, a disabled button and a button that is gone are not touched, and «⏹» stops everything", async () => {
    document.body.innerHTML = `<input aria-label="رمز التحقق"><button disabled>حفظ</button>`;
    const seen = await run("look_at_screen", {});
    expect(await run("fill", { number: numberOf(seen, "رمز التحقق"), text: "x" })).toContain("يملؤها هو");
    expect(await run("press", { number: numberOf(seen, "حفظ") })).toContain("غير متاح");
    expect(await run("press", { number: 99999 })).toContain("لا يوجد");
    stopped = true;
    expect(await run("press", { number: 1 })).toContain("أوقفك");
    expect(steps).toEqual([]);
  });

  it("asks for what can't be taken back, not for everyday buttons", () => {
    for (const w of ["حذف", "🗑️ احذف", "فصل الهاتف", "استرجاع نسخة", "إرسال للكل", "إلغاء الاشتراك", "شراء جهاز"]) expect(asksFirst(w), w).toBe(true);
    for (const w of ["حفظ", "إضافة زبون", "سجّل الدفعة", "تفاصيل", "كشف مفصّل", "المحذوفات", "إلغاء", "تجديد"]) expect(asksFirst(w), w).toBe(false);
  });
});

describe("🎓 «شاهدني»", () => {
  it("keeps the names of what he pressed, never what he typed, nothing of «كلاص» or a private page", () => {
    document.body.innerHTML = `<button id="a">إضافة زبون</button><input aria-label="الاسم"><input type="password" aria-label="السر"><div data-klas><button id="k">انتهيت</button></div>`;
    const seen: string[] = [];
    let route = "/clients";
    const end = watchPresses((s) => seen.push(s), () => route);
    document.getElementById("a")!.click();
    const box = document.querySelector<HTMLInputElement>("input")!;
    box.value = "سالم";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector("[type=password]")!.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("k")!.click();
    route = "/mailboxes";
    document.getElementById("a")!.click();
    end();
    route = "/clients";
    document.getElementById("a")!.click();
    expect(seen).toEqual(["👆 إضافة زبون", "✍️ الاسم", "✍️ السر"]);
  });
});
