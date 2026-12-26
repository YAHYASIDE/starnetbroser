"use client";

import { useMemo, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { deviceEmail, duplicatesSummary, findDuplicates, type DupGroup } from "@/lib/duplicateDevices";
import type { StarlinkAccountSummary } from "@starnet/shared";

/**
 * 🔁 «المكرر» (his Nov 28 2026): every email / name shared by two or more devices, with the devices - so a double entry (or a
 * device given to two reps) is seen at once. The rows of such devices carry the same mark in the reps' tables.
 */
export function DuplicatesButton({ accounts }: { accounts: StarlinkAccountSummary[] }) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => findDuplicates(accounts), [accounts]);
  const summary = duplicatesSummary(groups);
  const nameOf = (id: string) => accounts.find((a) => a.id === id);
  const sorted: DupGroup[] = [...groups].sort((a, b) => b.ids.length - a.ids.length || a.kind.localeCompare(b.kind));
  return (
    <>
      <button type="button" className={`dialog-secondary${summary ? " rep-dup-chip" : ""}`} onClick={() => setOpen(true)}>
        {summary ?? "🔁 لا مكرر"}
      </button>
      {open && (
        <PartySheet title="🔁 المكرر في الأجهزة" onClose={() => setOpen(false)}>
          {sorted.length === 0 ? (
            <p className="settings-hint">لا يوجد جهاز مكرر: لا إيميل ولا اسم يتكرر.</p>
          ) : (
            <>
              <p className="settings-hint">أجهزة تتكرر فيها قيمة واحدة. قد يكون إدخالاً مرتين، أو جهازاً أُعطي لأكثر من مندوب. راجعها وعدّل أو احذف ما لا يلزم.</p>
              <ul className="rep-dup-list">
                {sorted.map((g) => (
                  <li key={`${g.kind}|${g.value}`}>
                    <strong>
                      {g.kind === "email" ? "📧 إيميل" : "🏷️ اسم"} مكرر ({g.ids.length}): <bdi dir="ltr">{g.value}</bdi>
                    </strong>
                    <ul>
                      {g.ids.map((id) => {
                        const a = nameOf(id);
                        return (
                          <li key={id}>
                            {a?.name || "بلا اسم"}
                            {a && deviceEmail(a) && g.kind === "name" ? (
                              <small>
                                {" "}
                                · <bdi dir="ltr">{deviceEmail(a)}</bdi>
                              </small>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            </>
          )}
        </PartySheet>
      )}
    </>
  );
}
