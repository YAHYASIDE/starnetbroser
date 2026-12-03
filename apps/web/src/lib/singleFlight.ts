/**
 * 🔒 One run at a time per key. A long job (a backup, a Drive upload) started twice - by a button tapped again, or by
 * the app coming back to the front while it still runs - used to run side by side: two copies of the data in memory,
 * two uploads, and the phone froze (his Dec 2026 «كل الأزرار فيها ضغطات متعددة... أكبر مسببات خروج التطبيق»).
 * A second caller now gets the run that is already going, instead of starting another.
 */

const inFlight = new Map<string, Promise<unknown>>();

export function singleFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const started = new Promise<T>((resolve) => resolve(run()));
  const tracked = started.finally(() => {
    if (inFlight.get(key) === tracked) inFlight.delete(key);
  });
  inFlight.set(key, tracked);
  return tracked;
}

export function isRunning(key: string): boolean {
  return inFlight.has(key);
}
