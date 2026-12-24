"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { phoneLinkTrouble } from "@/lib/repLinkPhone";
import { REP_LINK_EVENT } from "@/lib/repLinkState";

/** 🔗 On the rep's home page, only while his link with the operator needs something from him (it was cancelled, or another phone took it). */
export function RepLinkBanner() {
  const [trouble, setTrouble] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setTrouble(phoneLinkTrouble());
    read();
    window.addEventListener(REP_LINK_EVENT, read);
    return () => window.removeEventListener(REP_LINK_EVENT, read);
  }, []);
  if (!trouble) return null;
  return (
    <Link href="/settings" className="rep-send-banner rep-link-banner" role="alert">
      <span aria-hidden="true">🔗</span>
      <span>
        <strong>توقفت المزامنة مع المسؤول</strong>
        <small>{trouble}</small>
      </span>
    </Link>
  );
}
