"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HOME_ACTION_EVENT, parseHomeAction } from "@/lib/homeActions";
import { isRunningInAndroidApp, listenVoice, openAppDetails, stopVoice, voiceOnDevice } from "@/lib/localBrowser";
import { describeVoiceCommand, matchVoiceCommand, VOICE_EXAMPLES, voiceProblem, type VoiceCommand } from "@/lib/voiceCommands";
import { AssistantRecipe, loadRecipes, recipeForCommand } from "@/lib/assistantRecipes";
import { RecipeConfirm } from "@/components/RecipeConfirm";

/** What the sheet is showing: nothing yet, listening, a preview waiting for «✅ نفّذ», or why it can't. */
type Stage =
  | { kind: "idle" }
  | { kind: "listening" }
  | { kind: "preview"; text: string; command: Extract<VoiceCommand, { kind: "open" }> }
  | { kind: "problem"; message: string; code?: string };

/**
 * 🎙️ The assistant sheet - phase 1 (his Dec 28 2026 ask): he starts and stops listening himself («🎤 ابدأ الاستماع» /
 * «⏹ أوقف الاستماع»), or types the command. What he said is matched to a page of STAR NET and shown as a preview
 * («سأفتح صفحة …») - nothing runs before «✅ نفّذ». Listening uses the phone's own on-device recognizer only: when the phone
 * has none, the sheet says so and the typed command is the way. No sound, no text and no customer data leaves the phone here.
 */
export function VoiceCommandSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [onDevice, setOnDevice] = useState<boolean | null>(null);
  const [typed, setTyped] = useState("");
  const [recipe, setRecipe] = useState<AssistantRecipe | null>(null);
  const listeningRef = useRef(false);

  useEffect(() => {
    let alive = true;
    void voiceOnDevice().then((ok) => alive && setOnDevice(ok));
    return () => {
      alive = false;
      // closing the sheet while it listens stops the microphone at once
      if (listeningRef.current) void stopVoice();
    };
  }, []);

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

  /** A heard or typed command becomes a preview - never an action by itself. */
  function preview(text: string) {
    const command = matchVoiceCommand(text);
    if (command.kind === "open") return setStage({ kind: "preview", text, command });
    // Not a page: maybe a recipe he taught with this word (its own screen asks him before it runs).
    const taught = recipeForCommand(text, loadRecipes());
    if (taught) return setRecipe(taught);
    setStage({ kind: "problem", message: describeVoiceCommand(command) });
  }

  async function startListening() {
    listeningRef.current = true;
    setStage({ kind: "listening" });
    const result = await listenVoice();
    listeningRef.current = false;
    if (result.text) return preview(result.text);
    setStage({ kind: "problem", message: voiceProblem(result.error), code: result.error });
  }

  function stopListening() {
    void stopVoice();
  }

  function submitTyped(event: FormEvent) {
    event.preventDefault();
    const text = typed.trim();
    if (text) preview(text);
  }

  if (recipe) return <RecipeConfirm recipe={recipe} onClose={onClose} onStarted={onClose} />;

  const listening = stage.kind === "listening";
  const canListen = isRunningInAndroidApp() && onDevice !== false;

  return (
    <div className="party-sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="party-sheet" role="dialog" aria-modal="true" aria-label="المساعد" onClick={(e) => e.stopPropagation()}>
        <div className="party-sheet-head">
          <strong>🎙️ المساعد</strong>
          <button type="button" className="dialog-close" onClick={onClose} aria-label="إغلاق">
            ×
          </button>
        </div>

        <p className="sync-choice-hint" aria-live="polite">
          {listening
            ? "🔴 أستمع الآن… تكلم، ثم اضغط «⏹ أوقف الاستماع»"
            : onDevice === false || !isRunningInAndroidApp()
              ? "🔒 التعرّف على الكلام داخل الهاتف غير متوفر هنا. لا نرسل صوتك لأي خدمة - اكتب الأمر أدناه."
              : "اضغط «🎤 ابدأ الاستماع» أو اكتب الأمر. الصوت يُفهم داخل الهاتف فقط."}
        </p>

        <div className="card-more-list">
          {listening ? (
            <button type="button" className="card-more-item" onClick={stopListening}>
              <span aria-hidden="true">⏹</span> أوقف الاستماع
            </button>
          ) : (
            canListen && (
              <button type="button" className="card-more-item" disabled={onDevice === null} onClick={() => void startListening()}>
                <span aria-hidden="true">🎤</span> ابدأ الاستماع
              </button>
            )
          )}
          {stage.kind === "problem" && stage.code === "permission" && isRunningInAndroidApp() && (
            <button type="button" className="card-more-item" onClick={() => void openAppDetails()}>
              <span aria-hidden="true">⚙️</span> افتح إعدادات STAR NET
            </button>
          )}
        </div>

        {stage.kind === "problem" && <p className="sync-choice-hint" role="status">{stage.message}</p>}

        {stage.kind === "preview" && (
          <div className="voice-preview" role="group" aria-label="معاينة الأمر">
            <p className="sync-choice-hint">
              الأمر: «<bdi>{stage.text}</bdi>»
            </p>
            <p>
              <strong>{describeVoiceCommand(stage.command)}</strong>
            </p>
            <div className="card-more-list">
              <button type="button" className="dialog-primary" onClick={() => openRoute(stage.command.route)}>
                ✅ نفّذ
              </button>
              <button
                type="button"
                className="card-more-item"
                onClick={() => {
                  setTyped(stage.text);
                  setStage({ kind: "idle" });
                }}
              >
                ✏️ عدّل
              </button>
              <button type="button" className="card-more-item" onClick={() => setStage({ kind: "idle" })}>
                إلغاء
              </button>
            </div>
          </div>
        )}

        <form onSubmit={submitTyped}>
          <input
            className="assistant-input"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="مثلًا: الزبائن"
            aria-label="اكتب الأمر"
            disabled={listening}
          />
          {/* Showing a preview runs nothing, so every tap (and Enter) counts: the app-wide repeat-tap guard (lib/tapGuard.ts)
              used to swallow «اعرض الأمر» pressed again within 450 ms - after «✏️ عدّل» and a quick paste, the new command
              was silently lost. «✅ نفّذ» keeps the guard. */}
          <button type="submit" className="dialog-primary" disabled={!typed.trim() || listening} data-tap-repeat>
            اعرض الأمر
          </button>
        </form>
        <p className="sync-choice-hint">أمثلة: {VOICE_EXAMPLES}. لا يدفع ولا يرسل ولا يحفظ شيئًا وحده.</p>
      </div>
    </div>
  );
}
