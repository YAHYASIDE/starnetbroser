// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { chooseStep, doStep, findStep, isMoneyWords, isStepTarget, pageHasSecret, tapStep, typeStep, type LessonStep } from "./lesson";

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
    expect(doStep(doc, pay, { approved: true })).toBe("done");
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

describe("«يفعل كل شيء وحده»: what goes in each box is known", () => {
  const box: LessonStep = { kind: "type", label: "First name", role: "input", field: "text", put: "first", page: "/", x: 0, y: 0, money: false };

  it("writes the value so the page hears it; a filled box stays; a card, a code or a «hand» box is his", () => {
    const doc = page(`<label for="f">First name</label><input id="f"><input aria-label="Card number" id="c">`);
    const input = doc.getElementById("f") as HTMLInputElement;
    let heard = "";
    input.addEventListener("input", () => (heard = input.value));
    expect(doStep(doc, box, { value: "Demo" })).toBe("done");
    expect(heard).toBe("Demo");
    expect(doStep(doc, box, { value: "Other" })).toBe("done");
    expect(input.value).toBe("Demo");
    input.value = "";
    expect(doStep(doc, box)).toBe("yours");
    expect(doStep(doc, { ...box, put: "hand" }, { value: "Demo" })).toBe("yours");
    expect(doStep(doc, { ...box, label: "Card number", field: "card" }, { value: "x" })).toBe("yours");
    expect((doc.getElementById("c") as HTMLInputElement).value).toBe("");
  });

  it("a list that opens under the finger: its name is the step, not what is picked now", () => {
    const html = (now: string) => `<label id="l">Country</label><div role="combobox" tabindex="0" aria-labelledby="l v" aria-haspopup="listbox" id="v">${now}</div>`;
    const step = tapStep(page(html("Alpha")).getElementById("v")!, window)!;
    expect(step).toMatchObject({ kind: "tap", label: "Country", role: "combobox" });
    const list = page(html("Beta")).getElementById("v")!;
    let down = 0;
    list.addEventListener("mousedown", () => down++);
    expect(doStep(document, step)).toBe("done");
    expect(down).toBe(1);
  });

  it("another choice of the list each time: any option he presses is the step", () => {
    const doc = page(`<ul><li role="option" id="a">Alpha</li><li role="option" id="b">Beta</li></ul>`);
    const option: LessonStep = { ...box, kind: "tap", label: "Alpha", role: "option", put: "hand" };
    expect(doStep(doc, option)).toBe("yours");
    expect(isStepTarget(doc.getElementById("b")!, option, doc)).toBe(true);
    expect(isStepTarget(doc.getElementById("b")!, { ...option, put: undefined }, doc)).toBe(false);
  });

  it("a number in the words may change; a step that is not needed today is passed over, never a money one", () => {
    const next: LessonStep = { kind: "tap", label: "Cart (1)", role: "button", page: "/", x: 0, y: 0, money: false };
    const doc = page(`<button id="c">Cart (3)</button>`);
    expect(findStep(doc, next)?.id).toBe("c");
    const cookies = { ...next, label: "Accept cookies" };
    expect(doStep(doc, cookies)).toBe("missing");
    expect(doStep(doc, cookies, { next })).toBe("skip");
    expect(doStep(doc, { ...cookies, label: "Pay", money: true }, { next, approved: true })).toBe("missing");
  });

  it("a postal code is an ordinary box", () => {
    expect(typeStep(page(`<input placeholder="Postal code" id="p">`).getElementById("p")!, window)!.field).toBe("text");
  });
});
