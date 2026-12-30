"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HOME_ACTION_EVENT, HOME_PAY_EVENT, HOME_SEARCH_EVENT, parseHomeAction, parseHomePayment, parseHomePaymentPrefill, parseHomeSearch } from "@/lib/homeActions";
import { isRunningInAndroidApp, listenVoice, openAppDetails, stopVoice, voiceOnDevice } from "@/lib/localBrowser";
import { describeVoiceCommand, openCommand, VOICE_EXAMPLES, VOICE_TARGETS, voiceProblem, type VoiceCommand, type VoiceView } from "@/lib/voiceCommands";
import { forgetPhrase, learnedList, learnPhrase, loadLearned, matchLoosely, saveLearned, suggestTargets, understandExactly, type LearnedPhrases } from "@/lib/voiceLearning";
import { parseIntent, type AssistantIntent } from "@/lib/assistantIntents";
import { AssistantAnswerView, AssistantCodesView, AssistantReportView } from "@/components/AssistantViews";
import dynamic from "next/dynamic";
import type { KlasTurn } from "@/components/KlasPanel";
import { hasClaudeKey } from "@/lib/claudeKey";

// ⚡ loaded only when shown: they bring the Claude SDK (his Dec 30 2026 «التطبيق بطيء جدًا» - it was in the home screen's code)
const AssistantChat = dynamic(() => import("@/components/AssistantChat").then((m) => m.AssistantChat), { ssr: false });
const ClaudeSection = dynamic(() => import("@/components/ClaudeSection").then((m) => m.ClaudeSection), { ssr: false });
const KlasPanel = dynamic(() => import("@/components/KlasPanel").then((m) => m.KlasPanel), { ssr: false });
const KlasMemoryList = dynamic(() => import("@/components/KlasPanel").then((m) => m.KlasMemoryList), { ssr: false });
import { screenOf } from "@/lib/klasScreen";
import { loadSkills, matchSkill, wantsKlas } from "@/lib/klasMemory";
import { AssistantRecipe, loadRecipes, recipeForCommand } from "@/lib/assistantRecipes";
import { RecipeConfirm } from "@/components/RecipeConfirm";

/** What the sheet is showing: nothing yet, listening, a preview waiting for «✅ نفّذ», or why it can't. */
type Stage =
  | { kind: "idle" }
  | { kind: "listening" }
  // `teach`: he picked the place himself («ماذا تقصد؟») - his words are remembered once he confirms with «✅ نفّذ».
  | { kind: "preview"; text: string; command: Extract<VoiceCommand, { kind: "open" }>; teach?: boolean }
  | { kind: "ask"; text: string }
  | { kind: "view"; view: VoiceView }
  // a question («كم على محمد»…) answered from the phone's records - reading only
  | { kind: "answer"; text: string; intent: AssistantIntent }
  // 🎙️ «كلاص» works on it: a learned skill, or Claude with the app's tools - it acts by itself
  | { kind: "klas"; text: string }
  | { kind: "problem"; message: string; code?: string };

/**
 * 🎙️ The assistant sheet - phase 1 (his Dec 28 2026 ask): he starts and stops listening himself («🎤 ابدأ الاستماع» /
 * «⏹ أوقف الاستماع»), or types the command. What he said is matched to a page of STAR NET and shown as a preview
 * («سأفتح صفحة …») - nothing runs before «✅ نفّذ». Listening uses the phone's own on-device recognizer only: when the phone
 * has none, the sheet says so and the typed command is the way. No sound, no text and no customer data leaves the phone here.
 *
 * Phase 2 (his Dec 28 2026 choices, «كله بدون كلاود»): it learns on the phone (lib/voiceLearning.ts) - a command it does not
 * understand becomes «ماذا تقصد؟» with the closest places, his pick is remembered once confirmed, and «🧠 ما تعلّمته» lists and
 * forgets them; «آخر كود» and «تقرير اليوم» show inside the sheet (components/AssistantViews.tsx). No AI service.
 */
export function VoiceCommandSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [onDevice, setOnDevice] = useState<boolean | null>(null);
  const [typed, setTyped] = useState("");
  const [recipe, setRecipe] = useState<AssistantRecipe | null>(null);
  const [learned, setLearned] = useState<LearnedPhrases>(() => loadLearned());
  const [learnedOpen, setLearnedOpen] = useState(false);
  const [chat, setChat] = useState<KlasTurn[]>([]);
  // with his Claude key «كلاص» is one free conversation with the model (his Dec 29 2026 «لا أريد شيئًا مرسومًا»)
  const [withKey, setWithKey] = useState(() => hasClaudeKey());
  // 👁️ the page under the sheet, as he sees it, read before the chat covers it
  const [screen] = useState(() => (typeof document === "undefined" ? null : screenOf(pathname ?? "", document.querySelector("main")?.innerText ?? "")));
  // «كلاص» changed records: the open page reloads them when the sheet closes (it holds its own copy)
  const changedRef = useRef(false);
  const close = () => {
    onClose();
    if (changedRef.current) window.setTimeout(() => window.location.reload(), 50);
  };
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
    const onHome = pathname === "/" && route.startsWith("/?");
    // already on the home screen: the same pathname doesn't navigate, so the home screen is asked directly
    const search = onHome ? parseHomeSearch(`?${query}`) : null;
    const pay = onHome ? parseHomePayment(`?${query}`) : null;
    if (onHome && action) {
      window.dispatchEvent(new CustomEvent(HOME_ACTION_EVENT, { detail: action }));
    } else if (pay) {
      window.dispatchEvent(new CustomEvent(HOME_PAY_EVENT, { detail: { id: pay, prefill: parseHomePaymentPrefill(`?${query}`) } }));
    } else if (search) {
      window.dispatchEvent(new CustomEvent(HOME_SEARCH_EVENT, { detail: search }));
    } else {
      router.push(route);
    }
    close();
  }

  /**
   * A heard or typed command. His Dec 29 2026 choice («ينفذه بدون أي شيء»): a page he named opens at once; a question is
   * answered at once; anything else goes to «كلاص» (a skill it learned, or Claude). Only a guess (a slip, «ماذا تقصد؟»)
   * still shows a preview first.
   */
  function preview(raw: string) {
    // «يا كلاص …»: his calling name is not part of the command
    const text = raw.replace(/^\s*(?:يا\s+)?(?:كلاص|كلاس)[\s،,:]*/u, "").trim() || raw;
    // in a conversation with «كلاص», the next words are for it (a follow-up), unless they name a page
    const exact = understandExactly(text, learned);
    if (exact.kind === "open") return execute(text, exact);
    if (stage.kind === "klas" || matchSkill(loadSkills(), text) || wantsKlas(text)) return setStage({ kind: "klas", text });
    const intent = parseIntent(text);
    // a payment: «كلاص» records it by itself when it can think; otherwise the filled form
    if (intent && !(intent.kind === "payment" && hasClaudeKey())) return setStage({ kind: "answer", text, intent });
    if (intent) return setStage({ kind: "klas", text });
    const command = matchLoosely(text);
    if (command.kind === "open") return setStage({ kind: "preview", text, command });
    // Not a page: maybe a recipe he taught with this word (its own screen asks him before it runs).
    const taught = recipeForCommand(text, loadRecipes());
    if (taught) return setRecipe(taught);
    if (hasClaudeKey()) return setStage({ kind: "klas", text });
    setStage({ kind: "ask", text });
  }

  /** «ماذا تقصد؟» answered: the place he picked, as a preview. */
  function pick(text: string, route: string) {
    const target = VOICE_TARGETS.find((t) => t.route === route);
    if (target) setStage({ kind: "preview", text, command: openCommand(target), teach: true });
  }

  /** «✅ نفّذ»: remember his words if he taught them, then open the place (or show it here). */
  function execute(text: string, command: Extract<VoiceCommand, { kind: "open" }>, teach?: boolean) {
    if (teach) {
      const next = learnPhrase(learned, text, command.route);
      setLearned(next);
      saveLearned(next);
    }
    if (command.view) return setStage({ kind: "view", view: command.view });
    openRoute(command.route);
  }

  function forget(phrase: string) {
    const next = forgetPhrase(learned, phrase);
    setLearned(next);
    saveLearned(next);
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

  if (withKey) return <AssistantChat onBack={close} onChanged={() => (changedRef.current = true)} screen={screen} />;
  if (recipe) return <RecipeConfirm recipe={recipe} onClose={close} onStarted={close} />;

  const listening = stage.kind === "listening";
  const canListen = isRunningInAndroidApp() && onDevice !== false;

  return (
    <div className="party-sheet-backdrop" role="presentation" onClick={close}>
      <div className="party-sheet" role="dialog" aria-modal="true" aria-label="كلاص" onClick={(e) => e.stopPropagation()}>
        <div className="party-sheet-head">
          <strong>🎙️ كلاص</strong>
          <button type="button" className="dialog-close" onClick={close} aria-label="إغلاق">
            ×
          </button>
        </div>

        <div className="klas-needs-key">
          <p>
            <strong>🧠 ليفهم كلاص أي كلام تقوله وينفّذه</strong> يحتاج مفتاح Claude (مرة واحدة). بدونه يفهم أوامر قليلة محددة فقط.
          </p>
          <ClaudeSection onSaved={() => setWithKey(true)} />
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
              <button type="button" className="dialog-primary" onClick={() => execute(stage.text, stage.command, stage.teach)}>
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
            {stage.teach && <p className="sync-choice-hint">🧠 سأتذكر كلامك لهذا المكان بعد «✅ نفّذ».</p>}
          </div>
        )}

        {stage.kind === "ask" && (
          <div className="voice-preview" role="group" aria-label="ماذا تقصد">
            <p>
              ما فهمت «<bdi>{stage.text}</bdi>». <strong>ماذا تقصد؟</strong>
            </p>
            <div className="card-more-list">
              {suggestTargets(stage.text).map((target) => (
                <button key={target.route} type="button" className="card-more-item" onClick={() => pick(stage.text, target.route)}>
                  {target.label}
                </button>
              ))}
            </div>
            <select
              className="assistant-input"
              aria-label="اختر المكان"
              value=""
              onChange={(e) => e.target.value && pick(stage.text, e.target.value)}
            >
              <option value="">اختر من القائمة…</option>
              {VOICE_TARGETS.map((target) => (
                <option key={target.route} value={target.route}>
                  {target.label}
                </option>
              ))}
            </select>
            <button type="button" className="card-more-item" onClick={() => setStage({ kind: "idle" })}>
              إلغاء
            </button>
          </div>
        )}

        {stage.kind === "view" && stage.view === "codes" && <AssistantCodesView onBack={() => setStage({ kind: "idle" })} />}
        {stage.kind === "view" && stage.view === "report" && <AssistantReportView onBack={() => setStage({ kind: "idle" })} />}
        {stage.kind === "klas" && (
          <KlasPanel
            text={stage.text}
            chat={chat}
            onChat={setChat}
            onOpen={openRoute}
            onChanged={() => (changedRef.current = true)}
            onBack={() => {
              setChat([]);
              setStage({ kind: "idle" });
            }}
          />
        )}
        {stage.kind === "answer" && (
          <AssistantAnswerView
            text={stage.text}
            intent={stage.intent}
            onOpen={openRoute}
            onBack={() => setStage({ kind: "idle" })}
            onAsk={() => setStage({ kind: "ask", text: stage.text })}
          />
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
        <p className="sync-choice-hint">أمثلة: {VOICE_EXAMPLES}. أو أي أمر: «سجّل دفعة 5000 أوقية من محمد»، «اكتب لسالم أن اشتراكه ينتهي غدًا».</p>
        <KlasMemoryList onChanged={() => (changedRef.current = true)} />

        {learnedList(learned).length > 0 && (
          <div className="assistant-learned">
            <button type="button" className="btn-link" aria-expanded={learnedOpen} onClick={() => setLearnedOpen((v) => !v)}>
              🧠 ما تعلّمته ({learnedList(learned).length})
            </button>
            {learnedOpen && (
              <ul className="assistant-list">
                {learnedList(learned).map((item) => (
                  <li key={item.phrase} className="assistant-row">
                    <span className="assistant-row-main">
                      «<bdi>{item.phrase}</bdi>» ← {item.label}
                    </span>
                    <button type="button" className="card-more-item assistant-copy" onClick={() => forget(item.phrase)}>
                      انسَ
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
