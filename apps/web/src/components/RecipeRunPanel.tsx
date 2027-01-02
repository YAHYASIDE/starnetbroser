"use client";

import { useEffect, useRef, useState } from "react";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { onRecipeEvent, recipeApprove, recipeState, recipeStop } from "@/lib/assistantNative";

type RunView = {
  stage: "running" | "waiting" | "done" | "failed" | "stopped";
  name: string;
  index: number;
  total: number;
  detail: string;
};

const REASONS: Record<string, string> = {
  "app-not-open": "التطبيق المطلوب لم يظهر على الشاشة",
  "bad-step": "خطوة غير معروفة",
  "no-app": "التطبيق غير موجود على الهاتف",
  "no-field": "لم أجد حقلا مفتوحا للصق فيه",
  "paste-failed": "تعذر لصق النص",
  "hand-timeout": "انتظرت رمزك السري ولم يُكتب",
  "approval-timeout": "انتهت مهلة الموافقة",
  "service-off": "خدمة الوصفات توقفت",
  interrupted: "قُوطعت الوصفة",
};

function reasonOf(detail: string): string {
  if (detail.startsWith("off:")) return `«${detail.slice("off:".length).trim()}» غير مفتوح للضغط`;
  if (detail.startsWith("not-found:")) return `لم أجد «${detail.slice("not-found:".length).trim()}» على الشاشة`;
  return REASONS[detail] ?? (detail || "حدث خطأ");
}

/** 📝 The recipe in progress, shown on every page: which step, the approval of a money tap, stop. */
export function RecipeRunPanel() {
  const [view, setView] = useState<RunView | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!isRunningInAndroidApp()) return;

    const showState = () =>
      void recipeState().then((s) => {
        if (s.state === "idle") return;
        setView({
          stage: s.state === "waiting" ? "waiting" : "running",
          name: s.name,
          index: s.index,
          total: s.total,
          detail: s.detail,
        });
      });
    showState();
    const onVisible = () => {
      if (document.visibilityState === "visible") showState();
    };
    document.addEventListener("visibilitychange", onVisible);

    const stop = onRecipeEvent((e) => {
      if (e.stage === "started") {
        setView({ stage: "running", name: e.detail, index: 0, total: e.total, detail: "" });
      } else if (e.stage === "step") {
        setView((v) => (v ? { ...v, stage: "running", index: e.index, total: e.total, detail: "" } : v));
      } else if (e.stage === "approve") {
        setView((v) => (v ? { ...v, stage: "waiting", index: e.index, detail: e.detail } : v));
      } else if (e.stage === "done" || e.stage === "failed" || e.stage === "stopped") {
        const stage: RunView["stage"] = e.stage === "done" ? "done" : e.stage === "failed" ? "failed" : "stopped";
        setView((v) => (v ? { ...v, stage, detail: e.detail, index: e.index } : v));
        window.clearTimeout(hideTimer.current);
        hideTimer.current = window.setTimeout(() => setView(null), e.stage === "done" ? 3500 : 7000);
      }
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearTimeout(hideTimer.current);
      stop();
    };
  }, []);

  if (!view) return null;
  const current = Math.min(view.index + 1, view.total);
  return (
    <div className="recipe-run-panel" role="status" aria-live="polite">
      {view.stage === "done" && <span>✅ «{view.name}» انتهت</span>}
      {view.stage === "stopped" && <span>⏹ توقفت «{view.name}»</span>}
      {view.stage === "failed" && <span>❌ «{view.name}» توقفت: {reasonOf(view.detail)}</span>}
      {view.stage === "running" && <span>▶️ «{view.name}»: الخطوة {current} من {view.total}</span>}
      {view.stage === "waiting" && (
        <span>⚠️ «{view.name}»: الخطوة التالية «{view.detail}» فيها دفع أو إرسال. هل أضغطها؟</span>
      )}
      {(view.stage === "running" || view.stage === "waiting") && (
        <div className="recipe-run-actions">
          {view.stage === "waiting" && (
            <button type="button" className="dialog-primary" onClick={() => void recipeApprove()}>
              ✅ موافق
            </button>
          )}
          <button type="button" className="text-action" onClick={() => void recipeStop()}>
            ⏹ إيقاف
          </button>
        </div>
      )}
    </div>
  );
}
