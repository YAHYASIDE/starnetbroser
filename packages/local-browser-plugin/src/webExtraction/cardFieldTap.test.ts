// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { asksForCards, watchCardTaps } from "./cardFieldTap";

let asked: string[] = [];
let clock = 0;
let doc: Document;

const el = (id: string) => doc.getElementById(id)!;
function press(target: Element, x = 50, y = 110) {
  const e = new MouseEvent("pointerdown", { bubbles: true, clientX: x, clientY: y });
  target.dispatchEvent(e);
}
const click = (target: Element) => target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const focus = (target: Element) => target.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
/** A finger: down, the focus moves, click. */
function tap(target: Element) {
  press(target);
  focus(target);
  click(target);
}

beforeEach(() => {
  asked = [];
  clock = 1000;
  doc = document.implementation.createHTMLDocument("x");
  doc.body.innerHTML = `
    <label id="lbl" for="number">Card number</label>
    <input id="number" autocomplete="cc-number">
    <input id="holder" autocomplete="cc-name">
    <input id="exp" autocomplete="cc-exp"><input id="cvc" autocomplete="cc-csc">
    <input id="zip" autocomplete="postal-code"><input id="street" autocomplete="address-line1">
    <input id="dni" placeholder="DNI"><input id="passport" placeholder="Name as it appears on passport">
    <input id="email" type="email"><button id="save">Save</button><button id="edit"><span id="edit-in">Edit</span></button>`;
  for (const i of Array.from(doc.querySelectorAll("input"))) {
    i.getBoundingClientRect = () => ({ left: 0, right: 300, top: 100, bottom: 140 }) as DOMRect;
  }
  watchCardTaps(doc, (k) => asked.push(k), () => clock, () => true);
});

describe("when the device's page shows his cards", () => {
  it("a tap on the card number or the name on the card - once", () => {
    tap(el("number"));
    expect(asked).toEqual(["number"]);
    tap(el("holder"));
    expect(asked).toEqual(["number", "name"]);
  });

  it("no other box and no button", () => {
    for (const id of ["exp", "cvc", "zip", "street", "dni", "passport", "email", "save", "edit-in"]) tap(el(id));
    expect(asked).toEqual([]);
  });

  it("the focus coming back by itself (a dialog closed, back from another app) shows nothing", () => {
    focus(el("number"));
    expect(asked).toEqual([]);
    tap(el("exp"));
    clock += 5000;
    focus(el("number"));
    expect(asked).toEqual([]);
  });

  it("a button that opens the form with the number focused shows nothing", () => {
    press(el("edit-in"));
    focus(el("number"));
    click(el("edit-in"));
    expect(asked).toEqual([]);
  });

  it("the label over the box counts as the box; a tap far from it does not", () => {
    press(el("lbl"), 20, 90);
    focus(el("number"));
    expect(asked).toEqual(["number"]);
    press(el("lbl"), 20, 600);
    focus(el("number"));
    expect(asked).toEqual(["number"]);
  });

  it("a box that is filled already is being corrected - no list; empty again - the list", () => {
    (el("number") as HTMLInputElement).value = "4111";
    tap(el("number"));
    expect(asked).toEqual([]);
    (el("number") as HTMLInputElement).value = "";
    tap(el("number"));
    expect(asked).toEqual(["number"]);
  });

  it("the app's own clicks (not a person's) never count", () => {
    asked = [];
    const other = document.implementation.createHTMLDocument("y");
    other.body.innerHTML = `<input id="n" autocomplete="cc-number">`;
    watchCardTaps(other, (k) => asked.push(k)); // the real check: isTrusted
    const n = other.getElementById("n")!;
    tap(n);
    expect(asked).toEqual([]);
    expect(asksForCards(n)).toBe("number");
  });
});
