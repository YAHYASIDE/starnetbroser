/**
 * 👁️ What «كلاص» sees of STAR NET (his Dec 29 2026 choice: «متصفح Starlink وصفحات STAR NET»): the page he was on when he
 * called it, as its visible words - so «هذا الزبون» or «ماذا يعني هذا الرقم؟» make sense. Never the codes page or the
 * settings (keys, tokens), and key-like text is masked. Pure.
 */

import { withoutSecrets } from "./klasData";

export interface KlasScreen {
  route: string;
  text: string;
}

const MAX_SCREEN = 3500;
const PRIVATE_ROUTES = [/^\/mailboxes/, /^\/settings/, /^\/login/, /^\/pin/];

export function screenOf(route: string, visibleText: string): KlasScreen | null {
  if (!route || PRIVATE_ROUTES.some((r) => r.test(route))) return null;
  const text = String(withoutSecrets(visibleText.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim())).slice(0, MAX_SCREEN);
  return text ? { route, text } : null;
}

export function screenWords(screen: KlasScreen | null | undefined): string {
  if (!screen) return "";
  return `\nWHAT HE SEES NOW (STAR NET page ${screen.route}, its words as on his screen - "this/هذا" may refer to it):\n${screen.text}\n`;
}
