"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { searchOptions, type SearchOption } from "@/lib/searchOptions";

/**
 * 🔎 One choice out of a long list, with a search (lib/searchOptions.ts) - in place of a `<select>` wherever the list is
 * customers or devices. Closed: the chosen name and «تغيير»; open: the search box and the names under it, right in its place.
 * Not inside a `<label>` (a tap on a name would go to the first button).
 */
export function SearchSelect({
  options,
  value,
  onChange,
  label,
  placeholder = "ابحث بالاسم أو رقم الهاتف",
  none,
  startOpen = false,
  disabled = false,
  floating = false,
}: {
  options: SearchOption[];
  value: string;
  onChange: (id: string) => void;
  /** What it chooses («الزبون») - for screen readers, and «اختر …» while closed and empty. */
  label: string;
  placeholder?: string;
  /** The words of the empty choice («بدون زبون», «كل الزبائن»); absent = a choice must be made. */
  none?: string;
  /** The list is open from the start while nothing is chosen (the sheet is about this choice). */
  startOpen?: boolean;
  disabled?: boolean;
  /** The names open over what is below (the laptop's filter row), and a click elsewhere closes them. */
  floating?: boolean;
}) {
  const chosen = options.find((o) => o.id === value);
  const [open, setOpen] = useState(startOpen && !chosen);
  // the keyboard comes up only for a list he opened himself
  const [byTap, setByTap] = useState(false);
  const [query, setQuery] = useState("");
  const { shown, more } = useMemo(() => (open ? searchOptions(options, query) : { shown: [], more: 0 }), [open, options, query]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !floating) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, floating]);

  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
  }

  if (!open || disabled) {
    return (
      <button
        type="button"
        className="search-select-closed"
        aria-label={label}
        aria-expanded={false}
        disabled={disabled}
        onClick={() => {
          setByTap(true);
          setQuery("");
          setOpen(true);
        }}
      >
        <span className="search-select-name">{chosen ? <bdi>{chosen.name}</bdi> : (none ?? `اختر ${label}`)}</span>
        {!disabled && <span className="search-select-change">{chosen ? "تغيير" : "🔎 بحث"}</span>}
      </button>
    );
  }

  return (
    <div ref={box} className={`client-picker search-select${floating ? " search-select-floating" : ""}`} role="group" aria-label={label}>
      <input
        className="search-input"
        type="text"
        enterKeyHint="search"
        placeholder={placeholder}
        aria-label={`ابحث: ${label}`}
        value={query}
        autoFocus={byTap}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && floating) return setOpen(false);
          if (e.key !== "Enter") return;
          // never sends the form it is in; a single match is the choice
          e.preventDefault();
          if (query.trim() && shown.length === 1) pick(shown[0]!.id);
        }}
      />
      <div className="client-picker-list">
        {none !== undefined && !query.trim() && (
          <button type="button" className="client-picker-option" aria-pressed={!chosen} onClick={() => pick("")}>
            {none}
          </button>
        )}
        {shown.map((o) => (
          <button key={o.id} type="button" className="client-picker-option" aria-pressed={o.id === value} onClick={() => pick(o.id)}>
            <span className="search-select-name">
              <bdi>{o.name}</bdi>
            </span>
            {o.hint && o.hint !== o.name && (
              <span className="client-picker-option-phone">
                <bdi>{o.hint}</bdi>
              </span>
            )}
          </button>
        ))}
        {shown.length === 0 && <p className="client-picker-empty">لا نتيجة لهذا البحث</p>}
        {more > 0 && (
          <p className="client-picker-empty">
            و<bdi dir="ltr">{more}</bdi> غيرها - اكتب للبحث
          </p>
        )}
      </div>
    </div>
  );
}
