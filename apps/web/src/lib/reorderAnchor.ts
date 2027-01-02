/**
 * 📍 «لا ترجعوني فوق» (his Jan 1 2027 ask): the customer he just worked on (a statement sent, an edit) becomes the last activity and moves
 * to the top of the list - the list stays where he was instead of following that card up. Pure: which card keeps its place on screen
 * when the order changes. The card that moved up is never the anchor; the first card on screen that did not move up is (or, when the
 * moved card fills the screen, the first card after it), and the page is scrolled so that card stays at the same height.
 */

export interface CardBox {
  id: string;
  /** on-screen top and bottom (px), in the old order */
  top: number;
  bottom: number;
}

export function pickReorderAnchor(oldIds: string[], newIds: string[], boxes: CardBox[], screenHeight: number): { id: string; top: number } | null {
  if (oldIds.length === newIds.length && oldIds.every((id, i) => newIds[i] === id)) return null;
  const oldIndex = new Map(oldIds.map((id, i) => [id, i]));
  const newIndex = new Map(newIds.map((id, i) => [id, i]));
  const movedUp = (id: string) => {
    const before = oldIndex.get(id);
    const after = newIndex.get(id);
    return before === undefined || after === undefined || after < before;
  };
  const onScreen = (b: CardBox) => b.bottom > 0 && b.top < screenHeight;
  const firstShown = boxes.findIndex(onScreen);
  if (firstShown < 0) return null;
  for (let i = firstShown; i < boxes.length; i++) {
    const box = boxes[i]!;
    // past the screen: only as the card right after the moved ones that filled it
    if (box.top >= screenHeight && boxes.slice(firstShown, i).some((b) => !movedUp(b.id))) break;
    if (!movedUp(box.id)) return { id: box.id, top: box.top };
  }
  return null;
}
