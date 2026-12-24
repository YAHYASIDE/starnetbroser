"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { REP_TILES, type RepTile } from "@/lib/repHome";
import { REP_WORKSPACE_EVENT } from "@/lib/repCopyApply";
import { REP_MODE_EVENT } from "@/lib/repDeviceTransfer";
import { phoneLinkView } from "@/lib/repLinkPhone";
import { homeSyncLine, SHEET_ICON, type SheetLine } from "@/lib/repLinkSheet";
import { REP_LINK_EVENT } from "@/lib/repLinkState";

const TILES: RepTile[] = ["soon", "debt", "login"];

/** 🏠 «أجهزتي»: the rep's three questions of the day - a tap narrows the list under them, a second tap opens it again. */
export function RepHomeTiles({ counts, active, onPick }: { counts: Record<RepTile, number>; active: RepTile | null; onPick: (tile: RepTile | null) => void }) {
  return (
    <section className="rep-home-tiles" aria-label="ما يحتاجك اليوم" data-tour="rep-home-tiles">
      {TILES.map((tile) => (
        <button
          key={tile}
          type="button"
          className={`rep-home-tile rep-home-tile-${tile}${counts[tile] === 0 ? " is-zero" : ""}${active === tile ? " is-active" : ""}`}
          aria-pressed={active === tile}
          onClick={() => onPick(active === tile ? null : tile)}
        >
          <strong>{counts[tile]}</strong>
          <span>{REP_TILES[tile].label}</span>
        </button>
      ))}
    </section>
  );
}

/** 🔄 One line: did everything of his reach the operator. A tap opens «المزامنة مع المسؤول» in the settings. */
export function RepHomeSyncLine() {
  const [line, setLine] = useState<SheetLine | null>(null);
  useEffect(() => {
    let timer = 0;
    const read = () => {
      timer = 0;
      setLine(homeSyncLine(phoneLinkView(), new Date()));
    };
    // several saves in one round: read once, a moment later (and never before the page itself is on the screen)
    const soon = () => {
      if (!timer) timer = window.setTimeout(read, 400);
    };
    soon();
    const every = window.setInterval(soon, 60_000);
    for (const e of [REP_LINK_EVENT, REP_MODE_EVENT, REP_WORKSPACE_EVENT]) window.addEventListener(e, soon);
    return () => {
      window.clearInterval(every);
      window.clearTimeout(timer);
      for (const e of [REP_LINK_EVENT, REP_MODE_EVENT, REP_WORKSPACE_EVENT]) window.removeEventListener(e, soon);
    };
  }, []);
  if (!line) return null;
  return (
    <Link href="/settings" className={`rep-home-sync rep-home-sync-${line.level}`} data-tour="rep-home-sync">
      <span aria-hidden="true">{line.level === "bad" ? "🔗" : SHEET_ICON[line.level]}</span> {line.text}
    </Link>
  );
}
