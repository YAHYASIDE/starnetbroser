"use client";

import { useEffect, useState } from "react";
import { LONG_TASKS_KEY, parseLongTasks, worstTasks } from "@/lib/longTasks";

interface Exit {
  at: number;
  reason: string;
  process?: string;
  text: string;
  stack?: string;
}

const when = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** ⚙️ «🩺 فحص التعليق»: why the app's last runs ended (a hang with the code that was stuck) and the page's longest blocks. Names only - no data. */
export function HangProbeSection() {
  const [exits, setExits] = useState<Exit[]>([]);
  const [tasks, setTasks] = useState(() => worstTasks([]));
  const [note, setNote] = useState("");

  const load = () => {
    setTasks(worstTasks(parseLongTasks(window.localStorage.getItem(LONG_TASKS_KEY))));
    void import("@starnet/local-browser-plugin").then((m) => m.LocalBrowser.exitReasons()).then((r) => setExits(r.items)).catch(() => undefined);
  };
  useEffect(load, []);

  const report = () =>
    [
      "== exits ==",
      ...exits.map((e) => `${when(e.at)} ${e.reason} ${e.text}${e.stack ? `\n${e.stack}` : ""}`),
      "== long tasks (ms) ==",
      ...tasks.map((t) => `${when(t.task.at)} ${t.task.ms} ${t.task.page}`),
    ].join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report());
      setNote("✓ نُسخ التقرير - الصقه لي (أسماء أكواد فقط، لا بيانات ولا كلمات سر)");
    } catch {
      setNote("لم يُنسخ - صوّر الشاشة بدلًا");
    }
  };

  const hangs = exits.filter((e) => e.reason === "anr");
  return (
    <section className="section" id="hang-probe">
      <h2 className="section-title">🩺 فحص التعليق</h2>
      <p className="settings-hint">
        عند «STAR NET لا يستجيب» يحتفظ أندرويد بسبب الإغلاق وبالسطر الذي علق فيه. هنا ما سُجّل، لأعرف أي جزء يُعلّق التطبيق. عُلّق مؤخرًا: {hangs.length} مرة.
      </p>
      {exits.length === 0 ? (
        <p className="settings-hint">لا شيء مسجّل بعد (يحتاج أندرويد 11 فما فوق).</p>
      ) : (
        <ul className="portal-log">
          {exits.map((e) => (
            <li key={e.at}>
              <strong>{e.reason === "anr" ? "⛔ علّق" : e.reason}</strong> <small dir="ltr">{when(e.at)}</small>
              {e.stack && <pre className="portal-rules-text" dir="ltr" style={{ maxHeight: 160, overflow: "auto" }}>{e.stack.split("\n").slice(0, 14).join("\n")}</pre>}
            </li>
          ))}
        </ul>
      )}
      <h4 className="portal-list-title">⏱️ أطول مرات تجمّد الصفحة</h4>
      {tasks.length === 0 ? (
        <p className="settings-hint">لم تُسجَّل بعد (تُسجَّل كل مرة تتجمد الصفحة 0.2 ثانية فأكثر).</p>
      ) : (
        <ul className="portal-log">
          {tasks.map((t) => (
            <li key={t.task.at}>
              <strong dir="ltr">{(t.task.ms / 1000).toFixed(1)}s</strong> <small dir="ltr">{when(t.task.at)} · {t.task.page}</small>
            </li>
          ))}
        </ul>
      )}
      <div className="wa-suggest-actions">
        <button type="button" className="dialog-primary" onClick={() => void copy()}>
          📋 انسخ التقرير
        </button>
        <button type="button" className="dialog-secondary" onClick={load}>
          🔄 حدّث
        </button>
      </div>
      {note && <p className="settings-hint">{note}</p>}
    </section>
  );
}
