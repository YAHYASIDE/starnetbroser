"use client";

import { WrongPasswordError } from "./backupCrypto";
import { loadDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { exportAccountSessions, importAccountSessions } from "./localBrowser";
import { applyRepChangeSet, readRepChangesFile, type RepChangesPayload } from "./repChanges";
import { sendRepCopy } from "./repCopySend";
import { repDeviceCode } from "./repDeviceTransfer";
import { describePlan, devicesChangeSet, hasDevicesList, matchOwners, planRepDevices, sessionsToImport, type RepDevicesPlan } from "./repDevices";
import { loadRepDevicesInbox, saveRepDevicesInbox, type RepDevicesFile } from "./repDevicesInbox";
import { ACCOUNTS_CHANGED_EVENT } from "./repMenuRecords";
import { loadRepresentativeStore } from "./repStore";
import { readStores } from "./repWorkspace";
import { sessionsFor } from "./repChanges";
import { sendRepText } from "./telegram";

export interface RepDevicesView {
  file: RepDevicesFile;
  repName: string;
  plan?: RepDevicesPlan;
  error?: string;
}

async function open(file: RepDevicesFile): Promise<{ payload: RepChangesPayload; plan: RepDevicesPlan }> {
  const code = repDeviceCode(file.repId);
  if (!code) throw new Error("no code");
  const payload = await readRepChangesFile(file.file, code);
  if (!hasDevicesList(payload.devices)) throw new Error("not a devices file");
  const accounts = loadDemoAccounts(demoAccounts);
  const matches = matchOwners(payload.devices, accounts);
  // which of HIS devices (the ones these match) are signed in here now - they keep their own session
  const ownerIds = [...new Set(Object.values(matches).flatMap((m) => (m.ownerId ? [m.ownerId] : [])))];
  const signedIn = new Set(sessionsFor(ownerIds, ownerIds.length ? await exportAccountSessions(ownerIds) : {}).withSession);
  return { payload, plan: planRepDevices(payload.devices, payload.sessions, matches, signedIn) };
}

/** Every waiting devices file, opened, with what «🔑 الأجهزة والجلسات فقط» would do - nothing is changed by looking. */
export async function openRepDevices(): Promise<RepDevicesView[]> {
  const reps = loadRepresentativeStore();
  const views: RepDevicesView[] = [];
  for (const file of loadRepDevicesInbox()) {
    const repName = reps[file.repId]?.name ?? "مندوب";
    try {
      views.push({ file, repName, plan: (await open(file)).plan });
    } catch (err) {
      views.push({ file, repName, error: err instanceof WrongPasswordError ? "رمز المندوب لا يفتح الملف - أرسل له رمزه من جديد" : "تعذّر فتح الملف" });
    }
  }
  return views;
}

/** Drops a waiting file without installing anything. */
export function dismissRepDevices(repId: string): void {
  saveRepDevicesInbox(loadRepDevicesInbox().filter((f) => f.repId !== repId));
}

/**
 * ✅ «🔑 ثبّت الأجهزة والجلسات»: the new devices (with a session) go in under the rep, the signed-out ones of his that the
 * rep has a session for take it; his signed-in devices, the rep's customers, every operation and the changes inbox's
 * decisions are not touched. The rep is told, and gets a fresh copy when something new was installed.
 */
export async function applyRepDevices(repId: string): Promise<{ ok: boolean; message: string }> {
  const file = loadRepDevicesInbox().find((f) => f.repId === repId);
  const rep = loadRepresentativeStore()[repId];
  if (!file || !rep) return { ok: false, message: "الملف لم يعد موجودًا" };
  let opened: Awaited<ReturnType<typeof open>>;
  try {
    opened = await open(file);
  } catch {
    return { ok: false, message: "رمز المندوب لا يفتح الملف" };
  }
  const { payload, plan } = opened;
  const devices = payload.devices!;
  if (plan.install.length === 0 && plan.lend.length === 0) return { ok: false, message: "لا شيء يُثبَّت أو يأخذ جلسة في هذا الملف" };

  if (plan.install.length > 0) {
    const result = applyRepChangeSet(readStores(), devicesChangeSet(devices, plan.install.map((d) => d.id)), repId);
    try {
      for (const [key, value] of Object.entries(result.stores)) window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      return { ok: false, message: "ذاكرة الهاتف ممتلئة - لم يُثبَّت شيء" };
    }
  }
  const sessions = sessionsToImport(plan, payload.sessions);
  const imported = Object.keys(sessions).length > 0 ? (await importAccountSessions(sessions)).ok : true;
  saveRepDevicesInbox(loadRepDevicesInbox().filter((f) => f.repId !== repId));
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));

  const left = plan.noSession.filter((d) => !d.onOwner);
  const lines = [
    plan.install.length ? `✅ ثبّت المسؤول ${plan.install.length} جهاز بجلساتها: ${plan.install.map((d) => d.name).join("، ")}` : "",
    plan.lend.length ? `🔑 أُخذت جلسات ${plan.lend.length} من أجهزة مسجّلة عند المسؤول: ${plan.lend.map((d) => d.name).join("، ")}` : "",
    plan.noSession.length ? `⚠️ بلا جلسة في ملفك (${plan.noSession.length}): ${plan.noSession.map((d) => d.name).join("، ")} - افتحها وسجّل الدخول ثم أعد «🔑 أرسل أجهزتي وجلساتها»` : "",
  ].filter(Boolean);
  let copyNote = "";
  if (plan.install.length > 0) {
    const copy = await sendRepCopy(rep, loadDemoAccounts(demoAccounts));
    if (copy.ok && copy.via !== "sync") lines.push("📋 وصلتك نسخة جديدة - افتحها.");
    else if (!copy.ok) copyNote = ` - لم تُرسل له نسخة جديدة: ${copy.message}`;
  }
  await sendRepText(repId, lines.join("\n"));
  return {
    ok: true,
    message: `${describePlan(plan)}${imported ? "" : "\n⚠️ تعذّر إدخال بعض الجلسات"}${left.length ? `\n⚠️ تُركت بلا تثبيت (بلا جلسة): ${left.map((d) => d.name).join("، ")}` : ""}${copyNote}`,
  };
}
