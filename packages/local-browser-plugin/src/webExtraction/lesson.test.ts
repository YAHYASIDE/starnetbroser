// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { chooseStep, doStep, findStep, isMoneyWords, pageHasSecret, tapStep, typeStep, type LessonStep } from "./lesson";

// Fake pages only - nothing here is real Starlink content or account data.
const page = (html: string) => {
  document.body.innerHTML = html;
  return document;
};

describe("recording a step: its words, never what he typed", () => {
  it("a press on a button's inner text records the button", () => {
    const doc = page(`<button id="b"><span id="s">Next</span></button>`);
    const step = tapStep(doc.getElementById("s")!, window)!;
    expect(step).toMatchObject({ kind: "tap", label: "Next", role: "button", money: false });
  });

  it("money and commitment words are flagged", () => {
    const doc = page(`<button id="b">Place order</button><a id="a" href="/x">Subscribe</a>`);
    expect(tapStep(doc.getElementById("b")!, window)!.money).toBe(true);
    expect(tapStep(doc.getElementById("a")!, window)!.money).toBe(true);
    expect(isMoneyWords("Continue")).toBe(false);
  });

  it("a press into a box is not a tap; typing records the box's name and kind only", () => {
    const doc = page(`<label for="e">Email address</label><input id="e" type="email"><input id="p" type="password" placeholder="Password">`);
    const email = doc.getElementById("e") as HTMLInputElement;
    email.value = "someone@example.test";
    expect(tapStep(email, window)).toBeNull();
    const step = typeStep(email, window)!;
    expect(step).toMatchObject({ kind: "type", label: "Email address", field: "email" });
    expect(JSON.stringify(step)).not.toContain("someone@example.test");
    expect(typeStep(doc.getElementById("p")!, window)!.field).toBe("password");
  });

  it("a list records the option he picked", () => {
    const doc = page(`<label for="c">Country</label><select id="c"><option value="a">Alpha</option><option value="b">Beta</option></select>`);
    const select = doc.getElementById("c") as HTMLSelectElement;
    select.value = "b";
    expect(chooseStep(select, window)).toMatchObject({ kind: "choose", label: "Country", option: "Beta" });
  });

  it("a page with a typed password or a payment frame is a secret page (no picture)", () => {
    const doc = page(`<input type="password" id="p">`);
    expect(pageHasSecret(doc)).toBe(false);
    (doc.getElementById("p") as HTMLInputElement).value = "x";
    expect(pageHasSecret(doc)).toBe(true);
    expect(pageHasSecret(page(`<iframe title="Secure card payment input frame"></iframe>`))).toBe(true);
  });
});

describe("finding and doing a step again", () => {
  const next: LessonStep = { kind: "tap", label: "Next", role: "button", page: "/", x: 0.5, y: 0.5, money: false };

  it("finds the button by its words, with case and spaces forgiven", () => {
    const doc = page(`<a href="/a">Back</a><button id="n">  NEXT </button>`);
    expect(findStep(doc, next)?.id).toBe("n");
    expect(findStep(page(`<button>Back</button>`), next)).toBeNull();
  });

  it("«افعلها» presses a plain step, never types, and asks before a money step", () => {
    const doc = page(`<button id="n">Next</button><button id="pay">Pay now</button><input aria-label="Name">`);
    let pressed = "";
    doc.getElementById("n")!.addEventListener("click", () => (pressed = "next"));
    expect(doStep(doc, next)).toBe("done");
    expect(pressed).toBe("next");
    const pay: LessonStep = { ...next, label: "Pay now", money: true };
    expect(doStep(doc, pay)).toBe("ask");
    expect(doStep(doc, pay, true)).toBe("done");
    expect(doStep(doc, { ...next, kind: "type", label: "Name", role: "input", field: "text" })).toBe("yours");
    expect(doStep(page(""), next)).toBe("missing");
  });

  it("«افعلها» picks the same option of a list", () => {
    const doc = page(`<label for="c">Country</label><select id="c"><option value="a">Alpha</option><option value="b">Beta</option></select>`);
    const step: LessonStep = { kind: "choose", label: "Country", role: "select", option: "Beta", page: "/", x: 0, y: 0, money: false };
    expect(doStep(doc, step)).toBe("done");
    expect((doc.getElementById("c") as HTMLSelectElement).value).toBe("b");
  });
});
