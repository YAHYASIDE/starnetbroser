"use client";

import { LocalBrowser, type RecipeEvent, type RecipeNativeStep } from "@starnet/local-browser-plugin";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import type { AssistantRecipe, RecipeStep } from "@/lib/assistantRecipes";
import type { SeenAccount } from "@/lib/seenAccount";

/** 📝 The phone side of recipes: teaching (record), running, and the service's progress. Every call
 * fails soft: off Android, or with the service off, it says so instead of throwing. */

export type { RecipeEvent };

/** A step the phone gave back, kept only when it has a kind the app knows. */
export function toRecipeSteps(raw: RecipeNativeStep[] | undefined): RecipeStep[] {
  const out: RecipeStep[] = [];
  for (const step of raw ?? []) {
    if (step.kind === "tap") {
      out.push({
        kind: "tap",
        text: step.text ?? "",
        desc: step.desc ?? "",
        x: typeof step.x === "number" ? step.x : null,
        y: typeof step.y === "number" ? step.y : null,
        ...(step.id ? { id: step.id } : {}),
      });
    } else if (step.kind === "hand") {
      out.push({ kind: "hand" });
    } else if (step.kind === "wait" && typeof step.ms === "number") {
      out.push({ kind: "wait", ms: step.ms });
    } else if ((step.kind === "paste" || step.kind === "copy") && typeof step.value === "string") {
      out.push({ kind: step.kind, value: step.value });
    }
  }
  return out;
}

export async function recipeServiceStatus(): Promise<{ enabled: boolean; connected: boolean }> {
  if (!isRunningInAndroidApp()) return { enabled: false, connected: false };
  try {
    return await LocalBrowser.recipeServiceStatus();
  } catch {
    return { enabled: false, connected: false };
  }
}

export async function openAccessibilitySettings(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.openAccessibilitySettings();
  } catch {
    // nothing to open
  }
}

export async function launchableApps(): Promise<{ package: string; label: string }[]> {
  if (!isRunningInAndroidApp()) return [];
  try {
    return (await LocalBrowser.launchableApps()).apps;
  } catch {
    return [];
  }
}

/** Opens the app and starts recording its taps. False when it cannot start (service off, no app). */
export async function recipeRecordStart(packageName: string): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    return (await LocalBrowser.recipeRecordStart({ package: packageName })).started;
  } catch {
    return false;
  }
}

export async function recipeRecordStop(): Promise<RecipeStep[]> {
  if (!isRunningInAndroidApp()) return [];
  try {
    return toRecipeSteps((await LocalBrowser.recipeRecordStop()).steps);
  } catch {
    return [];
  }
}

/** Steps recorded while STAR NET was closed (the floating button ended the teaching, and may have begun it), once - and in which app. */
export async function recipeTakeRecording(): Promise<{ steps: RecipeStep[]; packageName: string }> {
  if (!isRunningInAndroidApp()) return { steps: [], packageName: "" };
  try {
    const taken = await LocalBrowser.recipeTakeRecording();
    return { steps: toRecipeSteps(taken.steps), packageName: taken.package ?? "" };
  } catch {
    return { steps: [], packageName: "" };
  }
}

/** 📚 The recipes' names, for «وصفاتي» in the floating «كلاص»'s window (the steps stay here). */
export async function takeSeenAccount(): Promise<SeenAccount | null> {
  if (!isRunningInAndroidApp()) return null;
  return LocalBrowser.takeSeenAccount().then((r) => r.seen ?? null).catch(() => null);
}

export function pushRecipeNames(recipes: AssistantRecipe[]): void {
  if (!isRunningInAndroidApp()) return;
  void LocalBrowser.setRecipeNames({ recipes: recipes.map((r) => ({ id: r.id, name: r.name, app: r.appLabel })) }).catch(() => {});
}

/** Runs a recipe. `error` says why it did not start: busy | no-service | no-steps | web. */
export async function recipeRun(recipe: Pick<AssistantRecipe, "name" | "packageName" | "steps">): Promise<{ started: boolean; error?: string }> {
  if (!isRunningInAndroidApp()) return { started: false, error: "web" };
  try {
    return await LocalBrowser.recipeRun({ name: recipe.name, package: recipe.packageName, steps: recipe.steps });
  } catch {
    return { started: false, error: "failed" };
  }
}

export async function recipeApprove(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.recipeApprove();
  } catch {
    // nothing running
  }
}

export async function recipeStop(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.recipeStop();
  } catch {
    // nothing running
  }
}

export async function recipeState(): Promise<{ state: "idle" | "running" | "waiting"; name: string; index: number; total: number; detail: string }> {
  if (!isRunningInAndroidApp()) return { state: "idle", name: "", index: 0, total: 0, detail: "" };
  try {
    return await LocalBrowser.recipeState();
  } catch {
    return { state: "idle", name: "", index: 0, total: 0, detail: "" };
  }
}

/** Listens to the service's progress; returns the way to stop listening. */
export function onRecipeEvent(handler: (event: RecipeEvent) => void): () => void {
  if (!isRunningInAndroidApp()) return () => {};
  const handle = LocalBrowser.addListener("recipeEvent", handler);
  return () => {
    void handle.then((h) => h.remove()).catch(() => {});
  };
}
