"use client";

import { SHEET_ICON, type SheetLine } from "@/lib/repLinkSheet";

/** The answer on top of a sync screen, in its color. */
export function LinkVerdict({ line, tour }: { line: SheetLine; tour?: string }) {
  return (
    <div className={`link-verdict link-verdict-${line.level}`} role="status" {...(tour ? { "data-tour": tour } : {})}>
      <strong>
        {SHEET_ICON[line.level]} {line.text}
      </strong>
      <LineNames names={line.names} />
    </div>
  );
}

/** What is worth saying under it, one thing a line; the devices of a line open with a tap. */
export function LinkLines({ lines }: { lines: SheetLine[] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="link-lines">
      {lines.map((l) => (
        <li key={l.text} className={`link-line-${l.level}`}>
          <span>
            {SHEET_ICON[l.level]} {l.text}
          </span>
          <LineNames names={l.names} />
        </li>
      ))}
    </ul>
  );
}

const SHOWN = 60;

function LineNames({ names }: { names?: string[] }) {
  if (!names?.length) return null;
  return (
    <details className="link-names">
      <summary>{names.length === 1 ? "ما هو؟" : "ما هي؟"}</summary>
      <ul>
        {names.slice(0, SHOWN).map((n, i) => (
          <li key={i}>
            <bdi>{n}</bdi>
          </li>
        ))}
        {names.length > SHOWN && <li>و{names.length - SHOWN} غيرها</li>}
      </ul>
    </details>
  );
}
