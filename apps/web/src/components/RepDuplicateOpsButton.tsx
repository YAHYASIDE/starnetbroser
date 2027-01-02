"use client";

import { useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { clock, type RepOpGroup } from "@/lib/repDuplicateOps";

/**
 * 🔁 «عمليات مكررة» (his Nov 29 2026 «عمليات أضيفها عليه تتكرر وأنا لا أجدها»): the same operation twice on this rep's account -
 * each group with the day and when each copy was recorded; the rows carry the same red mark in the tables (tap a row there →
 * the operation sheet to edit or delete the copy). Nothing is deleted by itself.
 */
export function RepDuplicateOpsButton({ groups }: { groups: RepOpGroup[] }) {
  const [open, setOpen] = useState(false);
  if (groups.length === 0) return null;
  return (
    <>
      <button type="button" className="dialog-secondary rep-dup-chip" onClick={() => setOpen(true)}>
        🔁 {groups.length} عملية مكررة في حسابه
      </button>
      {open && (
        <PartySheet title="🔁 عمليات مكررة" onClose={() => setOpen(false)}>
          <p className="settings-hint">
            عمليات متطابقة في كل شيء (النوع والمبلغ والعملة واليوم). قد تكون سُجّلت مرتين. تجدها في الجداول بخط أحمر وكتابة «🔁 تتكرر»: اضغط السطر ثم
            عدّل أو احذف النسخة الزائدة. لا يُحذف شيء وحده، وقد تكون عمليتين حقيقيتين فراجع قبل الحذف.
          </p>
          <ul className="rep-dup-list">
            {groups.map((g) => (
              <li key={g.signature}>
                <strong>
                  {g.label} · ×{g.rows.length}
                </strong>
                <ul>
                  {g.rows.map((r) => (
                    <li key={r.id}>
                      سُجلت <bdi dir="ltr">{r.createdAt.slice(0, 10)} {clock(r.createdAt)}</bdi>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </PartySheet>
      )}
    </>
  );
}
