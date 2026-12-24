"use client";

import { useState } from "react";
import { useKeptState } from "@/lib/dataReload";
import { settingsItem, type SettingsItemId } from "@/lib/settingsGroups";
import { markWork } from "@/lib/workSpans";

/** One setting as a single folded line (icon, title, one short line); tap opens it in place. The
 * section's own heading is hidden inside (globals.css) - the line already names it.
 * ⚡ Lazy (his Dec 12 2026 «صفحة الإعدادات تجمّد 4 ثوانٍ على YAHYA 1»): a closed line builds NOTHING of its section - it
 * is built when first opened (and stays built, so what he typed isn't lost when he folds it). An open line is open again when
 * the page reads its data again (a change of the team that came in used to fold it). */
export function SettingsFold({ id, children }: { id: SettingsItemId; children: React.ReactNode }) {
  const item = settingsItem(id);
  const [open, setOpen] = useKeptState(`fold:${id}`, false);
  const [built, setBuilt] = useState(open);
  return (
    <details className="settings-fold" id={`fold-${id}`} data-tour={`fold-${id}`} open={open} onToggle={(e) => {
        // 🩺 a freeze while a section builds is named after it (his Dec 13 2026: «لا عمل مُسمّى» on /settings)
        if (e.currentTarget.open) markWork(`فتح قسم الإعدادات: ${item.title}`, 4000);
        if (e.currentTarget.open && !built) setBuilt(true);
        setOpen(e.currentTarget.open);
      }}>
      <summary className="settings-fold-summary">
        <span className="settings-fold-icon" aria-hidden="true">
          {item.icon}
        </span>
        <span className="settings-fold-text">
          <strong>{item.title}</strong>
          <small>{item.summary}</small>
        </span>
        <span className="settings-fold-chevron" aria-hidden="true">
          ‹
        </span>
      </summary>
      {/* (the hidden mark keeps the body non-empty: globals.css hides a fold whose body is empty) */}
      <div className="settings-fold-body">{built ? children : <i hidden />}</div>
    </details>
  );
}

/** Opens (and scrolls to) a setting's line - from the search, or a link like "/settings#drive". */
export function openSettingsFold(id: string): void {
  const el = document.getElementById(id.startsWith("fold-") ? id : `fold-${id}`) ?? document.getElementById(id);
  const fold = el?.closest("details.settings-fold") as HTMLDetailsElement | null;
  if (fold) fold.open = true;
  (fold ?? el)?.scrollIntoView({ block: "start", behavior: "smooth" });
}
