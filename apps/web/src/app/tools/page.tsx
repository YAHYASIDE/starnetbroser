"use client";

import { useEffect, useState } from "react";
import { CalculatorTool } from "@/components/tools/CalculatorTool";
import { DataHealthTool } from "@/components/tools/DataHealthTool";
import { ExpensesTool } from "@/components/tools/ExpensesTool";
import { TodayPlanTool } from "@/components/tools/TodayPlanTool";
import { ForecastTool } from "@/components/tools/ForecastTool";
import { GoalsTool } from "@/components/tools/GoalsTool";
import { GuideTool } from "@/components/tools/GuideTool";
import { LeadersTool } from "@/components/tools/LeadersTool";
import { MessagesTool } from "@/components/tools/MessagesTool";
import { PricesTool } from "@/components/tools/PricesTool";
import { PromisesTool } from "@/components/tools/PromisesTool";
import { QuickPaymentTool } from "@/components/tools/QuickPaymentTool";
import { QuoteTool } from "@/components/tools/QuoteTool";
import { isRepWorkspace } from "@/lib/repMode";
import { useToolsData } from "@/components/tools/useToolsData";
import { WinBackTool } from "@/components/tools/WinBackTool";

const TOOLS = [
  { id: "today", icon: "✅", label: "خطة اليوم", hint: "كل ما يستحق المتابعة اليوم في قائمة واحدة" },
  { id: "pay", icon: "💵", label: "دفعة سريعة", hint: "ابحث عن الجهاز، اكتب المبلغ، سجّل" },
  { id: "forecast", icon: "📈", label: "التوقعات", hint: "دخل التجديدات القادمة" },
  { id: "promises", icon: "🤝", label: "وعود الدفع", hint: "من وعد بالدفع ومتى" },
  { id: "winback", icon: "🔁", label: "الاسترجاع", hint: "زبائن توقفوا عن التجديد" },
  { id: "goals", icon: "🎯", label: "الأهداف", hint: "أهداف الشهر وتقدمك" },
  { id: "health", icon: "🩺", label: "فحص البيانات", hint: "نواقص وتكرارات" },
  { id: "calculator", icon: "🧮", label: "حاسبة الربح", hint: "كم أربح بهذا السعر؟" },
  { id: "quote", icon: "🧾", label: "عرض سعر", hint: "لزبون جديد عبر واتساب" },
  { id: "expenses", icon: "💸", label: "المصاريف", hint: "مصاريفك حسب الفئة مقارنة بالشهر السابق" },
  { id: "leaders", icon: "🏆", label: "الأفضل", hint: "ترتيب المندوبين هذا الشهر وأوفى الزبائن" },
  { id: "prices", icon: "💲", label: "الأسعار", hint: "كل الأسعار الشهرية وتغييرها جماعياً" },
  { id: "messages", icon: "📨", label: "رسائل جماعية", hint: "رسائلك الجاهزة لمجموعة من الزبائن عبر واتساب" },
  { id: "guide", icon: "📖", label: "الدليل", hint: "أين تجد كل ميزة، وأوامر البوتين" },
] as const;

type ToolId = (typeof TOOLS)[number]["id"];

function toolFromHash(): ToolId {
  const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (TOOLS.find((t) => t.id === hash)?.id ?? "today") as ToolId;
}

export default function ToolsPage() {
  const data = useToolsData();
  const [pickedTool, setTool] = useState<ToolId>("today");
  // 🔒 the rep's app: «خطة اليوم» only (his Dec 20 2026 decision)
  const [repApp, setRepApp] = useState(false);
  useEffect(() => setRepApp(isRepWorkspace()), []);
  const tools = repApp ? TOOLS.filter((t) => t.id === "today") : TOOLS;
  const tool: ToolId = repApp ? "today" : pickedTool;
  useEffect(() => {
    setTool(toolFromHash());
    const onHash = () => setTool(toolFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function open(id: ToolId) {
    setTool(id);
    window.history.replaceState(null, "", `#${id}`);
  }

  const current = tools.find((t) => t.id === tool) ?? tools[0]!;
  return (
    <main className="home tools-page">
      <header className="tools-head">
        <h1>🧰 الأدوات</h1>
        <p>توقعات، متابعة، وحسابات سريعة - من بياناتك على هذا الهاتف.</p>
      </header>
      <nav className="tools-grid" aria-label="الأدوات">
        {tools.map((t) => (
          <button key={t.id} type="button" className={`tools-tile${t.id === tool ? " tools-tile-on" : ""}`} onClick={() => open(t.id)} aria-pressed={t.id === tool}>
            <span aria-hidden="true">{t.icon}</span>
            <strong>{t.label}</strong>
          </button>
        ))}
      </nav>
      <section className="section tools-panel">
        <h2 className="section-title">
          {current.icon} {current.label}
        </h2>
        <p className="settings-hint">{current.hint}</p>
        {!data.loaded ? (
          <p className="settings-hint">جارِ التحميل…</p>
        ) : tool === "pay" ? (
          <QuickPaymentTool data={data} />
        ) : tool === "today" ? (
          <TodayPlanTool data={data} />
        ) : tool === "guide" ? (
          <GuideTool />
        ) : tool === "messages" ? (
          <MessagesTool data={data} />
        ) : tool === "prices" ? (
          <PricesTool data={data} />
        ) : tool === "leaders" ? (
          <LeadersTool data={data} />
        ) : tool === "expenses" ? (
          <ExpensesTool data={data} />
        ) : tool === "forecast" ? (
          <ForecastTool data={data} />
        ) : tool === "promises" ? (
          <PromisesTool data={data} />
        ) : tool === "winback" ? (
          <WinBackTool data={data} />
        ) : tool === "goals" ? (
          <GoalsTool data={data} />
        ) : tool === "health" ? (
          <DataHealthTool data={data} />
        ) : tool === "calculator" ? (
          <CalculatorTool data={data} />
        ) : (
          <QuoteTool data={data} />
        )}
      </section>
    </main>
  );
}
