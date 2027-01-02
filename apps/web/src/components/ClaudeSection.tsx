"use client";

import { useEffect, useState } from "react";
import { hasClaudeKey, saveClaudeKey, testClaudeKey } from "@/lib/claudeClient";
import { klasSpendLine, LIMITS, loadKlasLimit, saveKlasLimit } from "@/lib/klasSpend";

/**
 * 🤖 «مساعد Claude» (his Nov 9 2026 ask): his own Anthropic API key, kept on this phone only - the floating «كلاص»,
 * the support ticket writer and the WhatsApp agent use it. He pays Anthropic per use.
 */
export function ClaudeSection({ onSaved }: { onSaved?: () => void } = {}) {
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState<number | null>(null);
  const [spend, setSpend] = useState("");

  useEffect(() => {
    setSaved(hasClaudeKey());
    setLimit(loadKlasLimit());
    setSpend(klasSpendLine());
  }, []);

  return (
    <section className="section" id="claude" data-tour="claude">
      <h2 className="section-title">🤖 مساعد Claude</h2>
      <p className="settings-hint">
        يستعمله «كلاص» (الزر فوق كل التطبيقات)، و«🎫 تذكرة دعم» في المتابعات، ووكيل واتساب. تحتاج مفتاحًا من حسابك في Anthropic (تدفع لهم حسب الاستعمال - نحو 2 سنت للرد الواحد).
      </p>
      <ol className="settings-hint call-server-steps">
        <li>
          افتح <bdi dir="ltr">console.anthropic.com</bdi> ← أنشئ حسابًا ← <b>Billing</b>: اشحن رصيدًا صغيرًا (5 دولار مثلًا).
        </li>
        <li>
          <b>API Keys</b> ← <b>Create Key</b> ← انسخ المفتاح (يبدأ بـ <bdi dir="ltr">sk-ant-</bdi>).
        </li>
        <li>الصقه هنا ← حفظ ← 🧪 اختبار. يبقى في هذا الهاتف فقط (لا يُنسخ للفريق ولا للمندوبين ولا في النسخة الاحتياطية).</li>
      </ol>
      <input
        className="msg-input"
        type="password"
        dir="ltr"
        autoComplete="off"
        placeholder={saved ? "•••••• محفوظ - الصق مفتاحًا جديدًا لتغييره" : "sk-ant-…"}
        value={key}
        onChange={(e) => setKey(e.target.value)}
      />
      <div className="call-server-actions">
        <button
          type="button"
          className="dialog-primary"
          disabled={!/^sk-ant-\S+$/.test(key.trim())}
          onClick={async () => {
            await saveClaudeKey(key);
            setKey("");
            setSaved(true);
            setNote("✓ حُفظ في هذا الهاتف");
            onSaved?.();
          }}
        >
          حفظ
        </button>
        <button
          type="button"
          className="dialog-secondary"
          disabled={busy || !saved}
          onClick={async () => {
            setBusy(true);
            setNote("⏳ يسأل Claude…");
            const r = await testClaudeKey();
            setNote(r.ok ? `✓ يعمل - قال: «${r.value.slice(0, 40)}»` : `✗ ${r.message}`);
            setBusy(false);
          }}
        >
          🧪 اختبار
        </button>
        {saved && (
          <button
            type="button"
            className="text-action"
            onClick={async () => {
              await saveClaudeKey("");
              setSaved(false);
              setNote("أُزيل المفتاح من هذا الهاتف");
            }}
          >
            إزالة
          </button>
        )}
      </div>
      {note && <p className="settings-hint">{note}</p>}
      {saved && limit !== null && (
        <div>
          <p className="settings-hint">{spend}</p>
          <p className="settings-hint" id="klas-limit">
            أوقف كلاص عندما يصل اليوم إلى:
          </p>
          <div className="klas-limits" role="radiogroup" aria-labelledby="klas-limit">
            {LIMITS.map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={limit === l}
                className={`klas-chip${limit === l ? " is-on" : ""}`}
                onClick={() => {
                  saveKlasLimit(l);
                  setLimit(l);
                }}
              >
                {l === 0 ? "بلا حد" : <bdi dir="ltr">{l}$</bdi>}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
