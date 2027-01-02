/**
 * 📂 «كلاص» reads ALL of his business data (his Dec 29 2026 «أريد نموذجًا يفهم كل شيء، لا شيئًا مرسومًا»): every
 * `starnet_<name>_v1` store on the phone (the backed-up business data - devices' money, customers, reps, cash, invoices,
 * store, suppliers, reminders, promises…), searched and trimmed. Never the `starnet.` settings (keys, tokens, PIN) and
 * never a field that looks secret (password, token, cookie, session, OTP…) - those are blanked before anything leaves.
 * Pure (the storage is passed in) and unit-tested.
 */

import type { AssistantTool } from "./claudeClient";
import { foldSearch } from "./chatList";

export const MAX_DATA_CHARS = 14000;
const SECRET_FIELD = /(pass(word|code)?|pwd|token|secret|cookie|session|otp|api.?key|private|pin$|^pin|cvv|cvc|card.?number|iban)/i;
const SECRET_VALUE = /(sk-ant-[\w-]+|\b\d{8,10}:[\w-]{30,}\b|\beyJ[\w-]{20,}\.[\w-]{10,}\.[\w-]{10,})/g;
const BUSINESS_KEY = /^starnet_[a-z0-9_]+_v\d+$/;
/** Stores that are not business data (caches, logs of the app itself, pictures). */
const SKIP_KEY = /(cache|seen|shots|image|photo|picture|thumb|backup|snapshot|migration|cursor|password|token|secret|cookie|session|klas_)/;

export interface DataStorage {
  keys(): string[];
  get(key: string): string | null;
}

export function windowStorage(): DataStorage {
  return {
    keys: () => {
      const out: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k) out.push(k);
      }
      return out;
    },
    get: (k) => window.localStorage.getItem(k),
  };
}

/** The business stores he has, with how many records each holds. */
export function dataStores(storage: DataStorage): { key: string; name: string; count: number }[] {
  return storage
    .keys()
    .filter((k) => BUSINESS_KEY.test(k) && !SKIP_KEY.test(k))
    .sort()
    .map((key) => {
      let count = 0;
      try {
        const v: unknown = JSON.parse(storage.get(key) ?? "null");
        count = Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0;
      } catch {
        count = 0;
      }
      return { key, name: key.replace(/^starnet_/, "").replace(/_v\d+$/, ""), count };
    });
}

/** A copy with every secret-looking field blanked and secret-looking text masked. */
export function withoutSecrets(value: unknown, depth = 0): unknown {
  if (depth > 12) return null;
  if (typeof value === "string") return value.replace(SECRET_VALUE, "•••");
  if (Array.isArray(value)) return value.map((v) => withoutSecrets(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([k]) => !SECRET_FIELD.test(k))
        .map(([k, v]) => [k, withoutSecrets(v, depth + 1)]),
    );
  }
  return value;
}

/** One store's records whose text contains every word of `search` (folded), newest last, trimmed to fit. */
export function readStore(storage: DataStorage, store: string, search = "", limit = 60): string {
  const key = BUSINESS_KEY.test(store) ? store : `starnet_${store.replace(/^starnet_/, "").replace(/_v\d+$/, "")}_v1`;
  if (!BUSINESS_KEY.test(key) || SKIP_KEY.test(key)) return "هذا المخزن غير متاح.";
  const raw = storage.get(key);
  if (!raw) return `لا يوجد مخزن «${store}». المخازن: ${dataStores(storage).map((s) => s.name).join("، ")}`;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return "تعذّر قراءة هذا المخزن.";
  }
  const words = foldSearch(search).split(/\s+/).filter(Boolean);
  const fits = (v: unknown) => {
    if (words.length === 0) return true;
    const text = foldSearch(JSON.stringify(v));
    return words.every((w) => text.includes(w));
  };
  // a list, a map of records, or a map of lists (the ledger: device → operations)
  let rows: unknown[];
  if (Array.isArray(value)) rows = value.filter(fits);
  else if (value && typeof value === "object") {
    rows = Object.entries(value as Record<string, unknown>).flatMap(([id, v]) =>
      Array.isArray(v) ? (fits(v) || words.length === 0 ? [{ id, records: words.length === 0 ? v : v.filter(fits).length > 0 ? v.filter(fits) : v }] : []) : fits({ id, v }) ? [{ id, ...(v && typeof v === "object" ? (v as object) : { value: v }) }] : [],
    );
  } else rows = [value];
  const total = rows.length;
  const shown = rows.slice(-Math.max(1, Math.min(limit, 200)));
  let text = JSON.stringify(withoutSecrets(shown));
  if (text.length > MAX_DATA_CHARS) text = `${text.slice(0, MAX_DATA_CHARS)}… (مقطوع - ضيّق البحث)`;
  return `${key}: ${total} سجل${total > shown.length ? ` (آخر ${shown.length})` : ""}\n${text}`;
}

export function klasDataTool(storage: () => DataStorage = windowStorage): AssistantTool {
  return {
    name: "read_data",
    description:
      "Reads ANY of his business data on the phone, raw (JSON). Call with no store to list the stores and their sizes; then with store (its name, e.g. ledger, clients, cash, invoices, representatives, reminders, promises, suppliers, goods...) and optional search words (a name, a phone, an amount, a date) to get the matching records. Money in the ledger: kind charge/payment per device id; balances are per currency, never mixed. Use it whenever the ready tools don't answer.",
    schema: { type: "object", properties: { store: { type: "string" }, search: { type: "string" }, limit: { type: "number" } } },
    run: (input) => {
      const s = storage();
      const store = typeof input.store === "string" ? input.store.trim() : "";
      if (!store) return dataStores(s).map((d) => `${d.name}: ${d.count}`).join("\n") || "لا بيانات.";
      return readStore(s, store, typeof input.search === "string" ? input.search : "", typeof input.limit === "number" ? input.limit : 60);
    },
  };
}
