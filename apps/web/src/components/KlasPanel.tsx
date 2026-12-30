"use client";

import { useEffect, useRef, useState } from "react";
import { askAssistant, hasClaudeKey } from "@/lib/claudeClient";
import { klasSystem } from "@/lib/klasKnowledge";
import { learnSkill, loadFacts, loadSkills, matchSkill, saveSkills, skillFrom, usedSkill } from "@/lib/klasMemory";
import { klasTools, runCallsLocally, type KlasEffects } from "@/lib/klasTools";
import { canUndoKlas, loadKlasLog, undoKlasAction, type KlasAction } from "@/lib/klasLog";
import { addKlasStep, OVER_LIMIT, overKlasLimit } from "@/lib/klasSpend";
import { localDay } from "@/lib/eveningSummary";

export type KlasTurn = { role: "user" | "assistant"; text: string };

/** Tools whose calls never make a skill: what he taught, a message's words, a page to open, passwords. */
const NOT_LEARNED = new Set(["remember_fact", "prepare_whatsapp", "open_page", "device_logins", "edit_device"]);

interface Outcome {
  reply?: string;
  error?: string;
  fromMemory?: boolean;
  learned?: boolean;
  whatsapp?: KlasEffects["whatsapp"];
  actions: KlasAction[];
}

/**
 * 🎙️ «كلاص» answering one command (his Dec 29 2026 ask: «وكيل وعامل حقيقي… أعطيه أمرًا وينفذه»): a skill it learned runs
 * here with no Claude; otherwise Claude (his key, the biggest model) works it out with the app's tools and acts by itself
 * (his choice), and the command's shape is kept as a new skill. What it did is listed with «↩️ تراجع».
 */
export function KlasPanel({
  text,
  chat,
  onChat,
  onOpen,
  onChanged,
  onBack,
}: {
  text: string;
  chat: KlasTurn[];
  onChat: (turns: KlasTurn[]) => void;
  onOpen: (route: string) => void;
  onChanged: () => void;
  onBack: () => void;
}) {
  const [busy, setBusy] = useState(true);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // the work runs once per command, whatever the effect's mount / unmount (React's StrictMode runs effects twice)
  const job = useRef<{ text: string; done: Promise<Outcome> } | null>(null);

  useEffect(() => {
    if (job.current?.text !== text) job.current = { text, done: work(text) };
    let alive = true;
    void job.current.done.then((o) => {
      if (!alive) return;
      setOutcome(o);
      setBusy(false);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  async function work(command: string): Promise<Outcome> {
    const started = new Date().toISOString();
    const effects: KlasEffects = { calls: [], changed: false };
    const finish = (o: Omit<Outcome, "actions" | "whatsapp">): Outcome => {
      if (effects.changed) onChanged();
      if (effects.whatsapp) window.open(effects.whatsapp.link, "_blank", "noopener,noreferrer");
      if (effects.openRoute) window.setTimeout(() => onOpen(effects.openRoute!), 900);
      return { ...o, whatsapp: effects.whatsapp, actions: loadKlasLog().filter((a) => a.at >= started) };
    };
    try {
      // 🧠 a command of a shape it learned: here, with no Claude
      const local = chat.length === 0 ? matchSkill(loadSkills(), command) : null;
      if (local) {
        const out = await runCallsLocally(local.calls, effects);
        if (out) {
          saveSkills(usedSkill(loadSkills(), local.skill.template));
          onChat([{ role: "user", text: command }, { role: "assistant", text: out }]);
          return finish({ reply: out, fromMemory: true });
        }
      }
      if (!hasClaudeKey()) return finish({ error: "لم أفهم هذا الأمر بعد. لكي أفهم أي كلام: ضع مفتاح Claude في الإعدادات ← «🤖 مساعد Claude»." });
      if (overKlasLimit()) return finish({ error: `${OVER_LIMIT}.` });
      const history: KlasTurn[] = [...chat, { role: "user", text: command }];
      const answer = await askAssistant(klasSystem(loadFacts(), localDay(new Date())), history, klasTools(effects), { onStep: addKlasStep, halt: () => (overKlasLimit() ? OVER_LIMIT : null) });
      if (!answer.ok) return finish({ error: answer.message });
      onChat([...history, { role: "assistant", text: answer.value }]);
      // a standalone command (not a follow-up) becomes a skill
      let learned = false;
      if (chat.length === 0) {
        const skill = skillFrom(command, effects.calls.filter((c) => !NOT_LEARNED.has(c.tool)));
        if (skill) {
          saveSkills(learnSkill(loadSkills(), skill));
          learned = true;
        }
      }
      return finish({ reply: answer.value, learned });
    } catch {
      return finish({ error: "تعذّر تنفيذ الأمر - أعد المحاولة." });
    }
  }

  function undo(id: string) {
    if (!undoKlasAction(id)) return;
    onChanged();
    setOutcome((o) => (o ? { ...o, actions: o.actions.map((a) => (a.id === id ? { ...a, undoneAt: new Date().toISOString() } : a)) } : o));
  }

  return (
    <div className="assistant-view" role="region" aria-label="كلاص">
      <p className="sync-choice-hint">
        أنت: «<bdi>{text}</bdi>»
      </p>
      {busy ? (
        <p aria-live="polite">🤔 كلاص يفكّر…</p>
      ) : outcome?.error ? (
        <p role="status">{outcome.error}</p>
      ) : (
        <>
          <p className="klas-reply">
            <bdi>{outcome?.reply}</bdi>
          </p>
          {outcome?.fromMemory && <p className="sync-choice-hint">🧠 من ذاكرتي - بدون Claude.</p>}
          {outcome?.learned && <p className="sync-choice-hint">🧠 تعلّمت هذا الأمر: المرة القادمة أنفّذه بدون Claude.</p>}
        </>
      )}
      {outcome && outcome.actions.length > 0 && (
        <ul className="assistant-list">
          {outcome.actions.map((a) => (
            <li key={a.id} className="assistant-row">
              <span className="assistant-row-main">
                <bdi>{a.undoneAt ? `↩️ تراجعت: ${a.text}` : `✅ ${a.text}`}</bdi>
              </span>
              {canUndoKlas(a) && (
                <button type="button" className="card-more-item assistant-copy" onClick={() => undo(a.id)}>
                  ↩️ تراجع
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="card-more-list">
        {outcome?.whatsapp && (
          <button type="button" className="card-more-item" onClick={() => window.open(outcome.whatsapp!.link, "_blank", "noopener,noreferrer")}>
            📤 واتساب «<bdi>{outcome.whatsapp.to}</bdi>»
          </button>
        )}
        <button type="button" className="card-more-item" onClick={onBack}>
          ↩️ رجوع
        </button>
      </div>
      {!busy && <p className="sync-choice-hint">اكتب أو قل ما بعده في الخانة أدناه - كلاص يتذكر هذه المحادثة.</p>}
    </div>
  );
}

/** 📜 «ما فعله كلاص» and 🧠 its memory, for the sheet's foot. */
export function KlasMemoryList({ onChanged }: { onChanged: () => void }) {
  const [open, setOpen] = useState<"log" | "memory" | null>(null);
  const [log, setLog] = useState<KlasAction[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => setLog(loadKlasLog().slice(0, 30)), [open, tick]);
  const facts = open === "memory" ? loadFacts() : [];
  const skills = open === "memory" ? loadSkills() : [];
  return (
    <div className="assistant-learned">
      <div className="card-more-list">
        <button type="button" className="btn-link" aria-expanded={open === "log"} onClick={() => setOpen((v) => (v === "log" ? null : "log"))}>
          📜 ما فعله كلاص
        </button>
        <button type="button" className="btn-link" aria-expanded={open === "memory"} onClick={() => setOpen((v) => (v === "memory" ? null : "memory"))}>
          🧠 ذاكرة كلاص
        </button>
      </div>
      {open === "log" && (
        <ul className="assistant-list">
          {log.length === 0 && <li className="sync-choice-hint">لم يفعل شيئًا بعد.</li>}
          {log.map((a) => (
            <li key={a.id} className="assistant-row">
              <span className="assistant-row-main">
                <bdi>{a.undoneAt ? `↩️ ${a.text}` : a.text}</bdi>
                <span className="sync-choice-hint">{a.at.slice(0, 16).replace("T", " ")}</span>
              </span>
              {canUndoKlas(a) && (
                <button
                  type="button"
                  className="card-more-item assistant-copy"
                  onClick={() => {
                    if (undoKlasAction(a.id)) {
                      onChanged();
                      setTick((t) => t + 1);
                    }
                  }}
                >
                  ↩️ تراجع
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {open === "memory" && (
        <div className="assistant-report-part">
          <strong>ما علّمته إياه ({facts.length})</strong>
          {facts.length === 0 ? (
            <p className="sync-choice-hint">قل له: «تذكّر أن …».</p>
          ) : (
            <ul className="assistant-list">
              {facts.map((f) => (
                <li key={f.id}>
                  <bdi>{f.text}</bdi>
                </li>
              ))}
            </ul>
          )}
          <strong>أوامر تعلّمها ({skills.length})</strong>
          <p className="sync-choice-hint">كل أمر فهمه مرة بـ Claude ينفّذه بعدها بدون Claude.</p>
        </div>
      )}
    </div>
  );
}
