// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const g = vi.hoisted(() => ({ asked: [] as { interactive?: boolean; account?: string }[], uploads: [] as string[], pick: "me@gmail.com", answers: null as string | null, last: "shop@gmail.com" }));

// Google as it behaves on his phone: a named account gives its own token; none named and silent = whichever this app used last
vi.mock("@starnet/local-browser-plugin", () => ({
  LocalBrowser: {
    authorizeDrive: async (o: { interactive?: boolean; account?: string }) => {
      g.asked.push(o);
      const account = o.account ?? (o.interactive ? g.pick : g.last);
      return { accessToken: `tok:${account}`, account };
    },
    clearDriveToken: async () => undefined,
    addListener: async () => ({ remove: async () => undefined }),
    uploadDriveFile: async (o: { accessToken: string; name: string }) => {
      g.uploads.push(o.accessToken);
      return { id: "f1", name: o.name };
    },
  },
}));
vi.mock("@capacitor/core", () => ({
  CapacitorHttp: {
    request: async (r: { url: string; headers?: Record<string, string> }) => {
      const mail = g.answers ?? r.headers?.Authorization?.split("tok:")[1];
      const data = r.url.includes("/about") ? { user: { emailAddress: mail } } : { files: r.url.includes("mimeType") ? [{ id: "folder", name: "STARNET" }] : [] };
      return { status: 200, data, headers: {} };
    },
  },
}));
vi.mock("@capacitor/filesystem", () => ({ Directory: {}, Encoding: {}, Filesystem: { writeFile: async () => undefined, appendFile: async () => undefined, deleteFile: async () => undefined } }));
vi.mock("./localBrowser", () => ({ isRunningInAndroidApp: () => true, exportAccountSessions: async () => ({}) }));
vi.mock("./backupShared", () => ({ sharedBackup: async () => ({ result: { ok: true, fileContents: "x" } }), writeInPieces: async () => undefined }));
vi.mock("./autoBackup", () => ({ getAutoBackupPassword: () => "DemoPass-1" }));
vi.mock("./appEvents", () => ({ notifyPhone: async () => undefined }));

import { clearDriveLink, getDriveEmail, getDriveLastUpload, recordDriveUpload, setDriveLinked } from "./driveBackup";
import { downloadGoogleDriveBackup, linkGoogleDrive, listGoogleDriveBackups, runDriveBackup } from "./driveBackupRunner";

beforeEach(() => {
  clearDriveLink();
  Object.assign(g, { asked: [], uploads: [], pick: "me@gmail.com", answers: null });
});

describe("☁️ the copy goes to the linked account and no other", () => {
  it("his phone as it is today: linked to his own, the last copy went elsewhere - the scheduled upload goes to his own at once, then rests", async () => {
    setDriveLinked("me@gmail.com");
    recordDriveUpload({ at: new Date().toISOString(), ok: true, fileName: "old" });
    expect(await runDriveBackup([])).toMatchObject({ status: "uploaded" });
    expect(g.uploads).toEqual(["tok:me@gmail.com"]);
    expect(getDriveLastUpload()).toMatchObject({ ok: true, account: "me@gmail.com" });
    expect(await runDriveBackup([])).toEqual({ status: "skipped" });
  });

  it("Google still answers for another account: nothing goes up, and it says which", async () => {
    setDriveLinked("me@gmail.com");
    g.answers = "shop@gmail.com";
    const got = await runDriveBackup([], true);
    expect(got).toMatchObject({ status: "failed", message: expect.stringContaining("shop@gmail.com") });
    expect(g.uploads).toEqual([]);
    expect(getDriveLastUpload()).toMatchObject({ ok: false });
  });

  it("linking lets him pick the account, and it is the one remembered", async () => {
    g.pick = "other@gmail.com";
    expect(await linkGoogleDrive()).toEqual({ ok: true, value: "other@gmail.com" });
    expect(g.asked).toEqual([{ interactive: true }]);
    expect(getDriveEmail()).toBe("other@gmail.com");
  });

  it("a restore on a phone that is not linked asks for the account once", async () => {
    g.pick = "me@gmail.com";
    await linkGoogleDrive();
    clearDriveLink();
    g.asked = [];
    await listGoogleDriveBackups();
    await downloadGoogleDriveBackup("f1");
    expect(g.asked.filter((a) => !a.account).length).toBeLessThanOrEqual(1);
  });
});
