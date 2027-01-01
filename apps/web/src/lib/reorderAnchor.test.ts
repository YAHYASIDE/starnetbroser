import { describe, expect, it } from "vitest";
import { pickReorderAnchor } from "./reorderAnchor";

const box = (id: string, top: number, height = 100) => ({ id, top, bottom: top + height });

describe("pickReorderAnchor (the list stays where he was)", () => {
  it("nothing to do when the order did not change", () => {
    expect(pickReorderAnchor(["a", "b"], ["a", "b"], [box("a", 0)], 800)).toBeNull();
  });

  it("the card he worked on goes to the top: the next card on screen keeps its place", () => {
    // he is at c (on screen from 0), d below it; c moves to the top
    const anchor = pickReorderAnchor(["a", "b", "c", "d"], ["c", "a", "b", "d"], [box("a", -300), box("b", -200), box("c", -50), box("d", 50)], 800);
    expect(anchor).toEqual({ id: "d", top: 50 });
  });

  it("the moved card filled the screen: the first card after it, even below the screen", () => {
    const anchor = pickReorderAnchor(["a", "c", "d"], ["c", "a", "d"], [box("a", -900), box("c", -200, 1500), box("d", 1300)], 800);
    expect(anchor).toEqual({ id: "d", top: 1300 });
  });

  it("a card shown above the moved one stays the anchor (it moved down one place, not up)", () => {
    const anchor = pickReorderAnchor(["a", "b", "c"], ["c", "a", "b"], [box("a", -500), box("b", 10), box("c", 110)], 800);
    expect(anchor).toEqual({ id: "b", top: 10 });
  });

  it("nothing on screen: no anchor", () => {
    expect(pickReorderAnchor(["a", "b"], ["b", "a"], [box("a", -500), box("b", -300)], 800)).toBeNull();
  });
});
