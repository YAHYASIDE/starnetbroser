"use client";

import { useState } from "react";
import { PartySheet } from "./AccountsSection";
import { DateInput, TimeInput } from "./DateInput";
import { reminderWhenLabel } from "@/lib/deviceReminders";
import {
  addReminder,
  dayFromNow,
  deleteReminder,
  doneReminder,
  editReminder,
  MAX_REMINDER_NOTE,
  reminderAt,
  reminderFields,
  reminderProblem,
  remindersOf,
  remindFollowUp,
  reopenReminder,
  updateMyReminders,
  type MyReminder,
  type ReminderKind,
} from "@/lib/myReminders";
import { reminderCanRing } from "@/lib/reminderAlarms";
import { useMyReminders } from "@/lib/useMyReminders";

const DAYS: [string, number][] = [
  ["اليوم", 0],
  ["غدًا", 1],
  ["بعد 3 أيام", 3],
  ["بعد أسبوع", 7],
];
const HOURS: [string, string][] = [
  ["9 صباحًا", "09:00"],
  ["12 ظهرًا", "12:00"],
  ["5 مساءً", "17:00"],
  ["9 مساءً", "21:00"],
];

/** ⏰ «تذكير» on one customer or device (lib/myReminders.ts): the date, the hour (picked each time), the note - and what is
 * already set on it: «✓ تم», edit, delete.
 * `follow` = of one open conversation (lib/followUps.ts): it has one reminder, a new one takes its place. */
export function ReminderSheet({ kind, targetId, name, follow, onClose }: { kind: ReminderKind; targetId: string; name: string; follow?: { id: string; note: string }; onClose: () => void }) {
  const all = useMyReminders();
  const { open, done } = follow ? remindersOf(all.filter((r) => r.followId === follow.id), kind, targetId) : remindersOf(all, kind, targetId);
  const [editing, setEditing] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState(follow?.note ?? "");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function clear() {
    setEditing(null);
    setDate("");
    setTime("");
    setNote(follow?.note ?? "");
  }

  /** A chip: what it sets, and «اختر…» goes once it is answered. */
  function pick(set: () => void) {
    set();
    setMessage(null);
  }

  function edit(r: MyReminder) {
    const fields = reminderFields(r.at);
    setEditing(r.id);
    setDate(fields.date);
    setTime(fields.time);
    setNote(r.note);
    setMessage(null);
  }

  async function save() {
    const problem = reminderProblem({ date, time, note }, Date.now());
    if (problem) return setMessage({ ok: false, text: problem });
    const at = reminderAt(date, time)!;
    const saved = updateMyReminders((list) => (editing ? editReminder(list, editing, { at, note }) : follow ? remindFollowUp(list, { kind, targetId, name, at, note, followId: follow.id }) : addReminder(list, { kind, targetId, name, at, note })));
    if (!saved) return setMessage({ ok: false, text: "ذاكرة الهاتف ممتلئة - لم يُحفظ التذكير" });
    clear();
    setMessage({ ok: true, text: `✓ حُفظ - يرن ${reminderWhenLabel({ at, fired: false }, Date.now())}` });
    if (!(await reminderCanRing())) {
      setMessage({ ok: false, text: "✓ حُفظ ويظهر أعلى الرئيسية يومها، لكن إشعارات التطبيق مقفلة في هاتفك: افتحها من إعدادات الهاتف ← التطبيقات ← STAR NET ← الإشعارات" });
    }
  }

  return (
    <PartySheet title={`⏰ تذكير - ${name}`} onClose={onClose}>
      <div className="tool-form reminder-form" onInput={() => message && !message.ok && setMessage(null)}>
        {open.length > 0 && (
          <ul className="reminder-list">
            {open.map((r) => (
              <li key={r.id} className={r.at <= Date.now() ? "device-reminder-due" : undefined}>
                <strong>⏰ {reminderWhenLabel({ at: r.at, fired: false }, Date.now())}</strong>
                <span dir="auto">{r.note}</span>
                {r.by && <small className="author-mark">✍️ {r.by}</small>}
                <div className="reminder-actions">
                  <button type="button" onClick={() => updateMyReminders((list) => doneReminder(list, r.id))}>
                    ✓ تم
                  </button>
                  <button type="button" onClick={() => edit(r)}>
                    ✎ تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm("حذف هذا التذكير من كل الهواتف؟")) return;
                      updateMyReminders((list) => deleteReminder(list, r.id));
                      if (editing === r.id) clear();
                    }}
                  >
                    🗑 حذف
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <strong className="reminder-form-title">{editing ? "✎ تعديل التذكير" : open.length > 0 ? (follow ? "غيّر الموعد" : "＋ تذكير آخر") : "متى أذكّرك؟"}</strong>
        <div className="tool-chips">
          {DAYS.map(([label, days]) => {
            const value = dayFromNow(days, Date.now());
            return (
              <button key={label} type="button" className={`tool-chip${date === value ? " tool-chip-on" : ""}`} onClick={() => pick(() => setDate(value))}>
                {label}
              </button>
            );
          })}
        </div>
        <DateInput className="search-input" value={date} onChange={(e) => setDate(e.target.value)} aria-label="تاريخ التذكير" />
        <div className="tool-chips">
          {HOURS.map(([label, value]) => (
            <button key={value} type="button" className={`tool-chip${time === value ? " tool-chip-on" : ""}`} onClick={() => pick(() => setTime(value))}>
              {label}
            </button>
          ))}
        </div>
        <TimeInput className="search-input" value={time} onChange={(e) => setTime(e.target.value)} aria-label="ساعة التذكير" />
        <textarea
          className="search-input"
          rows={2}
          dir="auto"
          maxLength={MAX_REMINDER_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="الملاحظة - مثال: اتصل به ليدفع الباقي"
          aria-label="ملاحظة التذكير"
        />
        {message && <p className={`settings-hint ${message.ok ? "telegram-running" : "telegram-stopped"}`}>{message.text}</p>}
        <button type="button" className="dialog-primary" onClick={() => void save()}>
          {editing ? "💾 حفظ التعديل" : "⏰ حفظ التذكير"}
        </button>
        {editing && (
          <button type="button" className="dialog-secondary" onClick={clear}>
            إلغاء التعديل
          </button>
        )}
        <p className="settings-hint">يظهر أعلى الرئيسية يومه ويرن في ساعته على كل هواتف المسؤولين، ويبقى حتى تضغط «✓ تم». لا يراه المندوب ولا الزبون.</p>

        {done.length > 0 && (
          <details className="device-note-log">
            <summary>✓ تذكيرات انتهت ({done.length})</summary>
            <ul>
              {done.slice(0, 20).map((r) => (
                <li key={r.id}>
                  <bdi dir="ltr">{reminderFields(r.at).date}</bdi>
                  <span dir="auto">
                    {r.note}
                    {r.doneBy ? ` · ✓ ${r.doneBy}` : ""}
                  </span>
                  <button type="button" className="text-action" onClick={() => updateMyReminders((list) => reopenReminder(list, r.id))}>
                    ↩️ إرجاع
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </PartySheet>
  );
}

/** ⏰ The amber line of the next reminder on a card: tap = the sheet, «✓ تم» ends it. */
export function ReminderLine({ reminder, onOpen }: { reminder: MyReminder; onOpen: () => void }) {
  return (
    <div className={`device-reminder-line${reminder.at <= Date.now() ? " device-reminder-due" : ""}`}>
      <button type="button" className="device-reminder-open" dir="auto" onClick={onOpen}>
        ⏰ {reminderWhenLabel({ at: reminder.at, fired: false }, Date.now())} · {reminder.note}
      </button>
      <button type="button" className="device-reminder-done" onClick={() => updateMyReminders((list) => doneReminder(list, reminder.id))}>
        ✓ تم
      </button>
    </div>
  );
}
