"use client";

import { useState } from "react";
import { saveCustomerSifaRate } from "@/lib/customerSifaRate";
import { isUsableSifaRate } from "@/lib/sifaMru";

/**
 * 💱 «1,000 سيفا = [X] أوقية» in a customer's operation form (his Dec 18 2026 decision): the customers' own
 * سيفا rate. Free to change any time, never pinned; «✓ حفظ» saves THIS rate only (lib/customerSifaRate.ts) -
 * never the «💱 العملات» rate. Whatever is written here is locked on the operation when it is saved.
 */
export function CustomerSifaRateLine({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const [saved, setSaved] = useState(false);
  const parsed = Number(value.replace(/[\s,]/g, "").replace(",", "."));
  const usable = isUsableSifaRate(parsed);
  return (
    <div className="customer-sifa-rate" data-tour="customer-sifa-rate">
      <span>
        💱 <bdi dir="ltr">1,000</bdi> سيفا =
      </span>
      <input
        className="search-input"
        type="text"
        inputMode="decimal"
        dir="ltr"
        aria-label="سعر 1000 سيفا بالأوقية للزبائن"
        placeholder="مثال: 3600"
        value={value}
        onChange={(e) => {
          setSaved(false);
          onChange(e.target.value);
        }}
      />
      <span>أوقية</span>
      <button
        type="button"
        className="text-action"
        disabled={!usable}
        onClick={() => setSaved(saveCustomerSifaRate(parsed))}
      >
        ✓ حفظ
      </button>
      <small className="settings-hint customer-sifa-rate-note">
        {saved ? "✓ حُفظ «سعر سيفا للزبائن» - لا يغيّر سعر العملات." : "سعر الزبائن وحده - يُقفل على هذه العملية، ولا يمسّ «العملات»."}
      </small>
    </div>
  );
}
