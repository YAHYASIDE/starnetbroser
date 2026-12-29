"use client";

import { useEffect, useState } from "react";
import { AssistantChat } from "./AssistantChat";
import { VoiceCommandSheet } from "./VoiceCommandSheet";
import { hasClaudeKey } from "@/lib/claudeClient";
import { KLAS_OPEN_EVENT } from "@/lib/klasOpen";
import { isRepWorkspace } from "@/lib/repMode";

/** 🎙️ «كلاص» lives beside the pages, not inside the home page: it stays open while he (or it) moves from one page to another. Without his
 * Claude key the small sheet of fixed commands opens instead, and asks for the key. */
export function KlasDock() {
  const [open, setOpen] = useState(false);
  const [withKey, setWithKey] = useState(false);
  useEffect(() => {
    const onOpen = () => {
      if (isRepWorkspace()) return;
      setWithKey(hasClaudeKey());
      setOpen(true);
    };
    window.addEventListener(KLAS_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(KLAS_OPEN_EVENT, onOpen);
  }, []);
  if (!open) return null;
  const close = () => setOpen(false);
  return withKey ? <AssistantChat onClose={close} /> : <VoiceCommandSheet onClose={close} onKey={() => setWithKey(true)} />;
}
