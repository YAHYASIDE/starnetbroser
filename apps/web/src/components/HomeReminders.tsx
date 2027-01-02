"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PartySheet } from "./AccountsSection";
import { reminderWhenLabel } from "@/lib/deviceReminders";
import { followUpHref } from "@/lib/followUps";
import { doneReminder, dueReminders, putOffReminder, reminderTargetHref, updateMyReminders, wantsDueReminders, type MyReminder } from "@/lib/myReminders";
import { SAME_PAGE_ROUTE_EVENT } from "@/lib/shortcuts";

/**
 * ⏰ On top of the home page (his Dec 28 2026 choice «أعلى الرئيسية فقط»): the reminders whose day has come, until «✓ تم» or
 * «⏭ غدًا». One line whatever their number; it opens the list - as a tap on the phone's notification does.
 */
export function HomeReminders({ reminders, nameOf, onShowDevice }: { reminders: MyReminder[]; nameOf: (r: MyReminder) => string; onShowDevice: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const due = dueReminders(reminders, Date.now());

  useEffect(() => {
    if (wantsDueReminders(window.location.search)) {
      window.history.replaceState(null, "", window.location.pathname);
      setOpen(true);
    }
    const onRoute = (e: Event) => {
      const route = String((e as CustomEvent).detail ?? "");
      if (route.startsWith("/?") && wantsDueReminders(route.slice(1))) setOpen(true);
    };
    window.addEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
    return () => window.removeEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
  }, []);

  if (due.length === 0 && !open) return null;
  const first = due[0];

  return (
    <>
      {first && (
        <button type="button" className="backup-banner home-slim home-reminders" data-tour="home-reminders" onClick={() => setOpen(true)}>
          <span aria-hidden="true">⏰</span>
          <span>
            <strong>
              <bdi>{nameOf(first)}</bdi>: <bdi>{first.note}</bdi>
            </strong>
          </span>
          {due.length > 1 && <b className="home-reminders-more" dir="ltr">+{due.length - 1}</b>}
        </button>
      )}
      {open && (
        <PartySheet title={`⏰ تذكيرات اليوم (${due.length})`} onClose={() => setOpen(false)}>
          {due.length === 0 && <p className="settings-hint">لا تذكيرات باقية اليوم 👍</p>}
          <ul className="reminder-list">
            {due.map((r) => (
              <li key={r.id} className={r.at <= Date.now() ? "device-reminder-due" : undefined}>
                <strong>
                  {r.followId ? "💬" : r.kind === "client" ? "👤" : "📡"} <bdi>{nameOf(r)}</bdi>
                </strong>
                <span dir="auto">{r.note}</span>
                <small className="author-mark">
                  {reminderWhenLabel({ at: r.at, fired: false }, Date.now())}
                  {r.by ? ` · ✍️ ${r.by}` : ""}
                </small>
                <div className="reminder-actions">
                  <button type="button" onClick={() => updateMyReminders((list) => doneReminder(list, r.id))}>
                    ✓ تم
                  </button>
                  <button type="button" onClick={() => updateMyReminders((list) => putOffReminder(list, r.id))}>
                    ⏭ غدًا
                  </button>
                  {r.followId ? (
                    <Link href={followUpHref(r.followId)}>فتح</Link>
                  ) : r.kind === "client" ? (
                    <Link href={reminderTargetHref("client", nameOf(r))}>فتح</Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onShowDevice(nameOf(r));
                      }}
                    >
                      فتح
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </PartySheet>
      )}
    </>
  );
}
