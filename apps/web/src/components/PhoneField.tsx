"use client";

import { detectPhone, isWholePhone, OTHER_COUNTRY, PHONE_COUNTRY_CODES } from "@/lib/phoneCountryCodes";

/** The country + number row, the same everywhere. A number typed or pasted with its country code (WhatsApp's «+223 90 …»,
 * 00223…, 223…) picks the country by itself and only the local number stays in the field (his Dec 28 2026 ask). */
export function PhoneField({
  dialCode,
  localNumber,
  onChange,
  placeholder = "رقم الهاتف (اختياري)",
}: {
  dialCode: string;
  localNumber: string;
  onChange: (dialCode: string, localNumber: string) => void;
  placeholder?: string;
}) {
  const take = (raw: string) => {
    const phone = detectPhone(raw, dialCode);
    onChange(phone.dialCode, phone.localNumber);
  };
  return (
    <div className="phone-input-row">
      <select className="phone-country-select" dir="ltr" value={dialCode} onChange={(e) => onChange(e.target.value, localNumber)} aria-label="رمز الدولة">
        {[...PHONE_COUNTRY_CODES, OTHER_COUNTRY].map((c) => (
          <option key={c.dialCode} value={c.dialCode}>
            {c.country} {c.dialCode}
          </option>
        ))}
      </select>
      <input
        className="phone-local-input"
        dir="ltr"
        type="tel"
        placeholder={placeholder}
        value={localNumber}
        onChange={(e) => take(e.target.value)}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text");
          if (!isWholePhone(text)) return;
          e.preventDefault();
          take(text);
        }}
      />
    </div>
  );
}
