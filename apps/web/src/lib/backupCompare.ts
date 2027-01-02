/**
 * 🧾 «قارن بنسخة احتياطية» (his Dec 12 2026 ask, after two charges vanished: «أخاف أن تكون مزامنة الفريق بعد 429 غيّرت
 * أو حذفت بيانات أخرى»). He picks an older backup file; every business record that was in it and is gone now, or whose
 * amount / state changed, is listed - devices, customers, device operations and their D, reps and their operations, the
 * cash, invoices, balances - with who changed it and when when this phone knows (team link log, its marks, the deleted
 * list). «↩️ أرجعه» puts back ONE record as it was in the backup, after he confirms; the backup is never restored as a
 * whole and nothing is removed. Pure: storage texts in, lines / a new storage text out.
 */

import { flattenKey, unflattenKey, type FlatKey, type Shape } from "./deviceSync";
import type { DeletedOp } from "./deletedOps";
import { formatAmount } from "./formatAmount";
import { LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "./ledgerStore";
import type { Origin, TeamActivity } from "./teamActivity";

const SEP = "\u001f";

export type CompareStore = "devices" | "clients" | "ledger" | "reps" | "settlements" | "cash" | "invoices" | "adjustments";

interface StoreDef {
  id: CompareStore;
  key: string;
  shape: Shape;
  label: string;
  /** The fields whose change is worth a line (a device's balance read changes every sync - not listed). */
  watch: string[];
}

export const COMPARE_STORES: StoreDef[] = [
  { id: "devices", key: "starnet_demo_accounts_v1", shape: "array", label: "📡 الأجهزة", watch: ["name", "clientId", "representativeId", "deletedAt", "archivedAt"] },
  { id: "clients", key: "starnet_clients_v1", shape: "map", label: "👤 الزبائن", watch: ["name", "phone", "repSegments", "deletedAt"] },
  { id: "ledger", key: "starnet_customer_ledger_v1", shape: "map2", label: "💵 عمليات الأجهزة", watch: ["kind", "amount", "currency", "date", "representativeId", "heldByRepId", "starlinkCost.status", "starlinkCost.amount", "starlinkCost.currencyCode", "starlinkCost.awaitingBill", "starlinkCost.paidAt"] },
  { id: "reps", key: "starnet_representatives_v1", shape: "map", label: "🤝 المندوبون", watch: ["name", "commissionPercent", "resetFrom", "deletedAt"] },
  { id: "settlements", key: "starnet_rep_settlements_v1", shape: "array", label: "🤝 عمليات المندوبين", watch: ["kind", "amount", "currencyCode", "date", "representativeId"] },
  { id: "cash", key: "starnet_cash_entries_v1", shape: "array", label: "💵 الكاش", watch: ["kind", "amount", "currencyCode", "date"] },
  { id: "invoices", key: "starnet_store_invoices_v1", shape: "array", label: "🧾 الفواتير", watch: ["kind", "discount", "paidAmount", "currencyCode", "date", "representativeId", "paidTo", "refund", "warehouseId"] },
  { id: "adjustments", key: "starnet_party_adjustments_v1", shape: "array", label: "⚖️ الأرصدة", watch: ["kind", "amount", "currencyCode", "date"] },
];

export interface FieldChange {
  field: string;
  was: string;
  now: string;
}

export interface CompareRow {
  store: CompareStore;
  /** The record's id in its store (a device operation: «device␟entry»). */
  rid: string;
  kind: "gone" | "changed";
  label: string;
  /** The device's / rep's name the record belongs to, when known. */
  owner?: string;
  date?: string;
  changes: FieldChange[];
  /** Who / when, when this phone knows. */
  who?: string;
  /** The backup's version (canonical JSON) - what «أرجعه» writes back. */
  old: string;
  /** Gone because it was deleted on THIS phone (its deleted list has it) - «➕ أضف كل ما ينقصني» leaves it. */
  deletedHere?: boolean;
}

export interface CompareInput {
  backup: Record<string, string>;
  current: Record<string, string>;
  activity: TeamActivity[];
  origins: Record<string, Origin>;
  deleted: DeletedOp[];
}

type Rec = Record<string, unknown>;

function parse(v: string | undefined): Rec | null {
  if (!v) return null;
  try {
    const x = JSON.parse(v) as unknown;
    return x && typeof x === "object" && !Array.isArray(x) ? (x as Rec) : null;
  } catch {
    return null;
  }
}

function pick(rec: Rec | null, path: string): unknown {
  let v: unknown = rec;
  for (const part of path.split(".")) v = v && typeof v === "object" ? (v as Rec)[part] : undefined;
  return v;
}

function show(v: unknown): string {
  if (v === undefined || v === null || v === "") return "-";
  if (typeof v === "number") return formatAmount(v);
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

function money(rec: Rec, amountKey = "amount"): string {
  const amount = Number(rec[amountKey]);
  const code = String(rec.currency ?? rec.currencyCode ?? "");
  if (!Number.isFinite(amount)) return "";
  return `${formatAmount(amount)} ${LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code}`.trim();
}

const FIELD_WORDS: Record<string, string> = {
  name: "الاسم",
  clientId: "الزبون",
  representativeId: "المندوب",
  deletedAt: "حُذف",
  archivedAt: "أُرشف",
  phone: "الهاتف",
  repSegments: "عند أي مندوب",
  kind: "النوع",
  amount: "المبلغ",
  total: "المبلغ",
  paidAmount: "المدفوع",
  discount: "الخصم",
  paidTo: "عند من النقود",
  refund: "أُعيد نقدًا",
  warehouseId: "المخزن",
  lines: "الأصناف",
  currency: "العملة",
  currencyCode: "العملة",
  date: "التاريخ",
  status: "الحالة",
  heldByRepId: "بيد المندوب",
  commissionPercent: "النسبة",
  resetFrom: "التصفير",
  "starlinkCost.status": "حالة D",
  "starlinkCost.amount": "مبلغ D",
  "starlinkCost.currencyCode": "عملة D",
  "starlinkCost.awaitingBill": "D ينتظر الفاتورة",
  "starlinkCost.paidAt": "D دُفع في",
};

function fieldWord(f: string): string {
  return FIELD_WORDS[f] ?? f;
}

function when(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Every record of the backup that is gone now or changed in a watched field, newest date first. */
export function compareWithBackup(input: CompareInput): CompareRow[] {
  const rows: CompareRow[] = [];
  const flat = (raw: string | undefined, def: StoreDef): FlatKey => (raw ? flattenKey(raw, def.shape) : { shape: def.shape, records: {}, order: [] });
  const curDevices = flat(input.current[COMPARE_STORES[0]!.key], COMPARE_STORES[0]!);
  const oldDevices = flat(input.backup[COMPARE_STORES[0]!.key], COMPARE_STORES[0]!);
  const deviceName = (id: string) => String(parse(curDevices.records[id])?.name ?? parse(oldDevices.records[id])?.name ?? id);
  const repsDef = COMPARE_STORES.find((d) => d.id === "reps")!;
  const curReps = flat(input.current[repsDef.key], repsDef);
  const oldReps = flat(input.backup[repsDef.key], repsDef);
  const repName = (id: unknown) => (typeof id === "string" && id ? String(parse(curReps.records[id])?.name ?? parse(oldReps.records[id])?.name ?? id) : "");
  const clientsDef = COMPARE_STORES.find((d) => d.id === "clients")!;
  const curClients = flat(input.current[clientsDef.key], clientsDef);
  const oldClients = flat(input.backup[clientsDef.key], clientsDef);
  const clientName = (id: unknown) => (typeof id === "string" && id ? String(parse(curClients.records[id])?.name ?? parse(oldClients.records[id])?.name ?? id) : "");
  // who: the team log (newest first), then the record's mark, then this phone's deleted list
  const lastActivity = new Map<string, TeamActivity>();
  for (const a of input.activity) if (!lastActivity.has(`${a.k}|${a.r}`)) lastActivity.set(`${a.k}|${a.r}`, a);
  const deletedAt = new Map<string, string>();
  for (const d of input.deleted) deletedAt.set(String(d.record.id), d.at);

  // a field's value in his words
  const shown = (f: string, v: unknown): string => {
    if (v === undefined || v === null || v === "") return "-";
    if (f === "starlinkCost.status") return v === "settled" ? "مدفوع" : v === "pending" ? "لم يُدفع" : String(v);
    if (f === "starlinkCost.awaitingBill") return `⏳ منذ ${when((v as { since?: string }).since)}`;
    if (f === "deletedAt" || f === "archivedAt") return when(String(v));
    if (f === "repSegments" && Array.isArray(v)) return v.map((seg: { repId?: string; from?: string }) => `${repName(seg.repId) || "نحن"} ${when(seg.from).slice(0, 10)}`).join(" ← ");
    if (f === "resetFrom" && typeof v === "object") return when((v as { at?: string }).at) || show(v);
    return show(v);
  };

  for (const def of COMPARE_STORES) {
    const old = def.id === "devices" ? oldDevices : def.id === "reps" ? oldReps : def.id === "clients" ? oldClients : flat(input.backup[def.key], def);
    if (!old.order.length) continue;
    const cur = def.id === "devices" ? curDevices : def.id === "reps" ? curReps : def.id === "clients" ? curClients : flat(input.current[def.key], def);
    for (const rid of old.order) {
      if (rid.endsWith(SEP)) continue; // an emptied device list
      const was = old.records[rid]!;
      const now = cur.records[rid];
      if (now === was) continue;
      const a = parse(was);
      if (!a) continue;
      const b = parse(now);
      const changes: FieldChange[] = [];
      if (b) {
        for (const f of def.watch) {
          const x = shown(f, pick(a, f));
          const y = shown(f, pick(b, f));
          if (x !== y) changes.push({ field: fieldWord(f), was: f === "clientId" ? clientName(pick(a, f)) || x : f.endsWith("representativeId") || f === "heldByRepId" ? repName(pick(a, f)) || x : x, now: f === "clientId" ? clientName(pick(b, f)) || y : f.endsWith("representativeId") || f === "heldByRepId" ? repName(pick(b, f)) || y : y });
        }
        if (!changes.length) continue;
      }
      const act = lastActivity.get(`${def.key}|${rid}`);
      const mark = input.origins[`${def.key}|${rid}`];
      const recId = def.id === "ledger" ? rid.split(SEP)[1]! : rid;
      const who = act
        ? `${act.by} ${act.kind === "del" ? "حذفه" : act.kind === "edit" ? "عدّله" : "أضافه"} ${when(act.at)}`
        : !b && deletedAt.has(recId)
          ? `حُذف على هذا الهاتف ${when(deletedAt.get(recId))}`
          : mark
            ? `آخر تغيير من ${mark.by} ${when(mark.at)}`
            : undefined;
      let label: string;
      let owner: string | undefined;
      if (def.id === "ledger") {
        owner = deviceName(rid.split(SEP)[0]!);
        label = `${a.kind === "credit" ? "له" : "عليه"} ${money(a)}${a.note ? ` · ${String(a.note)}` : ""}`;
      } else if (def.id === "devices" || def.id === "clients" || def.id === "reps") {
        label = String(a.name ?? rid);
      } else if (def.id === "settlements") {
        owner = repName(a.representativeId);
        label = `${money(a)}${a.kind ? ` · ${String(a.kind)}` : ""}${a.note ? ` · ${String(a.note)}` : ""}`;
      } else if (def.id === "invoices") {
        label = `فاتورة${a.number ? ` #${String(a.number)}` : ""} · مدفوع ${money(a, "paidAmount")}`;
      } else {
        label = `${money(a)}${a.note ? ` · ${String(a.note)}` : ""}`;
      }
      rows.push({ store: def.id, rid, kind: b ? "changed" : "gone", label, owner, date: typeof a.date === "string" ? a.date : undefined, changes, who, old: was, deletedHere: !b && deletedAt.has(recId) ? true : undefined });
    }
  }
  return rows.sort((x, y) => ((y.date ?? "") < (x.date ?? "") ? -1 : (y.date ?? "") > (x.date ?? "") ? 1 : 0));
}

/** «↩️ أرجعه»: the store's text with this one record back as it was in the backup (added at its place in the backup's
 * order when it is gone, replaced when it changed). Every other record stays as it is. */
export function restoreRecord(currentRaw: string | null, store: CompareStore, rid: string, oldJson: string): string {
  const def = COMPARE_STORES.find((d) => d.id === store)!;
  const flat = currentRaw ? flattenKey(currentRaw, def.shape) : { shape: def.shape, records: {}, order: [] };
  if (flat.shape !== def.shape) throw new Error("شكل البيانات الحالية غير متوقع - لم يتغير شيء");
  const records = { ...flat.records, [rid]: oldJson };
  const order = flat.order.includes(rid) ? flat.order : [...flat.order, rid];
  // a device that had no operations left: its «emptied» mark goes once it has one again
  if (def.shape === "map2") {
    const empty = `${rid.split(SEP)[0]}${SEP}`;
    delete records[empty];
  }
  return unflattenKey({ shape: def.shape, records, order: order.filter((r) => r in records) })!;
}

/**
 * ➕ «أضف كل ما ينقصني» (his Dec 12 2026 - YOUBE's backup into YAHYA 1): every record of the file that is not here is
 * added, nothing is removed or replaced. Records that were deleted on this phone (its deleted list) are left out
 * and counted; records present on both sides but different stay as lines to choose one by one.
 */
export function addMissing(current: Record<string, string | null>, rows: CompareRow[]): { writes: Record<string, string>; added: number; skippedDeleted: number; failed: number } {
  const writes: Record<string, string> = {};
  let added = 0;
  let skippedDeleted = 0;
  let failed = 0;
  for (const row of rows) {
    if (row.kind !== "gone") continue;
    if (row.deletedHere) {
      skippedDeleted += 1;
      continue;
    }
    const def = COMPARE_STORES.find((d) => d.id === row.store)!;
    try {
      writes[def.key] = restoreRecord(writes[def.key] ?? current[def.key] ?? null, row.store, row.rid, row.old);
      added += 1;
    } catch {
      failed += 1;
    }
  }
  return { writes, added, skippedDeleted, failed };
}
