/**
 * 📊 The backup's progress bar: each step of a backup (collect the sessions → encrypt → write the file → upload to Drive)
 * owns a slice of 0-100 %, so the bar only moves forward and a step that reports nothing still shows where it is.
 * One shared value (the settings page subscribes); null = nothing running.
 */

export type BackupPhase = "sessions" | "build" | "cache" | "upload";

export interface BackupProgress {
  phase: BackupPhase;
  label: string;
  percent: number;
}

/** The slice of 0-100 each phase covers, in the order the backup runs them. */
export const PHASE_RANGE: Record<BackupPhase, readonly [number, number]> = {
  sessions: [0, 20],
  build: [20, 45],
  cache: [45, 55],
  upload: [55, 100],
};

export const PHASE_LABEL: Record<BackupPhase, string> = {
  sessions: "تجهيز الجلسات",
  build: "تشفير النسخة",
  cache: "تجهيز الملف",
  upload: "الرفع إلى Google Drive",
};

/** Percent for a phase that is `fraction` (0-1) done. Out-of-range fractions are clamped. */
export function phasePercent(phase: BackupPhase, fraction: number): number {
  const [from, to] = PHASE_RANGE[phase];
  const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return Math.round(from + (to - from) * f);
}

type Listener = (value: BackupProgress | null) => void;

let current: BackupProgress | null = null;
const listeners = new Set<Listener>();

export function getBackupProgress(): BackupProgress | null {
  return current;
}

/** Sets the bar. It never goes backwards inside one run; a new run starts from its own phase (`reset`). */
export function reportBackupProgress(phase: BackupPhase, fraction: number, reset = false): void {
  const percent = phasePercent(phase, fraction);
  const next: BackupProgress = { phase, label: PHASE_LABEL[phase], percent: reset || !current ? percent : Math.max(current.percent, percent) };
  current = next;
  for (const l of listeners) l(current);
}

/** Clears the bar when the run is over (success or failure). */
export function finishBackupProgress(): void {
  current = null;
  for (const l of listeners) l(null);
}

export function subscribeBackupProgress(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
