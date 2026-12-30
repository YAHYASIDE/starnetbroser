"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { KlasMemory } from "./KlasMemory";
import { TicketWriter } from "./TicketWriter";
import { askAssistant, type AssistantTool } from "@/lib/claudeClient";
import { requestDataReload } from "@/lib/dataReload";
import { localDay } from "@/lib/eveningSummary";
import { klasDataTool } from "@/lib/klasData";
import { klasHands } from "@/lib/klasHands";
import { klasSystem, withScreen } from "@/lib/klasKnowledge";
import { klasLessonTools } from "@/lib/klasLessons";
import { canUndoKlas, loadKlasLog, undoKlasAction, type KlasAction } from "@/lib/klasLog";
import { addWay, loadFacts, loadWays, saveWays } from "@/lib/klasMemory";
import { isPrivatePage, PageNumbers, pageWords } from "@/lib/klasPage";
import { withoutSeen } from "@/lib/klasSeen";
import { addKlasStep, OVER_LIMIT, overKlasLimit } from "@/lib/klasSpend";
import { askForMany, klasTools, type KlasEffects } from "@/lib/klasTools";
import { watchPresses } from "@/lib/klasWatch";
import { isRunningInAndroidApp, lessonPicture, listenVoice, listLessons, stopVoice, voiceOnDevice } from "@/lib/localBrowser";
import { VOICE_TARGETS, voiceProblem } from "@/lib/voiceCommands";

interface AssistantTurn {
  role: "user" | "assistant";
  text: string;
  at: number;
  error?: boolean;
  /** what «كلاص» did in this answer («ما فعله كلاص» ids), each with «↩️ تراجع» */
  actions?: string[];
  /** what it pressed on the page, in order */
  steps?: string[];
  /** the job it now knows how to do */
  learned?: string;
  whatsapp?: { link: string; to: string };
}

const KEY = "starnet.assistantChat";

/** What «كلاص» is doing, in his words, while it works. */
const TOOL_WORDS: Record<string, string> = {
  search_devices: "يبحث في الأجهزة",
  devices_overview: "يقرأ الأجهزة",
  find_customer: "يبحث عن الزبون",
  rep_statement: "يقرأ كشف المندوب",
  records_question: "يحسب من السجلات",
  today_report: "يقرأ تقرير اليوم",
  record_payment: "يسجّل الدفعة",
  add_expense: "يسجّل المصروف",
  add_reminder: "يضيف التذكير",
  remember_fact: "يحفظ ما قلت",
  prepare_whatsapp: "يجهّز رسالة واتساب",
  open_page: "يجهّز الصفحة",
  read_data: "يقرأ بياناتك",
  read_lessons: "يقرأ دروسك",
  look_at_step: "ينظر في صورة الخطوة",
  add_customer: "يضيف الزبون",
  edit_customer: "يعدّل الزبون",
  device_logins: "يقرأ بيانات الجهاز",
  edit_device: "يعدّل الجهاز",
};
const KEEP = 80;
/** How many past turns go with each message: enough to follow the conversation. */
const HISTORY = 24;
/** A long job by hand: about a press a step. */
const MAX_STEPS = 40;

const EXAMPLES = ["ماذا ترى في هذه الصفحة؟", "من ينتهي اليوم؟", "كم في الكاش؟", "من عليه ديون؟"];

function loadTurns(): AssistantTurn[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? (v as AssistantTurn[]) : [];
  } catch {
    return [];
  }
}

/** Kept without the passwords it saw or was told. */
function saveTurns(turns: AssistantTurn[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(turns.slice(-KEEP).map((t) => ({ ...t, text: withoutSeen(t.text) }))));
  } catch {
    // storage full
  }
}

/** The live page; a page that can't be read never blocks his message. */
function seePage(route: string, numbers: PageNumbers): string {
  try {
    return pageWords(route, numbers);
  } catch {
    return `صفحة ${route}: تعذّرت قراءتها`;
  }
}

/** «الزبائن» for /clients - what the head says it sees. */
export function pageLabel(route: string): string {
  return VOICE_TARGETS.find((t) => t.route === (route.replace(/\/+$/, "") || "/"))?.label ?? (route === "/" ? "الرئيسية" : "هذه الصفحة");
}

/**
 * 🎙️ «كلاص» - one free conversation with Claude, in a window that stays over WHATEVER page he is on (his Dec 29 2026 «لا يستطيع حتى رؤية
 * الشاشة، لا يتعلم، لا يمكن النقر على أي شيء»): it opened on the home page only, so it never saw another one, and had no way to press.
 * Now each message goes with the live page (lib/klasPage.ts), it presses and fills it like a finger (lib/klasHands.ts) while the window folds to
 * a line at the top so he watches, it keeps how each job is done (lib/klasMemory.ts ways), and learns by watching him («🎓 شاهدني»).
 */
export function AssistantChat({ onClose }: { onClose: () => void }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [turns, setTurns] = useState<AssistantTurn[]>(loadTurns);
  const [text, setText] = useState("");
  const [folded, setFolded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [question, setQuestion] = useState<{ words: string; yes: string; answer: (yes: boolean) => void } | null>(null);
  const [ring, setRing] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [memory, setMemory] = useState(false);
  const [ticket, setTicket] = useState(false);
  const [watching, setWatching] = useState(false);
  const [watched, setWatched] = useState<string[]>([]);
  const [naming, setNaming] = useState<string | null>(null);
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [log, setLog] = useState<KlasAction[]>(loadKlasLog);
  const listRef = useRef<HTMLDivElement>(null);
  const [numbers] = useState(() => new PageNumbers());
  const stopRef = useRef<AbortController | null>(null);
  const questionRef = useRef<((yes: boolean) => void) | null>(null);
  const routeRef = useRef(pathname);
  routeRef.current = pathname;

  const answer = useCallback((yes: boolean) => {
    questionRef.current?.(yes);
    questionRef.current = null;
    setQuestion(null);
  }, []);
  const stop = useCallback(() => {
    stopRef.current?.abort();
    answer(false);
  }, [answer]);

  useEffect(() => {
    if (isRunningInAndroidApp()) void voiceOnDevice().then(setCanListen);
    return () => {
      stopRef.current?.abort();
      questionRef.current?.(false);
      void stopVoice();
    };
  }, []);
  useEffect(() => {
    listRef.current?.scrollTo({ top: memory ? 0 : listRef.current.scrollHeight });
  }, [turns, busy, folded, memory]);
  useEffect(() => {
    if (!watching) return;
    return watchPresses((s) => setWatched((l) => (l[l.length - 1] === s ? l : [...l, s])), () => routeRef.current);
  }, [watching]);
  useEffect(() => {
    if (watching && !isPrivatePage(pathname)) setWatched((l) => (l[l.length - 1] === `📄 ${pathname}` ? l : [...l, `📄 ${pathname}`]));
  }, [watching, pathname]);

  async function send(words?: string) {
    const q = (words ?? text).trim();
    if (!q || busy) return;
    const next = [...turns, { role: "user" as const, text: q, at: Date.now() }];
    setTurns(next);
    // a password in his words is known as one only after the work: kept then, masked
    if (!/سر|مرور|كود|رمز|pass/i.test(q)) saveTurns(next);
    setText("");
    setNote(null);
    setMemory(false);
    setStep("");
    setBusy(true);
    const stopper = new AbortController();
    stopRef.current = stopper;
    const history = next
      .filter((t) => !t.error || t.steps || t.actions)
      .slice(-HISTORY)
      // stopped half way: it must know what was already done before it goes on
      .map((t) => ({ role: t.role, text: t.error ? `(توقفتُ قبل النهاية. ما عملته: ${[...(t.steps ?? []), ...(t.actions ?? []).map((id) => log.find((a) => a.id === id)?.text ?? "")].filter(Boolean).join(" ← ")})` : t.text }));
    while (history.length && history[0]!.role !== "user") history.shift();
    history[history.length - 1]!.text = withScreen(q, seePage(pathname, numbers));

    const started = new Date().toISOString();
    const effects: KlasEffects = { calls: [], changed: false };
    const steps: string[] = [];
    const askHim = (words: string, yes: string) =>
      new Promise<boolean>((resolve) => {
        questionRef.current = resolve;
        setQuestion({ words, yes, answer });
      });
    const hands = klasHands(
      {
        route: () => routeRef.current,
        go: (route) => router.push(route),
        stopped: () => stopper.signal.aborted,
        confirm: (name) => askHim(`أضغط «\u2068${name}\u2069»؟`, "نعم، اضغطه"),
        onStep: (s) => {
          steps.push(s);
          setStep(s);
          setFolded(true);
        },
        point: async (el) => {
          const r = el.getBoundingClientRect();
          setRing({ top: r.top - 4, left: r.left - 4, width: r.width + 8, height: r.height + 8 });
          await new Promise((done) => window.setTimeout(done, 450));
          setRing(null);
        },
      },
      numbers,
    );
    // what a ready tool recorded shows on the open page at once
    const fresh = (tool: AssistantTool): AssistantTool => ({
      ...tool,
      run: async (input) => {
        if (stopper.signal.aborted) return "أوقفك هو - لا تكمل.";
        setStep(`${TOOL_WORDS[tool.name] ?? "يقرأ البيانات"}…`); // ⚡ he sees what it is doing, not only «يفكّر…»
        const said = await tool.run(input);
        if (effects.changed) {
          effects.changed = false;
          requestDataReload();
        }
        return said;
      },
    });
    const ready = klasTools(effects).filter((t) => t.name !== "open_page"); // go_to opens it and shows it
    const tools = [...hands, ...[...askForMany(ready, (q) => askHim(q, "نعم، أكمل")), klasDataTool(), ...klasLessonTools(listLessons, lessonPicture)].map(fresh)];
    const r = overKlasLimit() ? ({ ok: false, message: OVER_LIMIT } as const) : await askAssistant(klasSystem(loadFacts(), localDay(new Date()), loadWays()), history, tools, {
      maxIterations: MAX_STEPS,
      signal: stopper.signal,
      // ⚡ his «بطيء جدًا» (Dec 30 2026): low effort = less thinking before each step, fewer grouped reads, a short answer
      effort: "low",
      onStep: addKlasStep,
      halt: () => (overKlasLimit() ? OVER_LIMIT : null),
    });

    const actions = loadKlasLog().filter((a) => a.at >= started).map((a) => a.id);
    const did = { ...(actions.length ? { actions } : {}), ...(steps.length ? { steps } : {}), ...(effects.learned ? { learned: effects.learned } : {}) };
    const said: AssistantTurn = r.ok
      ? { role: "assistant", text: r.value, at: Date.now(), ...did, ...(effects.whatsapp ? { whatsapp: { link: effects.whatsapp.link, to: effects.whatsapp.to } } : {}) }
      : { role: "assistant", text: `⚠️ ${r.message}`, at: Date.now(), error: true, ...did };
    const answered = [...next, said];
    setTurns(answered);
    saveTurns(answered);
    setLog(loadKlasLog());
    setBusy(false);
    setRing(null);
    setFolded(false);
    if (effects.whatsapp && !stopper.signal.aborted) window.open(effects.whatsapp.link, "_blank", "noopener,noreferrer");
  }

  async function listen() {
    if (listening) return void stopVoice();
    setListening(true);
    setNote("🔴 أستمع… تكلّم ثم توقّف");
    const heard = await listenVoice();
    setListening(false);
    if (heard.text) return void send(heard.text);
    setNote(voiceProblem(heard.error));
  }

  function undo(id: string) {
    if (!undoKlasAction(id)) return;
    setLog(loadKlasLog());
    requestDataReload();
  }

  function startWatching() {
    setWatched([]);
    setMemory(false);
    setWatching(true);
    setFolded(true);
  }
  function endWatching(keep: boolean) {
    setWatching(false);
    setFolded(false);
    setNaming(keep && watched.some((s) => !s.startsWith("📄")) ? "" : null);
    if (keep && !watched.some((s) => !s.startsWith("📄"))) setNote("لم تضغط شيئًا بعد، فلا شيء أتعلّمه.");
  }
  function saveWatched() {
    if (!naming?.trim()) return;
    saveWays(addWay(loadWays(), naming, watched, true));
    setTurns((l) => {
      const now = [...l, { role: "assistant" as const, text: `🧠 تعلّمت منك «${naming.trim()}» (${watched.length} خطوة). اطلبها مني متى شئت.`, at: Date.now() }];
      saveTurns(now);
      return now;
    });
    setNaming(null);
  }

  const byId = new Map(log.map((a) => [a.id, a]));
  const hidden = isPrivatePage(pathname);

  const ask = question && (
    <div className="klas-ask" role="alertdialog" aria-label="كلاص يسألك">
      <p>{question.words}</p>
      <div className="klas-ask-actions">
        <button type="button" className="dialog-primary" onClick={() => answer(true)}>
          {question.yes}
        </button>
        <button type="button" className="dialog-secondary" onClick={() => answer(false)}>
          لا
        </button>
      </div>
    </div>
  );

  return (
    <>
      {ring && <div className="klas-ring" data-klas style={ring} aria-hidden="true" />}
      {folded ? (
        <div className="klas-dock is-folded" data-klas role="status">
          {ask}
          <div className="klas-line">
            <button type="button" className="klas-line-open" onClick={() => !watching && setFolded(false)} aria-label="افتح كلاص" disabled={watching}>
              <span className={`klas-face${busy || watching ? " is-busy" : ""}`} aria-hidden="true">
                🎙️
              </span>
              <span className="klas-line-words">
                <strong>{watching ? "أتعلّم منك…" : busy ? "كلاص يعمل" : "كلاص"}</strong>
                <small>{watching ? watched[watched.length - 1] ?? "اضغط كما تفعل دائمًا" : busy ? step || "يفكّر…" : "اضغط لفتحه"}</small>
              </span>
            </button>
            {watching ? (
              <>
                <button type="button" className="dialog-primary klas-line-btn" onClick={() => endWatching(true)}>
                  ✅ انتهيت
                </button>
                <button type="button" className="klas-icon" onClick={() => endWatching(false)} aria-label="إلغاء التعلّم">
                  ×
                </button>
              </>
            ) : busy ? (
              <button type="button" className="dialog-secondary klas-line-btn" onClick={stop}>
                ⏹ أوقفه
              </button>
            ) : (
              <button type="button" className="klas-icon" onClick={onClose} aria-label="إغلاق كلاص">
                ×
              </button>
            )}
          </div>
        </div>
      ) : (
        <section className="klas-dock" data-klas role="dialog" aria-label="كلاص">
          <header className="klas-head">
            <span className={`klas-face${busy ? " is-busy" : ""}`} aria-hidden="true">
              🎙️
            </span>
            <span className="klas-line-words">
              <strong>كلاص</strong>
              <small>{hidden ? "🔒 لا يرى هذه الصفحة (رموز ومفاتيح)" : `👁️ يرى الآن: ${pageLabel(pathname)}`}</small>
            </span>
            <button type="button" className={`klas-icon${memory ? " is-on" : ""}`} onClick={() => setMemory((v) => !v)} aria-label="ما تعلّمه كلاص" aria-pressed={memory}>
              🧠
            </button>
            <button type="button" className="klas-icon" onClick={() => setFolded(true)} aria-label="تصغير">
              ⌄
            </button>
            <button type="button" className="klas-icon" onClick={onClose} aria-label="إغلاق كلاص">
              ×
            </button>
          </header>

          <div className="klas-body" ref={listRef}>
            {memory ? (
              <KlasMemory
                onChanged={() => {
                  setLog(loadKlasLog());
                  requestDataReload();
                }}
                onWatch={startWatching}
                onNewChat={
                  busy || turns.length === 0
                    ? undefined
                    : () => {
                        setTurns([]);
                        saveTurns([]);
                        setMemory(false);
                      }
                }
              />
            ) : (
              <>
                {turns.length === 0 && (
                  <div className="klas-hello">
                    <strong>ماذا أعمل لك؟</strong>
                    <p>أرى الصفحة التي أنت فيها وأضغط أزرارها عنك. اختر أو اكتب ما تريد:</p>
                    {EXAMPLES.map((e) => (
                      <button key={e} type="button" className="klas-example" onClick={() => void send(e)}>
                        {e}
                      </button>
                    ))}
                  </div>
                )}
                {turns.map((t, i) => (
                  <div key={i} className={`klas-say${t.role === "user" ? " is-mine" : ""}${t.error ? " is-error" : ""}`}>
                    <p>
                      <bdi>{t.text}</bdi>
                    </p>
                    {t.steps && (
                      <details className="klas-steps">
                        <summary>👆 ما ضغطه ({t.steps.length})</summary>
                        <ol>
                          {t.steps.map((s, n) => (
                            <li key={n}>
                              <bdi>{s}</bdi>
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                    {t.learned && <span className="klas-learned">🧠 تعلّمت: {t.learned}</span>}
                    {t.actions?.map((id) => {
                      const a = byId.get(id);
                      if (!a) return null;
                      return (
                        <span key={id} className="klas-act">
                          <bdi>{a.undoneAt ? `↩️ تراجعت: ${a.text}` : `✅ ${a.text}`}</bdi>
                          {canUndoKlas(a) && (
                            <button type="button" className="klas-chip" onClick={() => undo(id)}>
                              ↩️ تراجع
                            </button>
                          )}
                        </span>
                      );
                    })}
                    {t.whatsapp && (
                      <button type="button" className="klas-chip" onClick={() => window.open(t.whatsapp!.link, "_blank", "noopener,noreferrer")}>
                        📤 واتساب «<bdi>{t.whatsapp.to}</bdi>» - اضغط إرسال هناك
                      </button>
                    )}
                  </div>
                ))}
                {busy && <p className="klas-note">⏳ {step || "كلاص يفكّر ويقرأ…"}</p>}
                {note && <p className="klas-note">{note}</p>}
              </>
            )}
          </div>

          {ask}
          {naming !== null && (
            <form
              className="klas-ask"
              onSubmit={(e) => {
                e.preventDefault();
                saveWatched();
              }}
            >
              <p>🎓 رأيت {watched.length} خطوة. ماذا نسمّي هذا العمل؟</p>
              <input className="assistant-input" value={naming} onChange={(e) => setNaming(e.target.value)} placeholder="مثلًا: إضافة زبون جديد" aria-label="اسم العمل" autoFocus />
              <div className="klas-ask-actions">
                <button type="submit" className="dialog-primary" disabled={!naming.trim()}>
                  احفظه
                </button>
                <button type="button" className="dialog-secondary" onClick={() => setNaming(null)}>
                  لا تحفظ
                </button>
              </div>
            </form>
          )}

          <div className="klas-chips">
            <button type="button" className="klas-chip" disabled={busy || hidden} onClick={() => void send("ماذا ترى في هذه الصفحة؟")}>
              👁️ ماذا ترى؟
            </button>
            <button type="button" className="klas-chip" disabled={busy} onClick={startWatching}>
              🎓 شاهدني وتعلّم
            </button>
            <button type="button" className="klas-chip" onClick={() => setTicket(true)}>
              🎫 تذكرة دعم
            </button>
          </div>
          <form
            className="klas-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea rows={1} placeholder="كلّم كلاص…" aria-label="كلّم كلاص" value={text} onChange={(e) => setText(e.target.value)} />
            {busy ? (
              <button type="button" className="klas-send is-stop" aria-label="أوقفه" onClick={stop}>
                ⏹
              </button>
            ) : canListen && !text.trim() ? (
              <button type="button" className="klas-send" aria-label={listening ? "أوقف الاستماع" : "تكلّم"} onClick={() => void listen()}>
                {listening ? "⏹" : "🎤"}
              </button>
            ) : (
              <button type="submit" className="klas-send" aria-label="إرسال" disabled={!text.trim()}>
                ➤
              </button>
            )}
          </form>
        </section>
      )}
      {ticket && <TicketWriter onClose={() => setTicket(false)} />}
    </>
  );
}
