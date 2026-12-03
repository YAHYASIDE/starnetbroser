"use client";

import { useEffect } from "react";
import { installTapGuard } from "@/lib/tapGuard";

/** Mounts the page-wide repeat-tap guard (lib/tapGuard.ts). Renders nothing. */
export function TapGuard() {
  useEffect(() => installTapGuard(), []);
  return null;
}
