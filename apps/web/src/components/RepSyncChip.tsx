"use client";

import { useCallback, useEffect, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { HeldAnswers } from "@/components/HeldDeletions";
import { LinkLines, LinkVerdict } from "@/components/LinkLines";
import { RepPairSheet } from "@/components/RepPairSheet";
import { requestDataReload, useKeptState } from "@/lib/dataReload";
import { ageWords } from "@/lib/repDownlink";
import { repChip, type RepSheet } from "@/lib/repLinkSheet";
import { allowLeave, askServerReps, loadTeamLink, readRepSheet, REP_TEAM_EVENT, repairRep, repRow, sessionsTaken } from "@/lib/repLinkTeam";
import { updateMessage } from "@/lib/repPair";
import { loadRepresentativeStore } from "@/lib/repStore";
import { loadRepSyncLog, REP_SYNC_EVENT, revokeRepSync, runOwnerPull } from "@/lib/repSyncRun";
import { ACCOUNTS_KEY } from "@/lib/repWorkspace";
import { buildWhatsAppLink } from "@/lib/whatsapp";

/** Opens a rep's sync sheet from another place of the page («🔔 يحتاج انتباهك», «⋯»): his chip is on it. */
const OPEN_REP_SYNC = "starnet:open-rep-sync";
export function openRepSync(repId: string): void {
  window.dispatchEvent(new CustomEvent<string>(OPEN_REP_SYNC, { detail: repId }));
}

/**
 * 🔄 On the rep's card: does his phone hold the same devices, and when was it last here - and the sheet behind it: one answer on top, his
 * numbers, «🔎 قارن وأصلح» and «🔗 اربط هاتفه» (his Dec 24 2026 «إصلاح شامل… لتكون دقيقة وبدون البوت»; the words: lib/repLinkSheet.ts).
 */
export function RepSyncChip({ repId, repName, here }: { repId: string; repName: string; /** His devices here (not archived). */ here: string[] }) {
  const [version, setVersion] = useState(0);
  // (open again, with what it said, when the page reads its data again after «قارن وأصلح»)
  const [open, setOpen] = useKeptState(`rep-sync:${repId}`, false);
  useEffect(() => {
    const on = () => setVersion((n) => n + 1);
    for (const e of [REP_SYNC_EVENT, REP_TEAM_EVENT]) window.addEventListener(e, on);
    return () => {
      for (const e of [REP_SYNC_EVENT, REP_TEAM_EVENT]) window.removeEventListener(e, on);
    };
  }, []);
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail === repId) setOpen(true);
    };
    window.addEventListener(OPEN_REP_SYNC, on);
    return () => window.removeEventListener(OPEN_REP_SYNC, on);
  }, [repId, setOpen]);
  const chip = repChip(repRow(repId, here), new Date());
  return (
    <>
      <button type="button" className={`party-chip${chip.alert ? " party-chip-alert" : ""}`} data-tour="rep-sync-chip" onClick={() => setOpen(true)}>
        {chip.text}
      </button>
      {open && <RepSyncSheet repId={repId} repName={repName} version={version} onClose={() => setOpen(false)} />}
    </>
  );
}

function RepSyncSheet({ repId, repName, version, onClose }: { repId: string; repName: string; /** Something of the sync changed on this phone. */ version: number; onClose: () => void }) {
  const [sheet, setSheet] = useState<RepSheet | null>(null);
  /** The server answered the last time it was asked (null = not asked yet). */
  const [asked, setAsked] = useState<boolean | null>(null);
  const [pairing, setPairing] = useState(false);
  const [busy, setBusy] = useState<"repair" | "cancel" | null>(null);
  const [message, setMessage] = useKeptState<string | null>(`rep-sync-said:${repId}`, null);

  const read = useCallback(async (answered: boolean) => setSheet(await readRepSheet(repId, { asked: answered })), [repId]);
  const ask = useCallback(async () => {
    const ok = await askServerReps();
    setAsked(ok);
    await read(ok);
  }, [read]);
  // what is known already at once, then what the server says now
  useEffect(() => {
    void read(true).then(ask);
  }, [read, ask]);
  useEffect(() => {
    if (asked !== null && !busy) void read(asked);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a change of the sync only: the rest reads by itself
  }, [version]);

  /** `before`: what was just done, said together with what this did; `changed`: it brought records in. */
  async function repair(before?: string, changed = false) {
    setBusy("repair");
    setMessage(before ?? null);
    let text: string;
    if (sheet?.v2) {
      const got = await repairRep(repId);
      text = got.ok ? got.message : `⚠️ ${got.message}`;
      if (got.round.changed) changed = true;
    } else {
      // his app is not updated yet: what the first version left in his box
      const got = await runOwnerPull().catch(() => null);
      text = got?.error ? `⚠️ ${got.error}` : got && got.handled > 0 ? `✓ دخل ${got.handled}` : "✓ لا جديد منه الآن";
      if (got && got.handled > 0) changed = true;
    }
    await ask();
    setMessage(before ? `${before}. ${text}` : text);
    setBusy(null);
    if (changed) window.setTimeout(requestDataReload, 50);
  }

  /** His phone is linked and his app is old: the update link is all he needs. */
  function sendUpdate() {
    const text = updateMessage(repName);
    window.open(buildWhatsAppLink(loadRepresentativeStore()[repId]?.phone, text) ?? `https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  async function cancel() {
    if (!window.confirm(`إلغاء ربط ${repName}؟ يتوقف هاتفه فورًا: لا يصله شيء ولا يصلك منه شيء، حتى تربطه من جديد.`)) return;
    setBusy("cancel");
    const got = await revokeRepSync(repId).catch(() => ({ ok: false as const, message: "لا اتصال" }));
    await ask();
    setMessage(got.ok ? `✓ أُلغي ربط ${repName}` : `⚠️ ${got.message}`);
    setBusy(null);
  }

  const leave = loadTeamLink().leave?.[repId];
  const log = loadRepSyncLog().filter((e) => e.repId === repId).slice(-12).reverse();
  const signed = sessionsTaken(repId).slice(0, 12);
  const first = sheet?.first ?? "none";
  return (
    <>
      <PartySheet title={`🔄 مزامنة ${repName}`} onClose={onClose}>
        {!sheet ? (
          <p className="settings-hint">⏳ يقرأ…</p>
        ) : (
          <>
            <LinkVerdict line={sheet.verdict} tour="rep-link-verdict" />
            {sheet.tiles.length > 0 && (
              <dl className="link-tiles">
                {sheet.tiles.map((t) => (
                  <div key={t.label} className={`link-tile link-tile-${t.level}`}>
                    <dt>{t.label}</dt>
                    <dd>{t.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {sheet.lost && (
              <HeldAnswers
                held={{ k: ACCOUNTS_KEY, count: sheet.lost.n, total: sheet.lost.had }}
                disabled={busy !== null}
                onAnswer={(done, text, back) => {
                  setMessage(text);
                  if (done) void repair(text, back);
                }}
              />
            )}
            {leave && first !== "lost" && (
              <div className="link-leave">
                <p>لم يخرج شيء بعد. إن كنت حذفت هذه الأجهزة أو نقلتها أو أرشفتها بنفسك فوافق، وإلا فلا تفعل شيئًا وافحص أجهزتك أولًا.</p>
                <button
                  type="button"
                  className="dialog-danger"
                  disabled={busy !== null}
                  onClick={() => {
                    if (!window.confirm(`إخراج ${leave.n} من أجهزة ${repName} من هاتفه مع جلساتها؟`)) return;
                    allowLeave(repId);
                    void repair();
                  }}
                >
                  ✓ نعم، أخرجها من هاتفه
                </button>
              </div>
            )}
            <div className="link-actions">
              {first === "update" && (
                <button type="button" className="dialog-primary" data-tour="rep-update" onClick={sendUpdate}>
                  📲 أرسل له رابط التحديث
                </button>
              )}
              {(first === "repair" || first === "update" || (first === "pair" && sheet.v2)) && (
                <button type="button" className={first === "repair" ? "dialog-primary" : "dialog-secondary"} data-tour="rep-sync-check" disabled={busy !== null} onClick={() => void repair()}>
                  {busy === "repair" ? "⏳ يقارن…" : sheet.v2 ? "🔎 قارن وأصلح" : "📥 خذ ما أرسله"}
                </button>
              )}
              {(first === "repair" || first === "update" || first === "pair") && (
                <button type="button" className={first === "pair" ? "dialog-primary" : "dialog-secondary"} data-tour="rep-pair" disabled={busy !== null} onClick={() => setPairing(true)}>
                  {first === "pair" ? "🔗 اربط هاتفه" : "🔗 هاتف جديد له"}
                </button>
              )}
            </div>
            {message && (
              <p className="link-result" role="status">
                {message}
              </p>
            )}
            <LinkLines lines={sheet.lines} />
          </>
        )}
        {(log.length > 0 || signed.length > 0) && (
          <details className="link-log">
            <summary>📜 ما وصل منه</summary>
            {signed.length > 0 && (
              <p>
                🔑 جلسات دخلت هذا الهاتف:{" "}
                {signed.map((s, n) => (
                  <span key={`${s.name}${s.at}`}>
                    {n > 0 && "، "}
                    <bdi>{s.name}</bdi> ({ageWords(s.at)})
                  </span>
                ))}
              </p>
            )}
            <ul>
              {log.map((e) => (
                <li key={e.id}>
                  <strong>
                    {ageWords(e.appliedAt)}: ثُبّت {e.installed}
                    {e.lent ? ` · جلسات ${e.lent}` : ""}
                    {e.kept ? ` · بلا تغيير ${e.kept}` : ""}
                    {e.rejected.length ? ` · رُفض ${e.refused ?? e.rejected.length}` : ""}
                    {e.edited ? ` · زبائن ${e.edited}` : ""}
                  </strong>
                  {(e.lines ?? []).map((l, n) => (
                    <div key={`l${n}`}>{l}</div>
                  ))}
                  {e.rejected.map((r, n) => (
                    <div key={`r${n}`}>
                      ⚠️ {r.name}: {r.reason}
                    </div>
                  ))}
                  {e.notices.map((x, n) => (
                    <div key={`n${n}`}>{x}</div>
                  ))}
                </li>
              ))}
            </ul>
          </details>
        )}
        {(first === "repair" || first === "update") && (
          <details className="link-log">
            <summary>🚫 إيقاف ربطه</summary>
            <p>ضاع هاتفه أو ترك العمل؟ الإلغاء يوقف هاتفه فورًا. وإن غيّر هاتفه فقط فاستعمل «🔗 هاتف جديد له».</p>
            <button type="button" className="dialog-secondary" disabled={busy !== null} onClick={() => void cancel()}>
              {busy === "cancel" ? "⏳ …" : "🚫 ألغِ ربطه"}
            </button>
          </details>
        )}
      </PartySheet>
      {pairing && (
        <RepPairSheet
          repId={repId}
          linkedNow={first !== "pair"}
          onClose={() => {
            setPairing(false);
            void ask();
          }}
        />
      )}
    </>
  );
}
