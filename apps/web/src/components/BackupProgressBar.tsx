"use client";

import { useEffect, useState } from "react";
import { getBackupProgress, subscribeBackupProgress, type BackupProgress } from "@/lib/backupProgress";

/** 📊 «تقدّم النسخ»: the running backup's step and percent (lib/backupProgress.ts). Renders nothing when no backup runs. */
export function BackupProgressBar() {
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  useEffect(() => {
    setProgress(getBackupProgress());
    return subscribeBackupProgress(setProgress);
  }, []);
  if (!progress) return null;
  return (
    <div className="backup-progress" role="progressbar" aria-label={progress.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
      <div className="backup-progress-head">
        <span>{progress.label}…</span>
        <bdi dir="ltr">{progress.percent}%</bdi>
      </div>
      <div className="backup-progress-track">
        <div className="backup-progress-fill" style={{ width: `${progress.percent}%` }} />
      </div>
    </div>
  );
}
