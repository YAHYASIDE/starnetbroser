import { LocalBrowser } from "@starnet/local-browser-plugin";
import { inLinkBg, loadLinkBackgroundWanted } from "./linkBackground";
import { isRunningInAndroidApp } from "./localBrowser";

/** 🔔 Starts or stops the phone's background link service to match his choice (called when the app starts, and on
 * each change). Never from the background page itself. A failure is only a missed start: the app still works. */
export async function applyLinkBackground(): Promise<void> {
  if (inLinkBg() || !isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.setLinkBackground({ on: loadLinkBackgroundWanted() });
  } catch {
    // an old app build without the service, or the permission refused - tried again on the next start
  }
}
