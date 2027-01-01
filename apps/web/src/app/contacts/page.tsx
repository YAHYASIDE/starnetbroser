"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { codeOf, codeQuery, giveNumbers, loadClientNumbers, numberedName, numbersStarted, parseCode, plainName, saveClientNumbers } from "@/lib/clientNumbers";
import { commitClientStore, createClient, loadClientStore, type Client } from "@/lib/clientStore";
import { contactPlan, numbersHeNamed, type ContactState, type PhoneContact, type PlanRow } from "@/lib/contactPlan";
import { approveContacts, askContacts, bringNamesBack, customersNow, loadContactState, readContacts, setContactsInStep } from "@/lib/contactSync";
import { DATA_RELOAD_EVENT } from "@/lib/dataReload";
import { normalizeSearchText } from "@/lib/homeInsights";
import { lineAllowed } from "@/lib/moneyLineRun";

type Tab = "change" | "done" | "loose";
/** Drawn at once: the rest with «المزيد» (hundreds of rows open slowly). */
const STEP = 60;

/**
 * 📇 «اربط الزبائن بجهات الاتصال» (his Jan 1 2027 ask): every customer gets a number for good and the contact the same name, «SL-KIT 57 محمد», after he
 * looked at the list; and who is linked to nothing. lib/contactPlan.ts decides, lib/contactSync.ts writes.
 */
export default function ContactsPage() {
  const [ready, setReady] = useState(false);
  const [main, setMain] = useState(false);
  /** null = this is no phone (or an older build). */
  const [granted, setGranted] = useState<boolean | null>(null);
  const [contacts, setContacts] = useState<PhoneContact[] | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [known, setKnown] = useState<Client[]>([]);
  const [state, setState] = useState<ContactState | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<Tab>("change");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(STEP);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    setMain(lineAllowed());
    setClients(customersNow());
    setKnown(Object.values(loadClientStore()));
    setState(loadContactState());
  }, []);
  const read = useCallback(async () => {
    const a = lineAllowed() ? await askContacts({ do: "status" }) : null;
    setGranted(a ? a.granted === true : null);
    if (a?.granted) setContacts(await readContacts());
    setReady(true);
  }, []);

  useEffect(() => {
    load();
    setOff(new Set(Object.entries(loadContactState()?.done ?? {}).filter(([, d]) => d.skip).map(([id]) => id)));
    void read();
    // back from Android's question, or from his contacts
    const back = () => document.visibilityState === "visible" && (load(), void read());
    document.addEventListener("visibilitychange", back);
    window.addEventListener(DATA_RELOAD_EVENT, load);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener(DATA_RELOAD_EVENT, load);
    };
  }, [load, read]);

  const numbers = useMemo(() => {
    const now = loadClientNumbers();
    if (!contacts) return now;
    const { wanted, held } = numbersHeNamed(clients, contacts);
    return giveNumbers(now, clients, new Date().toISOString(), wanted, held);
  }, [clients, contacts]);
  const plan = useMemo(() => contactPlan(clients, contacts ?? [], numbers, known), [clients, contacts, numbers, known]);
  const wantedRow = useCallback(
    (words: (string | undefined)[], n?: number) => {
      const q = normalizeSearchText(query);
      return !q || (n !== undefined && codeQuery(query) === n) || normalizeSearchText(words.filter(Boolean).join(" ")).includes(q);
    },
    [query],
  );
  const open = contacts ? plan.rows.filter((r) => r.kind !== "same") : [];
  const same = contacts ? plan.rows.filter((r) => r.kind === "same") : [];
  const loose = plan.noPhone.length + plan.shared.length + plan.strangers.length;
  const ticked = open.filter((r) => !off.has(r.id));
  const rows = (tab === "done" ? same : open).filter((r) => wantedRow([r.to, r.phone, ...r.contacts.map((c) => c.n)], r.n));
  const olds = Object.values(state?.done ?? {}).reduce((n, d) => n + (d.was?.length ?? 0), 0);

  async function approve() {
    const names = ticked.filter((r) => r.kind === "rename").length;
    const fresh = ticked.filter((r) => r.kind === "add").length;
    const words = [names ? `يتغيّر اسم ${names} جهة` : "", fresh ? `تُضاف ${fresh} جهة جديدة` : ""].filter(Boolean).join("، و");
    if (!window.confirm(`${words || "يُثبَّت رقم كل زبون"}.\nتتغيّر أيضًا في كل هاتف يستعمل نفس حساب Google.\nالأسماء القديمة محفوظة ويمكن إرجاعها.`)) return;
    setNote(null);
    setBusy("⏳ أكتب الأسماء…");
    saveClientNumbers(numbers);
    const failed = await approveContacts(plan.rows.filter((r) => !off.has(r.id)), plan.rows.filter((r) => off.has(r.id)), (n) => setBusy(`⏳ ${n}…`));
    load();
    await read();
    setBusy(null);
    setNote(failed.size ? `✅ انتهى، إلا ${failed.size} لم يقبلها الهاتف. بقيت في القائمة.` : "✅ انتهى. افتح واتساب، تظهر الأسماء الجديدة خلال لحظات.");
  }

  async function undo() {
    if (!window.confirm(`إرجاع ${olds} اسمًا قديمًا في جهات الاتصال؟\nالأرقام تبقى في STAR NET، والجهات التي أُضيفت تبقى.`)) return;
    setNote(null);
    setBusy("⏳ أرجع الأسماء…");
    const r = await bringNamesBack((n) => setBusy(`⏳ ${n}…`));
    load();
    await read();
    setBusy(null);
    setNote(r ? `↩️ رجع ${r.back} اسمًا.${r.failed ? ` ${r.failed} لم يقبلها الهاتف.` : ""}` : "لم أستطع قراءة جهات الاتصال.");
  }

  /** A contact named SL-KIT that is no customer becomes one, with the number it carries. */
  function addStranger(c: PhoneContact) {
    const name = plainName(c.n);
    const base = loadClientStore();
    const phone = c.p[0]!;
    const made = createClient(base, { name: name || phone, phone, ...(name ? {} : { noName: true }) });
    commitClientStore(base, made.store);
    const now = loadClientNumbers();
    const n = parseCode(c.n);
    if (numbersStarted(now)) saveClientNumbers(giveNumbers(now, [made.client], new Date().toISOString(), new Map(n ? [[made.client.id, n]] : [])));
    load();
  }

  const toggle = (id: string) =>
    setOff((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const pick = (next: Tab) => (setTab(next), setShown(STEP));

  return (
    <main className="home contacts-page">
      <div className="clients-title-row">
        <h1 className="section-title">📇 ربط جهات الاتصال</h1>
        <Link href="/clients" className="btn-icon" aria-label="رجوع إلى الزبائن">
          ←
        </Link>
      </div>
      <p className="settings-hint">
        لكل زبون رقم ثابت، ونفس الاسم هنا وفي واتساب: <bdi dir="ltr">SL-KIT 57</bdi> محمد.
      </p>

      {ready && !main && <p className="contacts-note">جهات الاتصال تتغيّر من هاتفك الرئيسي فقط. هنا ترى من هو غير مربوط.</p>}
      {ready && main && granted === null && <p className="contacts-note">افتح هذه الصفحة من هاتفك الرئيسي بعد تحديث التطبيق.</p>}
      {ready && main && granted === false && (
        <div className="contacts-note">
          <span>أحتاج إذن جهات الاتصال لأقرأ الأسماء. لا يتغيّر شيء قبل موافقتك.</span>
          <button type="button" className="dialog-primary" onClick={() => void askContacts({ do: "ask" })}>
            📇 اسمح بقراءة جهات الاتصال
          </button>
        </div>
      )}
      {note && (
        <p className="contacts-note" role="status">
          {note}
        </p>
      )}

      <div className="tool-chips" data-tour="contacts-tabs">
        {(
          [
            ["change", `للمراجعة ${open.length}`],
            ["done", `مربوط ${same.length}`],
            ["loose", `غير مربوط ${loose}`],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} className={`tool-chip${tab === id ? " tool-chip-on" : ""}`} onClick={() => pick(id)}>
            {label}
          </button>
        ))}
      </div>
      <input className="search-input" type="search" placeholder="🔍 ابحث بالاسم أو الهاتف أو الرقم" aria-label="بحث" value={query} onChange={(e) => (setQuery(e.target.value), setShown(STEP))} />

      {tab !== "loose" && (
        <>
          {tab === "change" && open.length > 0 && (
            <div className="contacts-all">
              <span>
                محدد <bdi dir="ltr">{ticked.length}</bdi> من <bdi dir="ltr">{open.length}</bdi>
              </span>
              <button type="button" className="text-action" onClick={() => setOff(ticked.length ? new Set(open.map((r) => r.id)) : new Set())}>
                {ticked.length ? "ألغِ التحديد" : "حدد الكل"}
              </button>
            </div>
          )}
          <ul className="contacts-list">
            {rows.slice(0, shown).map((r) => (
              <ContactRow key={r.id} row={r} on={tab === "done" ? null : !off.has(r.id)} onToggle={() => toggle(r.id)} />
            ))}
          </ul>
          {ready && rows.length === 0 && (
            <p className="empty-state">{query ? "لا توجد نتائج مطابقة." : !contacts ? "لم تُقرأ جهات الاتصال بعد." : tab === "done" ? "لا زبون مربوط بعد." : "✅ كل الزبائن مربوطون."}</p>
          )}
          {rows.length > shown && (
            <button type="button" className="dialog-secondary" onClick={() => setShown((n) => n + STEP * 2)}>
              أظهر المزيد ({rows.length - shown})
            </button>
          )}
        </>
      )}

      {tab === "loose" && (
        <div className="contacts-loose">
          <Loose title="بلا رقم هاتف" hint="اضغط الزبون وأضف رقمه." count={plan.noPhone.length}>
            {plan.noPhone.filter((c) => wantedRow([c.name], numbers[c.id]?.n)).map((c) => (
              <CustomerLink key={c.id} client={c} n={numbers[c.id]?.n} />
            ))}
          </Loose>
          <Loose title="رقم واحد عند زبونين" hint="جهة واحدة لا تحمل اسمين. صحّح رقم أحدهما." count={plan.shared.length}>
            {plan.shared
              .filter((s) => wantedRow([s.phone, ...s.clients.map((c) => c.name)]))
              .map((s) => (
                <li key={s.clients.map((c) => c.id).join()} className="contacts-pair">
                  <bdi dir="ltr">{s.phone}</bdi>
                  <ul>
                    {s.clients.map((c) => (
                      <CustomerLink key={c.id} client={c} n={numbers[c.id]?.n} />
                    ))}
                  </ul>
                </li>
              ))}
          </Loose>
          <Loose title="جهات SL-KIT ليست زبائن" hint="أضف من هو زبون. والباقي اتركه كما هو." count={plan.strangers.length}>
            {plan.strangers.filter((c) => wantedRow([c.n, ...c.p])).map((c) => (
              <li key={c.c} className="contacts-stranger">
                <span>
                  <strong dir="auto">{c.n}</strong>
                  <bdi dir="ltr">{c.p[0]}</bdi>
                </span>
                <button type="button" className="btn-icon" onClick={() => addStranger(c)}>
                  ➕ زبون
                </button>
              </li>
            ))}
          </Loose>
          {ready && loose === 0 && <p className="empty-state">✅ لا أحد خارج الربط.</p>}
        </div>
      )}

      {state && main && granted && (
        <section className="contacts-after">
          <label className="toggle-switch-row">
            <span>الاسمان معًا دائمًا</span>
            <button
              type="button"
              role="switch"
              aria-checked={state.on}
              aria-label="الاسمان معًا دائمًا"
              className={`toggle-switch${state.on ? " toggle-switch-on" : ""}`}
              onClick={() => setState(setContactsInStep(!state.on))}
            >
              <span className="toggle-switch-thumb" />
            </button>
          </label>
          <p className="settings-hint">تغيّر اسم زبون أو رقمه هنا فتتغيّر جهته، والزبون الجديد يُحفظ في جهاتك وحده.</p>
          {olds > 0 && (
            <button type="button" className="dialog-secondary" disabled={Boolean(busy)} onClick={() => void undo()}>
              ↩️ أرجع الأسماء القديمة ({olds})
            </button>
          )}
        </section>
      )}

      {main && contacts && tab === "change" && (ticked.length > 0 || !numbersStarted(loadClientNumbers())) && (
        <div className="contacts-foot">
          <button type="button" className="dialog-primary" data-tour="contacts-approve" disabled={Boolean(busy)} onClick={() => void approve()}>
            {busy ?? (ticked.length ? `✅ موافق على ${ticked.length}` : "✅ أعطِ كل زبون رقمه")}
          </button>
        </div>
      )}
    </main>
  );
}

function ContactRow({ row, on, onToggle }: { row: PlanRow; on: boolean | null; onToggle: () => void }) {
  const name = (
    <span className="contacts-names">
      <strong>
        <bdi className="party-code" dir="ltr">
          {codeOf(row.n)}
        </bdi>{" "}
        {row.to.slice(codeOf(row.n).length).trim()}
      </strong>
      {on !== null && (
        <small>
          {row.kind === "add" ? (
            <b className="contacts-new">جهة جديدة</b>
          ) : (
            <>
              كان: <bdi>{row.contacts.map((c) => c.n).filter((n) => n !== row.to).join("، ") || "بلا اسم"}</bdi>
            </>
          )}
          {row.takeName && <> · يأخذ الزبون هذا الاسم هنا أيضًا</>}
        </small>
      )}
      <small>
        <bdi dir="ltr">{row.phone}</bdi>
      </small>
    </span>
  );
  if (on === null) return <li className="contacts-row">{name}</li>;
  return (
    <li className={`contacts-row${on ? "" : " contacts-row-off"}`}>
      <label>
        <input type="checkbox" checked={on} onChange={onToggle} />
        {name}
      </label>
    </li>
  );
}

function CustomerLink({ client, n }: { client: Client; n?: number }) {
  return (
    <li>
      <Link href={`/clients?q=${encodeURIComponent(client.name)}`}>{client.noName ? <bdi dir="ltr">{client.name}</bdi> : numberedName(client, n)}</Link>
    </li>
  );
}

function Loose({ title, hint, count, children }: { title: string; hint: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="contacts-group" open={count <= 12}>
      <summary>
        {title} <bdi dir="ltr">{count}</bdi>
      </summary>
      <p className="settings-hint">{hint}</p>
      <ul>{children}</ul>
    </details>
  );
}
