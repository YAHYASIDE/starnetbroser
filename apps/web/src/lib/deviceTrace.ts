/**
 * 🔎 «سجل الجهاز» (his Dec 12 2026 report: two charges on a rep's customer's devices left the rep's account, one left
 * the device too, and their D turned «سُدّد» by itself - «من حذف أو غيّر، من أي جهاز، ومتى»). Read only: everything
 * this phone knows about one device, as one text he copies and sends - its record and customer, every operation with
 * its D (status, when paid, how), who changed what over the team link and when, deletions, conflicts (with the version
 * that lost), customer moves, and the link's last message. Nothing is changed. Pure.
 */

import type { ClientMove } from "./clientMoves";
import type { DeletedOp } from "./deletedOps";
import type { SyncConflict } from "./deviceSync";
import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";
import type { Origin, TeamActivity } from "./teamActivity";

const SEP = "\u001f";
const LEDGER = "starnet_customer_ledger_v1";
const DEVICES = "starnet_demo_accounts_v1";

export interface TraceDevice {
  id: string;
  name?: string;
  clientId?: string | null;
  representativeId?: string | null;
  deletedAt?: string | null;
  starlinkAccountEmail?: string | null;
  expectedEmail?: string | null;
  lastSuccessfulScanAt?: string | null;
}

export interface TraceInput {
  accountId: string;
  devices: TraceDevice[];
  ledger: LedgerByAccount;
  clients: Record<string, { id: string; name?: string; repSegments?: { repId?: string; from: string; carry?: boolean }[] }>;
  reps: Record<string, { name?: string }>;
  deleted: DeletedOp[];
  conflicts: (SyncConflict & { seenAt?: string })[];
  activity: TeamActivity[];
  origins: Record<string, Origin>;
  moves: ClientMove[];
  link?: { lastAt?: string; lastMessage?: string; cloudMessage?: string; me?: string };
  now?: Date;
}

/** «2026-12-11 10:22» from an ISO time (the phone's local time). */
function when(iso: string | undefined | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function amount(n: number | undefined): string {
  return n === undefined || !Number.isFinite(n) ? "?" : String(Math.round(n * 100) / 100);
}

/** One operation, with its D and the marks that matter. */
export function entryLine(e: Partial<LedgerEntry> & { id?: string }, names: { rep: (id: string) => string }): string {
  const parts = [`${e.date ?? "?"} ${e.kind === "credit" ? "له" : "عليه"} ${amount(e.amount)} ${e.currency ?? ""}`.trim(), `id=${e.id ?? "?"}`, `سُجّلت ${when(e.createdAt)}`];
  const c = e.starlinkCost;
  if (c) {
    const d = [`D ${c.status ?? "?"}`];
    if (c.amount !== undefined) d.push(`${amount(c.amount)} ${c.currencyCode ?? ""}`.trim());
    if (c.awaitingBill) d.push(`⏳ ينتظر الفاتورة منذ ${when(c.awaitingBill.since)}`);
    if (c.paidAt) d.push(`دُفع ${c.paidAt}`);
    if (c.settledAt) d.push(`علّم مدفوعًا ${when(c.settledAt)}`);
    if (c.paidVia) d.push(`عبر ${c.paidVia}`);
    if (c.waived) d.push("أُزيل D");
    if (c.dropped) d.push("أُسقط D");
    if (c.unsettledAt) d.push(`أُرجع ${when(c.unsettledAt)}`);
    if (c.stillDueOk) d.push("✓ دفعته");
    parts.push(d.join(" "));
  }
  if (e.representativeId) parts.push(`حصة مندوب: ${names.rep(e.representativeId)}`);
  if (e.heldByRepId) parts.push(`بيد المندوب: ${names.rep(e.heldByRepId)}`);
  if (e.previousDebtId) parts.push("دين سابق");
  if (e.note) parts.push(`ملاحظة: ${e.note}`);
  return parts.join(" · ");
}

function parseEntry(v: string | null | undefined): (Partial<LedgerEntry> & { id?: string }) | null {
  if (!v) return null;
  try {
    const x = JSON.parse(v) as unknown;
    return x && typeof x === "object" && !Array.isArray(x) ? (x as Partial<LedgerEntry>) : null;
  } catch {
    return null;
  }
}

function lower(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

/** The whole report for one device, as plain text (newest first inside each part). */
export function buildDeviceTrace(input: TraceInput): string {
  const { accountId } = input;
  const device = input.devices.find((d) => d.id === accountId);
  const rep = (id: string) => input.reps[id]?.name || id;
  const client = (id: string | null | undefined) => (id ? input.clients[id]?.name || id : "-");
  const names = { rep };
  const out: string[] = [];
  const now = input.now ?? new Date();
  out.push(`🔎 سجل الجهاز - ${when(now.toISOString())}${input.link?.me ? ` - هاتف ${input.link.me}` : ""}`);

  // 1. the device and its customer
  out.push("", "📡 الجهاز");
  if (!device) out.push(`غير موجود في هذا الهاتف (id=${accountId})`);
  else {
    out.push(`${device.name ?? ""} · id=${device.id}`);
    const email = device.starlinkAccountEmail || device.expectedEmail;
    if (email) out.push(`البريد: ${email}`);
    out.push(`الزبون: ${client(device.clientId)} · مندوب الجهاز: ${device.representativeId ? rep(device.representativeId) : "-"}${device.deletedAt ? ` · 🗑️ محذوف ${when(device.deletedAt)}` : ""}`);
    out.push(`آخر قراءة ستارلينك: ${when(device.lastSuccessfulScanAt)}`);
    const o = input.origins[`${DEVICES}|${accountId}`];
    if (o) out.push(`🔗 آخر تغيير من الفريق على الجهاز: ${o.by} ${when(o.at)}`);
    const segs = device.clientId ? input.clients[device.clientId]?.repSegments ?? [] : [];
    for (const s of segs) out.push(`  الزبون عند: ${s.repId ? rep(s.repId) : "نحن"} منذ ${when(s.from)}${s.carry ? " (نقل رصيده)" : ""}`);
  }

  // 2. its operations now
  const entries = [...(input.ledger[accountId] ?? [])].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  out.push("", `💵 العمليات الآن (${entries.length})`);
  for (const e of entries) {
    const o = input.origins[`${LEDGER}|${accountId}${SEP}${e.id}`];
    out.push(`• ${entryLine(e, names)}${o ? ` · 🔗 ${o.by} ${when(o.at)}` : ""}`);
  }

  // 3. deleted here (logged by a save on this phone, or arrived in the deleted list from another)
  const deleted = input.deleted.filter((d) => d.store === "ledger" && d.accountId === accountId).sort((a, b) => (a.at < b.at ? 1 : -1));
  out.push("", `🗑️ المحذوفات المسجّلة (${deleted.length})`);
  for (const d of deleted) if (d.store === "ledger") out.push(`• حُذفت ${when(d.at)}: ${entryLine(d.record, names)}`);

  // 4. what came from the team for this device
  const mine = (r: string) => r === accountId || r.startsWith(`${accountId}${SEP}`);
  const activity = input.activity.filter((a) => (a.k === LEDGER || a.k === DEVICES) && mine(a.r));
  out.push("", `👥 ما وصل من الفريق (${activity.length})`);
  const kindWord = { add: "أضاف", edit: "عدّل", del: "حذف" } as const;
  for (const a of activity) {
    const entryId = a.k === LEDGER ? a.r.split(SEP)[1] : "";
    out.push(`• ${when(a.at)} ${a.by} ${kindWord[a.kind]} ${a.label}${entryId ? ` id=${entryId}` : " (الجهاز)"}`);
  }

  // 5. conflicts: the same record changed on two phones - the version that lost
  const conflicts = input.conflicts.filter((c) => (c.k === LEDGER || c.k === DEVICES) && mine(c.r));
  out.push("", `⚔️ التعارضات (${conflicts.length})`);
  for (const c of conflicts) {
    const lost = c.k === LEDGER ? parseEntry(c.lost) : null;
    const what = c.lost === null ? "حذف" : lost ? entryLine(lost, names) : "نسخة الجهاز";
    out.push(`• ${when(c.at)} ${c.stale ? "لم تُطبَّق نسخة أقدم من هاتف آخر" : `بقيت نسخة ${c.kept === "local" ? "هذا الهاتف" : "الهاتف الآخر"}`} · ${c.stale ? "النسخة المرفوضة" : "الخاسرة"}: ${what}`);
  }

  // 6. customer moves of the device or its operations
  const moves = input.moves.filter((m) => m.accountId === accountId).sort((a, b) => (a.at < b.at ? 1 : -1));
  out.push("", `🔀 نقل بين الزبائن (${moves.length})`);
  for (const m of moves) out.push(`• ${when(m.at)} من ${client(m.from)} إلى ${client(m.to)}${m.entryId ? ` - عملية واحدة id=${m.entryId}` : " - الجهاز"}`);

  // 7. the same email on another device (an operation recorded or moved there)
  const email = lower(device?.starlinkAccountEmail || device?.expectedEmail);
  if (email) {
    const elsewhere: string[] = [];
    for (const [id, list] of Object.entries(input.ledger)) {
      if (id === accountId) continue;
      for (const e of list ?? []) if (lower(e.email) === email) elsewhere.push(`• على جهاز ${input.devices.find((d) => d.id === id)?.name ?? id}: ${entryLine(e, names)}`);
    }
    out.push("", `📧 عمليات ببريد هذا الجهاز على أجهزة أخرى (${elsewhere.length})`, ...elsewhere);
  }

  // 8. the link
  if (input.link) {
    out.push("", "🔗 الربط");
    out.push(`آخر جولة: ${when(input.link.lastAt)} · ${input.link.lastMessage ?? "-"}${input.link.cloudMessage ? ` · ${input.link.cloudMessage}` : ""}`);
  }
  return out.join("\n");
}
