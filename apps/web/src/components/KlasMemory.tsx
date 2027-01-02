"use client";

import { FormEvent, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { canUndoKlas, loadKlasLog, undoKlasAction } from "@/lib/klasLog";
import { loadTasks, stepWords, taskAdvice, taskStateWords } from "@/lib/klasTasks";
import { loadClientStore } from "@/lib/clientStore";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { addFact, factsFull, forgetFact, forgetWay, loadFacts, loadWays, updateFacts, updateWays } from "@/lib/klasMemory";
import { dropKlasNote, klasNotes } from "@/lib/klasNotes";

/** 🧠 What «كلاص» learned, in his hands: the jobs it knows (with their presses), what he told it, what it recorded - each can be forgotten or
 * taken back (settings ← «على شاشة الهاتف»: «كلاص» itself is only the button over the screen, his Jan 1 2027 choice). */
export function KlasMemory({ onClose }: { onClose: () => void }) {
  const [facts, setFacts] = useState(loadFacts);
  const [ways, setWays] = useState(loadWays);
  const [log, setLog] = useState(() => loadKlasLog().slice(0, 30));
  const [tasks] = useState(() => loadTasks().slice(0, 20));
  const [fact, setFact] = useState("");
  const [notes, setNotes] = useState(klasNotes);
  const [names] = useState(() => new Map([...Object.values(loadClientStore()).map((c) => [c.id, `👤 ${c.name}`] as const), ...loadDemoAccounts([]).map((d) => [d.id, `📡 ${d.name}`] as const)]));

  function teach(event: FormEvent) {
    event.preventDefault();
    setFacts(updateFacts((list) => addFact(list, fact)));
    setFact("");
  }

  return (
    <PartySheet title="🧠 ما تعلّمه كلاص" onClose={onClose}>
    <div className="klas-memory">
      <h3>🎓 أعمال يعرف طريقتها ({ways.length})</h3>
      {ways.length === 0 && <p className="klas-note">لا شيء بعد. عندما يُكمل عملًا طلبته منه، يحفظ طريقته هنا.</p>}
      {[...ways].reverse().map((w) => (
        <details key={w.id} className="klas-item">
          <summary>
            <bdi>
              {w.shown ? "⭐ " : ""}
              {w.task}
            </bdi>
            <button
              type="button"
              className="klas-chip"
              onClick={(e) => {
                e.preventDefault();
                setWays(updateWays((list) => forgetWay(list, w.id)));
              }}
            >
              انسَه
            </button>
          </summary>
          <ol>
            {w.steps.map((s, i) => (
              <li key={i}>
                <bdi>{s}</bdi>
              </li>
            ))}
          </ol>
        </details>
      ))}
      <h3>📌 ما قلته له ({facts.length})</h3>
      {[...facts].reverse().map((f) => (
        <div key={f.id} className="klas-item klas-item-row">
          <bdi>{f.text}</bdi>
          <button
            type="button"
            className="klas-chip"
            onClick={() => {
              setFacts(updateFacts((list) => forgetFact(list, f.id)));
            }}
          >
            انسَه
          </button>
        </div>
      ))}
      <form className="klas-teach" onSubmit={teach}>
        <input className="assistant-input" value={fact} onChange={(e) => setFact(e.target.value)} placeholder="علّمه: سالم يدفع دائمًا بنكيلي" aria-label="علّم كلاص شيئًا" />
        <button type="submit" className="dialog-secondary" disabled={!fact.trim() || factsFull(facts)}>
          احفظ
        </button>
      </form>
      {factsFull(facts) && <p className="klas-note">⚠️ الذاكرة ممتلئة. احذف ما لا تحتاجه بـ«انسَه» ليتعلم الجديد.</p>}
      <p className="klas-note">☁️ ما تعلّمه يدخل النسخة الاحتياطية، ويصل إلى هواتف الفريق. لا يصل إلى المندوبين.</p>

      <h3 data-tour="klas-notes">📝 ملاحظاته على الزبائن والأجهزة ({notes.length})</h3>
      {notes.length === 0 && <p className="klas-note">لا ملاحظات بعد. قل له: «تذكّر عن سالم أنه يدفع آخر الشهر».</p>}
      {notes.map((n) => (
        <div key={`${n.kind}${n.ownerId}${n.noteId ?? ""}`} className="klas-item klas-item-row">
          <span>
            <bdi>{n.text}</bdi>
            <small>
              <bdi>{names.get(n.ownerId) ?? "محذوف"}</bdi>
            </small>
          </span>
          <button
            type="button"
            className="klas-chip"
            onClick={() => {
              dropKlasNote(n);
              setNotes(klasNotes());
            }}
          >
            انسَه
          </button>
        </div>
      ))}

      <h3>📜 ما سجّله ({log.length})</h3>
      {log.length === 0 && <p className="klas-note">لم يسجّل شيئًا بعد.</p>}
      {log.map((a) => (
        <div key={a.id} className="klas-item klas-item-row">
          <span>
            <bdi>{a.undoneAt ? `↩️ ${a.text}` : a.text}</bdi>
            <small>
              <bdi dir="ltr">{a.at.slice(0, 16).replace("T", " ")}</bdi>
            </small>
          </span>
          {canUndoKlas(a) && (
            <button
              type="button"
              className="klas-chip"
              onClick={() => {
                if (!undoKlasAction(a.id)) return;
                setLog(loadKlasLog().slice(0, 30));
              }}
            >
              ↩️ تراجع
            </button>
          )}
        </div>
      ))}

      <h3 data-tour="klas-tasks">🧾 آخر أعماله ({tasks.length})</h3>
      {tasks.length === 0 && <p className="klas-note">لا أعمال بعد. كل طلب تعطيه له يظهر هنا: ماذا فعل، ولماذا توقف، وكم كلّف.</p>}
      {tasks.map((t) => (
        <details key={t.id} className="klas-item">
          <summary>
            <span>
              <bdi>{t.words}</bdi>
              <small>
                {taskStateWords(t)} · <bdi dir="ltr">{new Date(t.at).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</bdi>
              </small>
            </span>
          </summary>
          {t.why && <p className="klas-note">السبب: {t.why}</p>}
          {taskAdvice(t) && <p className="klas-note">{taskAdvice(t)}</p>}
          {t.steps.length > 0 && (
            <ol>
              {t.steps.map((s, i) => (
                <li key={i}>
                  <bdi>{stepWords(s)}</bdi>
                </li>
              ))}
            </ol>
          )}
          <p className="klas-note">
            {t.more ? `وخطوات أخرى: ${t.more} · ` : ""}سأل Claude: {t.calls} · الكلفة تقريبًا <bdi dir="ltr">{t.cost.toFixed(3)}$</bdi>
          </p>
        </details>
      ))}
    </div>
    </PartySheet>
  );
}
