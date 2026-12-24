import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "STAR NET - الفريق في الخلفية",
  robots: { index: false, follow: false },
};

/** 🔔 The hidden page the background service opens (lib/linkBackground.ts): the layout runs the team link only. */
export default function LinkBackgroundPage() {
  return null;
}
