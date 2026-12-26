"use client";

import { useState } from "react";
import { describeStep, recipeNeedsApproval, type AssistantRecipe } from "@/lib/assistantRecipes";
import { openAccessibilitySettings, recipeRun, recipeServiceStatus } from "@/lib/assistantNative";

const RUN_ERRORS: Record<string, string> = {
  busy: "وصفة أخرى تعمل الآن. أوقفها أولا.",
  "no-service": "فعّل «STAR NET - الوصفات» في إمكانية الوصول أولا.",
  "no-steps": "هذه الوصفة فارغة.",
  web: "الوصفات تعمل داخل تطبيق الهاتف فقط.",
};

/** ▶️ Before a recipe runs: what it will do, in short lines, and a warning when it has money taps. */
export function RecipeConfirm({ recipe, onClose, onStarted }: { recipe: AssistantRecipe; onClose: () => void; onStarted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSettings, setNeedsSettings] = useState(false);
  const shown = recipe.steps.slice(0, 8);
  const more = recipe.steps.length - shown.length;

  async function start() {
    setBusy(true);
    setError(null);
    const status = await recipeServiceStatus();
    if (!status.connected) {
      setNeedsSettings(true);
      setError(RUN_ERRORS["no-service"]);
      setBusy(false);
      return;
    }
    const result = await recipeRun(recipe);
    if (!result.started) {
      setError(RUN_ERRORS[result.error ?? ""] ?? "تعذر البدء. حاول مرة أخرى.");
      setBusy(false);
      return;
    }
    onStarted();
  }

  return (
    <div className="party-sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="party-sheet" role="dialog" aria-modal="true" aria-label={recipe.name} onClick={(e) => e.stopPropagation()}>
        <div className="party-sheet-head">
          <strong>📝 {recipe.name}</strong>
          <button type="button" className="dialog-close" onClick={onClose} aria-label="إغلاق">
            ×
          </button>
        </div>
        <p className="sync-choice-hint">
          سأفتح «{recipe.appLabel}» وأنفذ {recipe.steps.length} خطوة:
        </p>
        <ol className="sync-choice-hint">
          {shown.map((step, i) => (
            <li key={i}>{describeStep(step)}</li>
          ))}
          {more > 0 && <li>و{more} خطوة أخرى</li>}
        </ol>
        {recipeNeedsApproval(recipe) && (
          <p className="sync-choice-hint">⚠️ فيها خطوات بكلمات الدفع أو الإرسال: سأتوقف قبلها وأطلب موافقتك.</p>
        )}
        {error && <p className="sync-choice-hint">{error}</p>}
        <div className="card-more-list">
          <button type="button" className="card-more-item" disabled={busy} onClick={() => void start()}>
            <span aria-hidden="true">▶️</span> ابدأ
          </button>
          {needsSettings && (
            <button type="button" className="card-more-item" onClick={() => void openAccessibilitySettings()}>
              <span aria-hidden="true">⚙️</span> افتح إمكانية الوصول
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
