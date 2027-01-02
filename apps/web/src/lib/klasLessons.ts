/**
 * 📚 The lessons he taught in a device's browser live in the phone's files (LessonFiles.java); here each has its copy in a shared store, so they are in the
 * backup and on his team's phones (his Jan 2 2027 choice). Their small pictures stay on the phone that was taught: a lesson runs without them. Not on a rep's.
 */

import { isRepWorkspace } from "./repMode";
import { askKlas } from "./screenIndexRun";

export const KLAS_LESSONS_KEY = "starnet_klas_lessons_v1";
/** The lessons in this phone's files at the last look: one gone since was deleted here. */
const HERE_KEY = "starnet.klasLessonsHere";
const MAX_CHARS = 150_000;
const MAX_DELETED = 100;

/** As the phone wrote it: id, name, createdAt, steps… */
export type Lesson = { id: string; name?: string; createdAt?: number } & Record<string, unknown>;
export type KeptLesson = { id: string; lesson: Lesson } | { id: string; deletedAt: string };

const safeId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id);
const isLesson = (v: unknown): v is Lesson => !!v && typeof v === "object" && safeId((v as Lesson).id) && Array.isArray((v as Lesson).steps) && JSON.stringify(v).length <= MAX_CHARS;
const isKept = (v: unknown): v is KeptLesson => !!v && safeId((v as KeptLesson).id) && ("deletedAt" in (v as object) || isLesson((v as { lesson?: unknown }).lesson));

export interface LessonPlan {
  kept: KeptLesson[];
  /** To be written in the phone's files. */
  put: Lesson[];
  /** Deleted on another phone. */
  remove: string[];
  changed: boolean;
}

/** Nothing is ever taken for deleted only because it is missing in the store (an older backup came back): a deletion is written down. */
export function planLessons(files: Lesson[], kept: KeptLesson[], here: string[], now: string, ids: string[] = files.map((l) => l.id)): LessonPlan {
  // one that is there and could not be read is there
  const inFiles = new Set([...ids, ...files.map((l) => l.id)]);
  const byId = new Map(kept.map((k) => [k.id, k]));
  const was = new Set(here);
  const put: Lesson[] = [];
  const remove: string[] = [];
  let changed = false;
  const out = kept.map((k): KeptLesson => {
    if ("deletedAt" in k) {
      if (inFiles.has(k.id)) remove.push(k.id);
      return k;
    }
    if (inFiles.has(k.id)) return k;
    if (was.has(k.id)) {
      changed = true;
      return { id: k.id, deletedAt: now };
    }
    put.push(k.lesson);
    return k;
  });
  for (const l of files) {
    if (byId.has(l.id)) continue;
    changed = true;
    out.push({ id: l.id, lesson: l });
  }
  const gone = out.filter((k) => "deletedAt" in k);
  const old = new Set(gone.slice(0, Math.max(0, gone.length - MAX_DELETED)).map((k) => k.id));
  return { kept: old.size ? out.filter((k) => !old.has(k.id)) : out, put, remove, changed: changed || old.size > 0 };
}

function read<T>(key: string, fits: (v: unknown) => v is T): T[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter(fits) : [];
  } catch {
    return [];
  }
}
export const loadKeptLessons = (): KeptLesson[] => read(KLAS_LESSONS_KEY, isKept);

const ask = async (what: Record<string, unknown>): Promise<Record<string, unknown> | null> => ((await askKlas(JSON.stringify({ lessons: what }))) as { lessons?: Record<string, unknown> } | null)?.lessons ?? null;

/** One look: both sides hold the same lessons after it. */
export async function lessonsRound(): Promise<void> {
  if (isRepWorkspace()) return;
  const answer = await ask({ do: "list" });
  // not on a phone, an older build, or the files could not be read: nothing is taken for deleted
  if (!answer || !Array.isArray(answer.list) || !Array.isArray(answer.ids)) return;
  const files = answer.list.filter(isLesson);
  const ids = answer.ids.filter(safeId);
  const plan = planLessons(files, loadKeptLessons(), read(HERE_KEY, safeId), new Date().toISOString(), ids);
  try {
    if (plan.changed) window.localStorage.setItem(KLAS_LESSONS_KEY, JSON.stringify(plan.kept));
  } catch {
    return; // storage full: tried again, nothing forgotten
  }
  const here = new Set(ids);
  for (const lesson of plan.put) if ((await ask({ do: "put", lesson }))?.ok === true) here.add(lesson.id);
  for (const id of plan.remove) if ((await ask({ do: "remove", id }))?.ok === true) here.delete(id);
  try {
    window.localStorage.setItem(HERE_KEY, JSON.stringify([...here]));
  } catch {
    // the next look writes it
  }
}
