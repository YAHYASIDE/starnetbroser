/** 🎙️ Opens «كلاص» over the page he is on, wherever that is (components/KlasDock.tsx). */
export const KLAS_OPEN_EVENT = "starnet:klas-open";
export const openKlas = (): void => void window.dispatchEvent(new Event(KLAS_OPEN_EVENT));
