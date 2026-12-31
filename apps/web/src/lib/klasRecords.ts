/**
 * ✏️ «كلاص» adds and edits his customers and devices (his Dec 30 2026 «يمكنه إنشاء وتعديل أي شيء أريده»), each change with «↩️ تراجع». The devices'
 * passwords are his choice too («ومعها كلمات سر الأجهزة»): it reads them with device_logins and writes them with edit_device - but no password it
 * saw is ever written down again: not in «ما فعله كلاص», the kept conversation or its memory (lib/klasSeen.ts).
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import type { AssistantTool } from "./claudeClient";
import { commitClientStore, createClient, loadClientStore, updateClient, type Client } from "./clientStore";
import { commitDemoAccounts, loadDemoAccounts } from "./demoAccountStore";
import { fuzzyMatches, matches } from "./homeInsights";
import { keepSecretBefore, logKlasAction } from "./klasLog";
import { noteSeen } from "./klasSeen";
import type { KlasEffects } from "./klasTools";
import { markDeviceTouched } from "./recentDevices";
import { isDemoMode } from "./settingsStore";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const digits = (s: string | undefined) => (s ?? "").replace(/\D/g, "");

const DEVICE_FIELDS = {
  name: { field: "name", label: "الاسم" },
  email: { field: "expectedEmail", label: "الإيميل" },
  starlink_password: { field: "starlinkPassword", label: "كلمة سر ستارلينك", secret: true },
  wifi_password: { field: "wifiPassword", label: "كود الواي فاي", secret: true },
  email_password: { field: "expectedEmailPassword", label: "كود الإيميل", secret: true },
} as const;

function pick<T>(query: string, list: T[], fields: (t: T) => (string | undefined)[], idOf: (t: T) => string): T[] {
  const byId = list.filter((t) => idOf(t) === query);
  if (byId.length > 0) return byId;
  const same = list.filter((t) => fields(t).some((f) => f?.trim().toLowerCase() === query.toLowerCase()));
  if (same.length > 0) return same;
  const exact = list.filter((t) => matches(query, ...fields(t)));
  return exact.length > 0 ? exact : list.filter((t) => fuzzyMatches(query, ...fields(t)));
}

export const live = () => loadDemoAccounts([]).filter((a) => !a.deletedAt);
export const devicesOf = (who: string) => pick(who, live(), (d) => [d.name, d.expectedEmail, d.starlinkAccountEmail, d.kitNumber], (d) => d.id);
export const clientsOf = (who: string) => pick(who, Object.values(loadClientStore()), (c) => [c.name, c.phone], (c) => c.id);
export const several = (who: string, names: string[]) => `«${who}» يطابق ${names.length} - أيهم يقصد؟ اسأله.\n${names.slice(0, 12).map((n) => `- ${n}`).join("\n")}`;

/** Two numbers of one person: the country's digits may be missing from one of them. */
const samePhone = (a: string | undefined, b: string | undefined) => {
  const [x, y] = [digits(a), digits(b)];
  return x.length >= 8 && y.length >= 8 && (x.endsWith(y) || y.endsWith(x));
};

export function klasRecordTools(effects: KlasEffects): AssistantTool[] {
  return [
    {
      name: "add_customer",
      description: "Adds a new customer. name and phone (either may be missing when unknown, not both). If one with this number or name exists it says so and adds nothing.",
      schema: { type: "object", properties: { name: { type: "string" }, phone: { type: "string" } } },
      run: (input) => {
        const name = str(input.name);
        const phone = str(input.phone);
        if (!name && !digits(phone)) return "ناقص: الاسم أو الرقم.";
        const base = loadClientStore();
        const same = Object.values(base).find((c) => samePhone(c.phone, phone) || (name && c.name.trim() === name));
        if (same) return `موجود من قبل: «${same.name}»${same.phone ? ` (${same.phone})` : ""}. لم أضف شيئًا.`;
        const made = createClient(base, { name: name || phone, phone: phone || undefined, ...(name ? {} : { noName: true }) });
        commitClientStore(base, made.store);
        effects.changed = true;
        const text = `👤 زبون جديد «${made.client.name}»${phone && name ? ` (${phone})` : ""}`;
        logKlasAction({ text, undo: { kind: "client-new", id: made.client.id } });
        return `تم: ${text}.`;
      },
    },
    {
      name: "edit_customer",
      description: "Changes a customer's name or phone. who = his name or number now; name / phone = the new ones (only what changes).",
      schema: { type: "object", properties: { who: { type: "string" }, name: { type: "string" }, phone: { type: "string" } }, required: ["who"] },
      run: (input) => {
        const who = str(input.who);
        const name = str(input.name);
        const phone = str(input.phone);
        if (!who || (!name && !phone)) return "ناقص: من هو، وما الجديد (الاسم أو الرقم).";
        const found = clientsOf(who);
        if (found.length === 0) return `لم أجد زبونًا باسم «${who}».`;
        if (found.length > 1) return several(who, found.map((c) => `${c.name}${c.phone ? ` (${c.phone})` : ""}`));
        const c = found[0]!;
        const taken = phone ? Object.values(loadClientStore()).find((o) => o.id !== c.id && samePhone(o.phone, phone)) : undefined;
        if (taken) return `هذا الرقم عند زبون آخر: «${taken.name}». لم أغيّر شيئًا.`;
        const before: Partial<Client> = { name: c.name, phone: c.phone };
        const base = loadClientStore();
        commitClientStore(base, updateClient(base, c.id, { name: name || c.name, phone: phone || c.phone, creditLimit: c.creditLimit }));
        effects.changed = true;
        const text = `✏️ زبون «${c.name}»: ${[name && `الاسم ← ${name}`, phone && `الرقم ← ${phone}`].filter(Boolean).join("، ")}`;
        logKlasAction({ text, undo: { kind: "client", id: c.id, before } });
        return `تم: ${text}.`;
      },
    },
    {
      name: "device_logins",
      description: "A device's sign-in: its email, Starlink password, Wi-Fi code and email code. who = the device's name, email or KIT. Show a password to him only when he asks for it; never write one in a message to someone unless he told you to.",
      schema: { type: "object", properties: { who: { type: "string" } }, required: ["who"] },
      run: (input) => {
        const who = str(input.who);
        const found = who ? devicesOf(who) : [];
        if (found.length === 0) return `لم أجد جهازًا باسم «${who}».`;
        if (found.length > 5) return several(who, found.map((d) => d.name));
        return found
          .map((d) => {
            for (const p of [d.starlinkPassword, d.wifiPassword, d.expectedEmailPassword]) noteSeen(p);
            return [`جهاز «${d.name}»`, `الإيميل: ${d.expectedEmail || d.starlinkAccountEmail || "-"}`, `كلمة سر ستارلينك: ${d.starlinkPassword || "-"}`, `كود الواي فاي: ${d.wifiPassword || "-"}`, `كود الإيميل: ${d.expectedEmailPassword || "-"}`].join("\n");
          })
          .join("\n\n");
      },
    },
    {
      name: "edit_device",
      description: "Changes a device's name, email or passwords as STAR NET keeps them (not on Starlink's site). who = its name, email or KIT now; the rest = the new values, only what changes.",
      schema: {
        type: "object",
        properties: { who: { type: "string" }, name: { type: "string" }, email: { type: "string" }, starlink_password: { type: "string" }, wifi_password: { type: "string" }, email_password: { type: "string" } },
        required: ["who"],
      },
      run: (input) => {
        if (!isDemoMode()) return "تعديل الأجهزة غير متاح من هنا.";
        const who = str(input.who);
        const wanted = (Object.keys(DEVICE_FIELDS) as (keyof typeof DEVICE_FIELDS)[]).filter((k) => str(input[k]));
        for (const k of wanted) if ("secret" in DEVICE_FIELDS[k]) noteSeen(str(input[k]));
        if (!who || wanted.length === 0) return "ناقص: أي جهاز، وما الجديد.";
        const found = devicesOf(who);
        if (found.length === 0) return `لم أجد جهازًا باسم «${who}».`;
        if (found.length > 1) return several(who, found.map((d) => d.name));
        const d = found[0]!;
        const email = str(input.email).toLowerCase();
        if (email && !/^\S+@\S+\.\S+$/.test(email)) return "الإيميل غير صحيح.";
        const twin = email ? live().find((o) => o.id !== d.id && o.expectedEmail?.trim().toLowerCase() === email) : undefined;
        if (twin) return `هذا الإيميل عند جهاز آخر: «${twin.name}». لم أغيّر شيئًا.`;
        const patch: Partial<StarlinkAccountSummary> = {};
        const before: Partial<StarlinkAccountSummary> = {};
        const secret: Partial<StarlinkAccountSummary> = {};
        for (const k of wanted) {
          const f = DEVICE_FIELDS[k];
          patch[f.field] = k === "email" ? email : str(input[k]);
          ("secret" in f ? secret : before)[f.field] = d[f.field] ?? "";
          if ("secret" in f) noteSeen(d[f.field]);
        }
        const base = loadDemoAccounts([]);
        commitDemoAccounts(base, base.map((a) => (a.id === d.id ? { ...a, ...patch } : a)), "klas");
        markDeviceTouched(d.id);
        effects.changed = true;
        const text = `✏️ جهاز «${d.name}»: ${wanted.map((k) => ("secret" in DEVICE_FIELDS[k] ? DEVICE_FIELDS[k].label : `${DEVICE_FIELDS[k].label} ← ${String(patch[DEVICE_FIELDS[k].field])}`)).join("، ")}`;
        const id = logKlasAction({ text, undo: { kind: "device", id: d.id, before, ...(Object.keys(secret).length ? { secret: true } : {}) } });
        if (Object.keys(secret).length) keepSecretBefore(id, secret);
        return `تم: ${text}.`;
      },
    },
  ];
}
