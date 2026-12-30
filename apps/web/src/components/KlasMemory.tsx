"use client";

import { FormEvent, useState } from "react";
import { canUndoKlas, loadKlasLog, undoKlasAction } from "@/lib/klasLog";
import { addFact, forgetFact, forgetWay, loadFacts, loadWays, saveFacts, saveWays } from "@/lib/klasMemory";

/** 🧠 What «كلاص» learned, in his hands: the jobs it knows (with their presses), what he told it, what it recorded - each can be forgotten or
 * taken back, and he teaches from here. */
export function KlasMemory({ onChanged, onWatch, onNewChat }: { onChanged: () => void; onWatch: () => void; onNewChat?: () => void }) {
  const [facts, setFacts] = useState(loadFacts);
  const [ways, setWays] = useState(loadWays);
  const [log, setLog] = useState(() => loadKlasLog().slice(0, 30));
  const [fact, setFact] = useState("");

  function teach(event: FormEvent) {
    event.preventDefault();
    const next = addFact(facts, fact);
    saveFacts(next);
    setFacts(next);
    setFact("");
  }

  return (
    <div className="klas-memory">
      <h3>🎓 أعمال يعرف طريقتها ({ways.length})</h3>
      {ways.length === 0 && <p className="klas-note">لا شيء بعد. اضغط الزر واعمل العمل مرة أمامه، فيتعلّمه.</p>}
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
                const next = forgetWay(ways, w.id);
                saveWays(next);
                setWays(next);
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
      <button type="button" className="dialog-primary" onClick={onWatch}>
        🎓 شاهدني وتعلّم عملًا جديدًا
      </button>

      <h3>📌 ما قلته له ({facts.length})</h3>
      {[...facts].reverse().map((f) => (
        <div key={f.id} className="klas-item klas-item-row">
          <bdi>{f.text}</bdi>
          <button
            type="button"
            className="klas-chip"
            onClick={() => {
              const next = forgetFact(facts, f.id);
              saveFacts(next);
              setFacts(next);
            }}
          >
            انسَه
          </button>
        </div>
      ))}
      <form className="klas-teach" onSubmit={teach}>
        <input className="assistant-input" value={fact} onChange={(e) => setFact(e.target.value)} placeholder="علّمه: سالم يدفع دائمًا بنكيلي" aria-label="علّم كلاص شيئًا" />
        <button type="submit" className="dialog-secondary" disabled={!fact.trim()}>
          احفظ
        </button>
      </form>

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
                onChanged();
              }}
            >
              ↩️ تراجع
            </button>
          )}
        </div>
      ))}
      {onNewChat && (
        <button type="button" className="dialog-secondary" onClick={onNewChat}>
          ✨ محادثة جديدة (يبقى ما تعلّمه)
        </button>
      )}
    </div>
  );
}
