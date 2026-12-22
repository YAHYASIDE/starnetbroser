"use client";

import { authorLine, type Authored } from "@/lib/authorMark";

/**
 * ✍️ «من أضاف» on a device / an operation - very small (his Dec 22 2026 ask «يكون صغير جدا»): «✍️ YAHYA 1» who
 * recorded it, «✏️ المسؤول 2» who changed its money after (lib/authorMark.ts). `known` = what an older record has
 * instead (a «🔗 سجّله» mark on this phone); nothing is shown when nobody is known.
 */
export function AuthorMark({ record, known, className }: { record?: Authored | null; known?: string; className?: string }) {
  const line = authorLine(record, known);
  if (!line) return null;
  const title = [line.by ? `${line.linked ? "سجّله أو عدّله" : "أضافه"} ${line.by}` : "", line.editedBy ? `عدّل المبلغ ${line.editedBy}` : ""].filter(Boolean).join(" · ");
  return (
    <span className={`author-mark${className ? ` ${className}` : ""}`} title={title} data-tour="author-mark">
      {line.by && (
        <>
          {line.linked ? "🔗" : "✍️"} <bdi>{line.by}</bdi>
        </>
      )}
      {line.editedBy && (
        <>
          {line.by ? " · " : ""}✏️ <bdi>{line.editedBy}</bdi>
        </>
      )}
    </span>
  );
}
