/**
 * 📋 The text to paste (the home search's «لصق»). In the Android app the phone's clipboard is read natively (the WebView
 * does not allow the page to read it); elsewhere the browser's own clipboard. Trimmed; "" when there is nothing.
 */
export async function readClipboardText(): Promise<string> {
  try {
    const { isRunningInAndroidApp } = await import("./localBrowser");
    if (isRunningInAndroidApp()) {
      const { LocalBrowser } = await import("@starnet/local-browser-plugin");
      const { text } = await LocalBrowser.readClipboard();
      return text.trim();
    }
  } catch {
    // fall through to the browser's clipboard
  }
  const text = await navigator.clipboard.readText();
  return text.trim();
}
