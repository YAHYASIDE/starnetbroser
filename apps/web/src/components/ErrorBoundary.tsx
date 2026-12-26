"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { recordScreenError } from "@/lib/screenErrors";

interface Props {
  children: ReactNode;
  /** A background job or a banner: on an error it just stops showing - nothing on the screen, the rest keeps working. */
  quiet?: boolean;
  /** What failed, for 🩺 (lib/screenErrors.ts). */
  name?: string;
}

interface State {
  error: Error | null;
}

/**
 * 🧯 One exception while drawing used to blank the whole app (Dec 21 2026 audit). Now only the part that failed stops:
 * the open screen shows «تعذّر عرض هذه الشاشة» with a retry, a background job just stops - and the error is kept for 🩺.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    recordScreenError(this.props.name ?? "screen", error, info.componentStack ?? "");
  }

  override render() {
    if (!this.state.error) return this.props.children;
    if (this.props.quiet) return null;
    return (
      <section className="section screen-error" role="alert">
        <h2 className="section-title">⚠️ تعذّر عرض هذه الشاشة</h2>
        <p className="settings-hint">بياناتك محفوظة ولم يُحذف شيء، وباقي التطبيق يعمل. إن تكرر هذا، أرسل لي «🩺 فحص التعليق» من الإعدادات.</p>
        <p className="settings-hint">
          <bdi dir="ltr">{this.state.error.message.slice(0, 160)}</bdi>
        </p>
        <div className="screen-error-actions">
          <button type="button" className="dialog-primary" onClick={() => this.setState({ error: null })}>
            🔄 حاول مرة أخرى
          </button>
          <a className="dialog-secondary" href="/">
            🏠 الرئيسية
          </a>
        </div>
      </section>
    );
  }
}

/** The open page: a new page starts with a clean boundary (an error on one screen never follows him to the next). */
export function ScreenBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ErrorBoundary key={pathname} name="screen">
      {children}
    </ErrorBoundary>
  );
}
