"use client";

import { useEffect, useState } from "react";
import {
  AssistantRecipe,
  describeStep,
  loadRecipes,
  newRecipeId,
  phraseProblem,
  RecipeStep,
  recipeNeedsApproval,
  saveRecipes,
  stepsProblem,
} from "@/lib/assistantRecipes";
import { assistantStart, assistantStatus, isRunningInAndroidApp, openOverlaySettings } from "@/lib/localBrowser";
import {
  launchableApps,
  onRecipeEvent,
  openAccessibilitySettings,
  recipeRecordStart,
  recipeRecordStop,
  recipeServiceStatus,
  recipeTakeRecording,
} from "@/lib/assistantNative";
import { RecipeConfirm } from "@/components/RecipeConfirm";

type Mode = "list" | "teach" | "record" | "review";
type App = { package: string; label: string };
interface Draft {
  name: string;
  phrase: string;
  packageName: string;
  appLabel: string;
  steps: RecipeStep[];
}

const EMPTY: Draft = { name: "", phrase: "", packageName: "", appLabel: "", steps: [] };

/** The teaching in progress. It survives closing this sheet, and the floating button can end it from
 * another app (then the sheet opens on the review with the taps it recorded). */
let teaching: Draft | null = null;

/** 📝 My recipes: teach one (the app, the word, the taps), review what was recorded, run or delete. */
export function RecipesSheet({ onClose }: { onClose: () => void }) {
  const [recipes, setRecipes] = useState<AssistantRecipe[]>(() => loadRecipes());
  const [mode, setMode] = useState<Mode>("list");
  const [draft, setDraft] = useState<Draft>(() => teaching ?? EMPTY);
  const [apps, setApps] = useState<App[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [action, setAction] = useState<{ label: string; run: () => void } | null>(null);
  const [running, setRunning] = useState<AssistantRecipe | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [copyText, setCopyText] = useState("");

  useEffect(() => {
    teaching = mode === "list" ? null : draft;
  }, [draft, mode]);

  useEffect(() => {
    void launchableApps().then(setApps);
    void takeRecorded();
    const stop = onRecipeEvent((e) => {
      if (e.stage === "recorded") void takeRecorded();
    });
    return stop;
    // Once, when the sheet opens; the review then keeps the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Steps recorded while this sheet was closed (the floating button stopped them): go to the review. */
  async function takeRecorded() {
    const steps = await recipeTakeRecording();
    if (steps.length === 0) return;
    setDraft((d) => ({ ...d, steps }));
    setMode("review");
    setMessage(`سجلت ${steps.length} خطوة. راجعها ثم احفظ.`);
  }

  function appLabelOf(packageName: string): string {
    return apps.find((app) => app.package === packageName)?.label ?? draft.appLabel ?? packageName;
  }

  function chooseApp(packageName: string) {
    setDraft((d) => ({ ...d, packageName, appLabel: appLabelOf(packageName) }));
  }

  function resetTo(next: Mode) {
    setMessage(null);
    setAction(null);
    setMode(next);
  }

  function startTeaching() {
    setMessage(null);
    setAction(null);
    const name = draft.name.trim();
    if (!name || name.length > 40) return setMessage("اكتب اسم الوصفة (حتى 40 حرفا)");
    const problem = phraseProblem(draft.phrase, recipes);
    if (problem) return setMessage(problem);
    if (!draft.packageName) return setMessage("اختر التطبيق");
    if (!isRunningInAndroidApp()) return setMessage("التعليم يعمل داخل تطبيق الهاتف فقط.");
    void beginRecording(name);
  }

  async function beginRecording(name: string) {
    const service = await recipeServiceStatus();
    if (!service.connected) {
      setAction({ label: "⚙️ افتح إمكانية الوصول", run: () => void openAccessibilitySettings() });
      return setMessage("فعّل «STAR NET - الوصفات» في إمكانية الوصول، ثم عد وابدأ.");
    }
    const overlay = await assistantStatus();
    if (!overlay.canOverlay) {
      setAction({ label: "⚙️ اسمح بالظهور فوق التطبيقات", run: () => void openOverlaySettings() });
      return setMessage("أحتاج الزر العائم لأنك تنهي التعليم منه. اسمح له ثم عد وابدأ.");
    }
    if (!overlay.running) await assistantStart();
    const started = await recipeRecordStart(draft.packageName);
    if (!started) return setMessage("تعذر بدء التعليم. حاول مرة أخرى.");
    setDraft((d) => ({ ...d, name }));
    resetTo("record");
  }

  async function finishTeaching() {
    const steps = await recipeRecordStop();
    if (steps.length === 0) return setMessage("لم أسجل أي ضغطة. اضغط في التطبيق ثم أنهِ التعليم.");
    setDraft((d) => ({ ...d, steps }));
    resetTo("review");
  }

  async function cancelRecording() {
    await recipeRecordStop();
    teaching = null;
    setDraft(EMPTY);
    resetTo("list");
  }

  function addStep(step: RecipeStep) {
    setDraft((d) => ({ ...d, steps: [...d.steps, step] }));
    setMessage(null);
  }

  function removeStep(index: number) {
    setDraft((d) => ({ ...d, steps: d.steps.filter((_, i) => i !== index) }));
  }

  function save() {
    setMessage(null);
    const name = draft.name.trim();
    if (!name || name.length > 40) return setMessage("اكتب اسم الوصفة (حتى 40 حرفا)");
    const problem = phraseProblem(draft.phrase, recipes) ?? stepsProblem(draft.steps);
    if (problem) return setMessage(problem);
    if (!draft.packageName) return setMessage("اختر التطبيق");
    const recipe: AssistantRecipe = {
      id: newRecipeId(),
      name,
      phrase: draft.phrase.trim(),
      packageName: draft.packageName,
      appLabel: appLabelOf(draft.packageName),
      steps: draft.steps,
      createdAt: new Date().toISOString(),
    };
    const next = [...recipes, recipe];
    saveRecipes(next);
    setRecipes(next);
    teaching = null;
    setDraft(EMPTY);
    resetTo("list");
    setMessage(`✓ حُفظت «${name}». قل «${recipe.phrase}» لتنفيذها.`);
  }

  function removeRecipe(id: string) {
    const next = recipes.filter((r) => r.id !== id);
    saveRecipes(next);
    setRecipes(next);
    setConfirmDelete(null);
  }

  if (running) {
    return <RecipeConfirm recipe={running} onClose={() => setRunning(null)} onStarted={onClose} />;
  }

  return (
    <div className="party-sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="party-sheet" role="dialog" aria-modal="true" aria-label="الوصفات" onClick={(e) => e.stopPropagation()}>
        <div className="party-sheet-head">
          <strong>📝 الوصفات</strong>
          <button type="button" className="dialog-close" onClick={onClose} aria-label="إغلاق">
            ×
          </button>
        </div>

        {mode === "list" && (
          <>
            <p className="sync-choice-hint">علّمني خطوات مرة واحدة في تطبيق، ثم قل كلمتها لأنفذها. أنفذ فقط ما ضغطته أنت.</p>
            {recipes.length === 0 && <p className="sync-choice-hint">لا توجد وصفات بعد.</p>}
            <div className="card-more-list">
              {recipes.map((recipe) => (
                <div key={recipe.id} className="card-more-item">
                  <span aria-hidden="true">📝</span>
                  <span>
                    {recipe.name} <small>قل «{recipe.phrase}» · {recipe.appLabel} · {recipe.steps.length} خطوة</small>
                  </span>
                  <span>
                    <button type="button" className="text-action" onClick={() => setRunning(recipe)}>
                      ▶️ جرّب
                    </button>{" "}
                    {confirmDelete === recipe.id ? (
                      <button type="button" className="text-action" onClick={() => removeRecipe(recipe.id)}>
                        ✓ تأكيد الحذف
                      </button>
                    ) : (
                      <button type="button" className="text-action" onClick={() => setConfirmDelete(recipe.id)}>
                        🗑️ حذف
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="dialog-primary"
              onClick={() => {
                setDraft(EMPTY);
                resetTo("teach");
              }}
            >
              ＋ علّمني وصفة
            </button>
          </>
        )}

        {mode === "teach" && (
          <>
            <input className="assistant-input" value={draft.name} maxLength={40} placeholder="اسم الوصفة، مثلا: تسجيل بيع" aria-label="اسم الوصفة" onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
            <input className="assistant-input" value={draft.phrase} maxLength={40} placeholder="الكلمة التي تقولها، مثلا: بيع" aria-label="الكلمة" onChange={(e) => setDraft((d) => ({ ...d, phrase: e.target.value }))} />
            <select className="assistant-input" value={draft.packageName} aria-label="التطبيق" onChange={(e) => chooseApp(e.target.value)}>
              <option value="">— اختر التطبيق —</option>
              {apps.map((app) => (
                <option key={app.package} value={app.package}>
                  {app.label}
                </option>
              ))}
            </select>
            <p className="sync-choice-hint">بعد «ابدأ التعليم» يفتح التطبيق من أول صفحة. اضغط ببطء، وانتظر كل صفحة حتى تظهر. زر «كلاص» يعدّ ضغطاتك: ⏹ 1، ⏹ 2… إن لم يزد العدد بعد ضغطة، فهو لم يتعلمها. رمزك السري لا يُحفظ: تكتبه بيدك كل مرة. في النهاية اضغط زر «كلاص».</p>
            <button type="button" className="dialog-primary" onClick={startTeaching}>
              ابدأ التعليم
            </button>
            <button type="button" className="text-action" onClick={() => resetTo("list")}>
              رجوع
            </button>
          </>
        )}

        {mode === "record" && (
          <>
            <p className="sync-choice-hint">
              اضغط في «{appLabelOf(draft.packageName)}» كما تفعل عادة. عند الانتهاء اضغط زر «كلاص» (⏹)، أو هنا:
            </p>
            <button type="button" className="dialog-primary" onClick={() => void finishTeaching()}>
              ⏹ انتهيت
            </button>
            <button type="button" className="text-action" onClick={() => void cancelRecording()}>
              إلغاء التعليم
            </button>
          </>
        )}

        {mode === "review" && (
          <>
            <input className="assistant-input" value={draft.name} maxLength={40} placeholder="اسم الوصفة" aria-label="اسم الوصفة" onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
            <input className="assistant-input" value={draft.phrase} maxLength={40} placeholder="الكلمة التي تقولها" aria-label="الكلمة" onChange={(e) => setDraft((d) => ({ ...d, phrase: e.target.value }))} />
            <select className="assistant-input" value={draft.packageName} aria-label="التطبيق" onChange={(e) => chooseApp(e.target.value)}>
              <option value="">— اختر التطبيق —</option>
              {apps.map((app) => (
                <option key={app.package} value={app.package}>
                  {app.label}
                </option>
              ))}
            </select>
            <p className="sync-choice-hint">الخطوات (تحذف ما لا تريده، وتضيف انتظارا أو نصا محفوظا):</p>
            <div className="card-more-list">
              {draft.steps.map((step, i) => (
                <div key={i} className="card-more-item">
                  <span>{describeStep(step)}</span>
                  <button type="button" className="text-action" onClick={() => removeStep(i)} aria-label="احذف الخطوة">
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="text-action" onClick={() => addStep({ kind: "wait", ms: 1000 })}>
              ⏱ انتظار ثانية
            </button>
            <form onSubmit={(e) => { e.preventDefault(); if (pasteText.trim()) { addStep({ kind: "paste", value: pasteText.trim() }); setPasteText(""); } }}>
              <input className="assistant-input" value={pasteText} placeholder="نص يُلصق في الحقل" aria-label="نص للصق" onChange={(e) => setPasteText(e.target.value)} />
              <button type="submit" className="text-action" disabled={!pasteText.trim()}>📋 أضف لصق النص</button>
            </form>
            <form onSubmit={(e) => { e.preventDefault(); if (copyText.trim()) { addStep({ kind: "copy", value: copyText.trim() }); setCopyText(""); } }}>
              <input className="assistant-input" value={copyText} placeholder="نص يُنسخ" aria-label="نص للنسخ" onChange={(e) => setCopyText(e.target.value)} />
              <button type="submit" className="text-action" disabled={!copyText.trim()}>📄 أضف نسخ النص</button>
            </form>
            {recipeNeedsApproval(draft) && (
              <p className="sync-choice-hint">⚠️ فيها ضغط على كلمات دفع أو إرسال: سيطلب مني موافقتك في كل مرة قبلها.</p>
            )}
            <button type="button" className="dialog-primary" onClick={save}>
              💾 حفظ الوصفة
            </button>
            <button type="button" className="text-action" onClick={() => { teaching = null; setDraft(EMPTY); resetTo("list"); }}>
              إلغاء
            </button>
          </>
        )}

        {message && <p className="sync-choice-hint">{message}</p>}
        {action && (
          <div className="card-more-list">
            <button type="button" className="card-more-item" onClick={action.run}>
              {action.label}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
