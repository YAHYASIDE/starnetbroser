"use client";

import { useEffect, useState, type ReactNode } from "react";
import { inLinkBg } from "@/lib/linkBackground";

/**
 * 🔔 The background page (`/linkbg`, lib/linkBackground.ts) shows no screen: it renders only what it is given (the team
 * link), and the rest of the app is not mounted there at all. The switch decides after mount, so the server-rendered
 * page and the first client render match.
 */
export function LinkBgSwitch({ children, linkOnly }: { children: ReactNode; linkOnly: ReactNode }) {
  const [bg, setBg] = useState(false);
  useEffect(() => setBg(inLinkBg()), []);
  return <>{bg ? linkOnly : children}</>;
}
