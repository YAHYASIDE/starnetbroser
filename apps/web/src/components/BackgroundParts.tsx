"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ErrorBoundary } from "./ErrorBoundary";
import { BACKGROUND_PARTS, isAlwaysOn, PARTS_EVENT, partRuns, RUNNER_START_MS, setPartRunning, type RunnerName } from "@/lib/backgroundParts";

function usePartsTick(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const on = () => setN((x) => x + 1);
    window.addEventListener(PARTS_EVENT, on);
    return () => window.removeEventListener(PARTS_EVENT, on);
  }, []);
  return n;
}

/**
 * ⏱️ The background parts start one after the other, not all at the moment the app opens (his Nov 26 2026): each cuts /
 * hashes all the data on its first round - together, at the first second, they were a memory spike on a phone with a
 * lot of data.
 */
export const START_AFTER_MS: Record<string, number> = { link: 2000, whatsapp: 8000, reps: 14000, chat: 20000, telegram: 26000, receipts: 32000, browser: 38000 };

/** A background job that runs unless HE stopped it (lib/backgroundParts.ts); the team link and the bots always run. */
export function BackgroundPart({ part, runner, children }: { part: string; runner?: RunnerName; children: ReactNode }) {
  usePartsTick();
  const [ready, setReady] = useState(false);
  // a runner has its own start time (lib/backgroundParts.ts RUNNER_START_MS); without one the part's time applies
  const after = runner ? RUNNER_START_MS[runner] : (START_AFTER_MS[part] ?? 0);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), after);
    return () => window.clearTimeout(t);
  }, [after]);
  if (!ready || !partRuns(part)) return null;
  // 🧯 a job that throws while drawing stops alone - never the app (components/ErrorBoundary.tsx)
  return <ErrorBoundary quiet name={runner ?? part}>{children}</ErrorBoundary>;
}

/** ⚙️ Settings ← الأمان ← «أعمال الخلفية»: each part with its own ▶️ / ⏸️ - his tap only, it stays so. */
export function BackgroundPartsSection() {
  usePartsTick();
  return (
    <section className="section">
      <p className="settings-hint">كل عمل في الخلفية يبقى كما تركته: ما توقفه يبقى متوقفًا حتى تشغّله أنت. لا يتوقف شيء وحده، وربط الفريق والبوتات يعملان دائمًا.</p>
      <ul className="parts-list">
        {BACKGROUND_PARTS.map((p) => {
          const runs = partRuns(p.id);
          return (
            <li key={p.id} className="parts-part">
              <span>
                {p.label}
                <small className="settings-hint">{isAlwaysOn(p.id) ? " ✓ يعمل دائمًا" : runs ? " ✓ يعمل" : " ⏸️ متوقف"}</small>
              </span>
              {isAlwaysOn(p.id) ? (
                <span className="settings-hint">🔒 دائمًا</span>
              ) : (
                <button type="button" className="dialog-secondary" onClick={() => setPartRunning(p.id, !runs)}>
                  {runs ? "⏸️ أوقف" : "▶️ شغّل"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
