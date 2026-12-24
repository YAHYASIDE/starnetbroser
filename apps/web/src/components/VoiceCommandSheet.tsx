"use client";

import { FormEvent, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HOME_ACTION_EVENT, parseHomeAction } from "@/lib/homeActions";
import { isRunningInAndroidApp, listenVoice, openAppDetails } from "@/lib/localBrowser";
import { matchVoiceCommand, VOICE_EXAMPLES } from "@/lib/voiceCommands";
import { AssistantRecipe, loadRecipes, recipeForCommand } from "@/lib/assistantRecipes";
import { RecipeConfirm } from "@/components/RecipeConfirm";

const PROBLEMS: Record<string, string> = {
  unavailable: "هذا الهاتف لا يدعم التعرّف على الصوت. اكتب الأمر أدناه.",
  permission: "STAR NET يحتاج إذن الميكروفون. اسمح به من إعدادات التطبيق، ثم اضغط «كلّم».",
  "no-speech": "ما سمعتك. اضغط «كلّم» وتكلم بعد الصوت.",
  busy: "المساعد يسمع الآن.",
  failed: "تعذر التعرّف على الصوت. اكتب الأمر أدناه.",
};

/**
 * 🎙️ The assistant sheet: it listens once (the phone's own Arabic recognizer), opens the page
 * that was named, or says what it did not understand. A typed command works the same way.
 */
export function VoiceCommandSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [recipe, setRecipe] = useState<AssistantRecipe | null>(null);

  function openRoute(route: string) {
    const query = route.includes("?") ? route.slice(route.indexOf("?") + 1) : "";
    const action = parseHomeAction(query);
    if (pathname === "/" && route.startsWith("/?") && action) {
      window.dispatchEvent(new CustomEvent(HOME_ACTION_EVENT, { detail: action }));
    } else {
      router.push(route);
    }
    onClose();
  }

  function run(text: string) {
    setHeard(text);
    setProblem(null);
    const command = matchVoiceCommand(text);
    if (command.kind === "open") return openRoute(command.route);
    // Not a page: maybe a recipe he taught with this word.
    const taught = recipeForCommand(text, loadRecipes());
    if (taught) return setRecipe(taught);
    setProblem(`ما فهمت «${text}». قل مثلا: ${VOICE_EXAMPLES}.`);
  }

  async function listen() {
    setProblem(null);
    setErrorCode(null);
    setListening(true);
    const result = await listenVoice();
    setListening(false);
    if (result.text) return run(result.text);
    const code = result.error ?? "failed";
    setErrorCode(code);
    setProblem(PROBLEMS[code] ?? PROBLEMS.failed);
  }

  useEffect(() => {
    void listen();
    // Listen once when the sheet opens; the buttons below listen again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submitTyped(event: FormEvent) {
    event.preventDefault();
    if (typed.trim()) run(typed.trim());
  }

  if (recipe) return <RecipeConfirm recipe={recipe} onClose={onClose} onStarted={onClose} />;

  return (
    <div className="party-sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="party-sheet" role="dialog" aria-modal="true" aria-label="المساعد" onClick={(e) => e.stopPropagation()}>
        <div className="party-sheet-head">
          <strong>🎙️ المساعد</strong>
          <button type="button" className="dialog-close" onClick={onClose} aria-label="إغلاق">
            ×
          </button>
        </div>
        <p className="sync-choice-hint">
          {listening ? "🎤 أسمعك… تكلم الآن" : heard ? `سمعت: «${heard}»` : "اضغط «كلّم» أو اكتب الأمر"}
        </p>
        {problem && <p className="sync-choice-hint">{problem}</p>}
        <div className="card-more-list">
          <button type="button" className="card-more-item" disabled={listening} onClick={() => void listen()}>
            <span aria-hidden="true">🎤</span> كلّم
          </button>
          {errorCode === "permission" && isRunningInAndroidApp() && (
            <button type="button" className="card-more-item" onClick={() => void openAppDetails()}>
              <span aria-hidden="true">⚙️</span> افتح إعدادات STAR NET
            </button>
          )}
        </div>
        <form onSubmit={submitTyped}>
          <input
            className="assistant-input"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="مثلا: الزبائن"
            aria-label="اكتب الأمر"
          />
          <button type="submit" className="dialog-primary" disabled={!typed.trim()}>
            نفّذ
          </button>
        </form>
        <p className="sync-choice-hint">أمثلة: {VOICE_EXAMPLES}.</p>
      </div>
    </div>
  );
}
