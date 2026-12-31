"use client";

import { useEffect, useState } from "react";
import { biggestStores, LONG_TASKS_KEY, parseLongTasks, workLine, worstTasks, type StoreSize } from "@/lib/longTasks";
import { isLinkedKey } from "@/lib/deviceLink";
import { idbUsages, type IdbUsage } from "@/lib/idbUsage";
import { parseSlowParses, slowByStore, SLOW_PARSES_KEY } from "@/lib/slowParse";
import { formatChars } from "@/lib/storageGuard";
import { parseScreenErrors, SCREEN_ERRORS_KEY, type ScreenError } from "@/lib/screenErrors";
import { memoryLine, MEM_KEY, parseMemTrace, sampleBefore, type MemSample } from "@/lib/memTrace";

interface Exit {
  at: number;
  reason: string;
  process?: string;
  text: string;
  stack?: string;
}

const when = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** ⚙️ «🩺 فحص التعليق»: why the app's last runs ended (a hang with the code that was stuck) and the page's longest blocks. Names only - no data. */
export function HangProbeSection() {
  const [exits, setExits] = useState<Exit[]>([]);
  const [tasks, setTasks] = useState(() => worstTasks([]));
  const [note, setNote] = useState("");
  const [stores, setStores] = useState<StoreSize[]>([]);
  const [idb, setIdb] = useState<IdbUsage[]>([]);
  const [slow, setSlow] = useState(() => slowByStore([]));
  const [mem, setMem] = useState<MemSample[]>([]);
  const [screenErrors, setScreenErrors] = useState<ScreenError[]>([]);

  const [refreshing, setRefreshing] = useState(false);

  /** Reads everything again; resolves when the last part (exits, IndexedDB sizes) is in. */
  const load = async (): Promise<void> => {
    try {
      const ls = window.localStorage;
      const sizes: { key: string; chars: number }[] = [];
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key && key.startsWith("starnet")) sizes.push({ key, chars: key.length + (ls.getItem(key)?.length ?? 0) });
      }
      setStores(biggestStores(sizes, isLinkedKey));
    } catch {
      setStores([]);
    }
    setTasks(worstTasks(parseLongTasks(window.localStorage.getItem(LONG_TASKS_KEY))));
    setSlow(slowByStore(parseSlowParses(window.localStorage.getItem(SLOW_PARSES_KEY))));
    setMem(parseMemTrace(window.localStorage.getItem(MEM_KEY)));
    setScreenErrors(parseScreenErrors(window.localStorage.getItem(SCREEN_ERRORS_KEY)));
    await Promise.all([
      idbUsages().then(setIdb).catch(() => undefined),
      import("@starnet/local-browser-plugin").then((m) => m.LocalBrowser.exitReasons()).then((r) => setExits(r.items)).catch(() => undefined),
    ]);
  };
  useEffect(() => {
    void load();
  }, []);

  /** «🔄 حدّث»: says it is updating, then at what time the report was updated (his Dec 13 2026 ask). */
  const refresh = async () => {
    setRefreshing(true);
    setNote("جارٍ التحديث…");
    try {
      // (at least a moment, so the «جارٍ التحديث…» is seen even when the read is instant)
      await Promise.all([load(), new Promise<void>((resolve) => void window.setTimeout(resolve, 400))]);
      const d = new Date();
      const p = (n: number) => String(n).padStart(2, "0");
      setNote(`✓ حُدّث التقرير الساعة ${p(d.getHours())}:${p(d.getMinutes())}`);
    } finally {
      setRefreshing(false);
    }
  };

  const report = () =>
    [
      "== exits ==",
      ...exits.map((e) => {
        const m = sampleBefore(mem, e.at);
        // the process: «:sandboxed_process» = a page's (WebView) own process, not the app itself
        const proc = e.process && e.process.includes(":") ? ` [${e.process.slice(e.process.indexOf(":"))}]` : "";
        return `${when(e.at)} ${e.reason}${proc} ${e.text}${m ? `\n  memory before (${when(m.at)}): ${memoryLine(m)}` : ""}${e.stack ? `\n${e.stack}` : ""}`;
      }),
      "== screen errors (newest first) ==",
      ...screenErrors.map((x) => `${when(Date.parse(x.at))} ${x.where} ${x.page} | ${x.message}${x.stack ? `\n  ${x.stack.split("\n").join(" < ")}` : ""}`),
      "== memory, last samples (a minute apart) ==",
      ...mem.slice(-12).map((m) => `${when(m.at)} ${memoryLine(m)}`),
      "== long tasks (ms) ==",
      ...tasks.map((t) => `${when(t.task.at)} ${t.task.ms} ${t.task.page} | ${workLine(t.task)}`),
      "== slow reads of big stores (key, count, total ms, worst ms, chars) ==",
      ...slow.map((x) => `${x.key} x${x.count} ${x.totalMs} ${x.worstMs} ${x.chars}`),
      "== biggest stores (chars; shared = in the team link) ==",
      ...stores.map((x) => `${x.key} ${x.chars} ${x.shared ? "shared" : "this phone only"}`),
      "== IndexedDB (items, chars) ==",
      ...idb.map((x) => `${x.name} ${x.count} ${x.chars}`),
    ].join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report());
      setNote("✓ نُسخ التقرير - الصقه لي (أسماء أكواد فقط، لا بيانات ولا كلمات سر)");
    } catch {
      setNote("لم يُنسخ - صوّر الشاشة بدلًا");
    }
  };

  const hangs = exits.filter((e) => e.reason === "anr");
  return (
    <section className="section" id="hang-probe">
      <h2 className="section-title">🩺 فحص التعليق</h2>
      <p className="settings-hint">
        عند «STAR NET لا يستجيب» يحتفظ أندرويد بسبب الإغلاق وبالسطر الذي علق فيه. هنا ما سُجّل، لأعرف أي جزء يُعلّق التطبيق. عُلّق مؤخرًا: {hangs.length} مرة.
      </p>
      {exits.length === 0 ? (
        <p className="settings-hint">لا شيء مسجّل بعد (يحتاج أندرويد 11 فما فوق).</p>
      ) : (
        <ul className="portal-log">
          {exits.map((e) => (
            <li key={e.at}>
              <strong>{e.reason === "anr" ? "⛔ علّق" : e.reason}</strong> <small dir="ltr">{when(e.at)}</small>
              {(() => {
                const m = sampleBefore(mem, e.at);
                return m ? <small className="settings-hint" style={{ display: "block" }}>📈 الذاكرة قبله (<bdi dir="ltr">{when(m.at)}</bdi>): {memoryLine(m)}</small> : null;
              })()}
              {e.stack && <pre className="portal-rules-text" dir="ltr" style={{ maxHeight: 160, overflow: "auto" }}>{e.stack.split("\n").slice(0, 14).join("\n")}</pre>}
            </li>
          ))}
        </ul>
      )}
      {screenErrors.length > 0 && (
        <>
          <h4 className="portal-list-title">🧯 شاشات تعذّر عرضها ({screenErrors.length})</h4>
          <ul className="portal-log">
            {screenErrors.slice(0, 5).map((x) => (
              <li key={x.at + x.where}>
                <small dir="ltr">{when(Date.parse(x.at))}</small> <bdi dir="ltr">{x.page} · {x.message}</bdi>
              </li>
            ))}
          </ul>
        </>
      )}
      <h4 className="portal-list-title">📈 الذاكرة (قياس كل دقيقة)</h4>
      {mem.length === 0 ? (
        <p className="settings-hint">لم يُقَس بعد (أول قياس بعد دقيقة من فتح التطبيق). آخر قياس قبل كل إغلاق يظهر تحت الإغلاق.</p>
      ) : (
        <ul className="portal-log">
          {mem.slice(-5).reverse().map((m) => (
            <li key={m.at}>
              <small dir="ltr">{when(m.at)}</small> {memoryLine(m)}
            </li>
          ))}
        </ul>
      )}
      <h4 className="portal-list-title">⏱️ أطول مرات تجمّد الصفحة</h4>
      {tasks.length === 0 ? (
        <p className="settings-hint">لم تُسجَّل بعد (تُسجَّل كل مرة تتجمد الصفحة 0.2 ثانية فأكثر).</p>
      ) : (
        <ul className="portal-log">
          {tasks.map((t) => (
            <li key={t.task.at}>
              <strong dir="ltr">{(t.task.ms / 1000).toFixed(1)}s</strong> <small dir="ltr">{when(t.task.at)} · {t.task.page}</small>
              <br />
              <small>🔧 كان يجري: {workLine(t.task)}</small>
            </li>
          ))}
        </ul>
      )}
      <h4 className="portal-list-title">🐢 أبطأ قراءات المخازن الكبيرة</h4>
      {slow.length === 0 ? (
        <p className="settings-hint">لم تُسجَّل بعد (قراءة مخزن كبير تأخذ 20 ملّي ثانية فأكثر).</p>
      ) : (
        <ul className="portal-log">
          {slow.slice(0, 8).map((x) => (
            <li key={x.key}>
              <strong dir="ltr">{x.totalMs}ms</strong> <small dir={x.key.startsWith("starnet") ? "ltr" : "rtl"}>{x.key}</small> <small>({x.count} مرة، أبطؤها <bdi dir="ltr">{x.worstMs}ms</bdi>، {formatChars(x.chars)})</small>
            </li>
          ))}
        </ul>
      )}
      <h4 className="portal-list-title">📦 أكبر المخازن في هذا الهاتف</h4>
      <ul className="portal-log">
        {stores.map((x) => (
          <li key={x.key}>
            <strong dir="ltr">{formatChars(x.chars)}</strong> <small dir="ltr">{x.key}</small> <small>{x.shared ? "(مشترك مع الفريق)" : "(في هذا الهاتف فقط)"}</small>
          </li>
        ))}
      </ul>
      {idb.length > 0 && (
        <>
          <h4 className="portal-list-title">🗄️ مخازن الصور والوسائط (IndexedDB)</h4>
          <ul className="portal-log">
            {idb.map((x) => (
              <li key={x.name}>
                <strong dir="ltr">{formatChars(x.chars)}</strong> <small>{x.name}</small> <small>({x.count} عنصر، في هذا الهاتف فقط)</small>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="wa-suggest-actions">
        <button type="button" className="dialog-primary" onClick={() => void copy()}>
          📋 انسخ التقرير
        </button>
        <button type="button" className="dialog-secondary" disabled={refreshing} onClick={() => void refresh()}>
          {refreshing ? "جارٍ التحديث…" : "🔄 حدّث"}
        </button>
      </div>
      {note && <p className="settings-hint">{note}</p>}
    </section>
  );
}
