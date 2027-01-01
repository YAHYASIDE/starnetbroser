"use client";

import type { LessonHow } from "@/lib/homeActions";
import { askedFields, askedText, mailOnDomain, seenNotes, seenPhone, type AskedField, type SeenAccount } from "@/lib/seenAccount";
import { fallbackDeviceName } from "@/lib/deviceDisplay";
import { emailBaseFor, suggestEmail, suggestPassword } from "@/lib/emailSuggest";
import { isValidWifiCode, loadWifiDefault, saveWifiDefault } from "@/lib/wifiDefault";
import { isOnMailDomain, loadMailDomain } from "@/lib/mailDomain";
import { loadActivationPassword } from "@/lib/activationPassword";
import { askDeleteCode } from "@/components/DeleteCodePrompt";
import { cardLabel, loadPaymentCards } from "@/lib/kastCards";
import { shareText } from "@/lib/shareText";
import { buildFullDeviceMessage } from "@/lib/whatsapp";
import { DateInput } from "./DateInput";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { DeviceStatus, StarlinkAccountSummary } from "@starnet/shared";
import { formatRelativeTime, RENEWAL_DATE_UNREAD } from "@/lib/date";
import { emailsMismatch } from "@/lib/emailMatch";
import { cleanPlanName, effectiveServiceStatus, presentServiceStatus } from "@/lib/status";
import { countryFlag, countryFromIso2 } from "@/lib/countryCurrencies";
import { Client, CreateClientInput } from "@/lib/clientStore";
import { CreateRepresentativeInput, Representative } from "@/lib/repStore";
import { combinePhoneNumber, splitPhoneNumber } from "@/lib/phoneCountryCodes";
import { PhoneField } from "./PhoneField";
import { ClientPicker } from "./ClientPicker";
import type { ClientPickerInfo } from "@/lib/clientPicker";
import { usedPasswords } from "@/lib/usedPasswords";
import { buildCreatedAccount, creationProblem } from "@/lib/accountCreation";
import { DuplicateWarning, FieldDuplicate } from "./DuplicateWarning";
import { duplicateQuestion, kitDuplicateBlock, findDeviceDuplicates } from "@/lib/duplicates";
import { loadRepCopy } from "@/lib/repCopy";
import { isRepWorkspace, simpleAddRepId } from "@/lib/repMode";
import { RepresentativePicker } from "./RepresentativePicker";
import { LEDGER_CURRENCIES, LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "@/lib/ledgerStore";
import { loadInvoices } from "@/lib/invoiceStore";
import { loadStoreItems } from "@/lib/storeStore";
import { deviceInvoiceLines } from "@/lib/deviceFromSale";
import { validateRenewalPlan } from "@/lib/renewalPlan";
import { loadExpectedCurrency } from "@/lib/partyCurrencyData";
import { CurrencyBanner, useCurrencyGuard } from "./CurrencyGuard";
import { formatAmount } from "@/lib/formatAmount";
import { getCurrency, listCurrencies, loadCurrencyStore } from "@/lib/currencyStore";

export type AccountDialogMode = "add" | "edit" | "view";

interface Props {
  mode: AccountDialogMode;
  account?: StarlinkAccountSummary;
  /** Add mode only: fields to start the blank account with (e.g. the client a store sale was to). */
  prefill?: Partial<StarlinkAccountSummary>;
  /** 🛰️ Opens on «🆕 إنشاء حساب جديد» (a device sold from the store, deviceFromSale.ts). */
  startCreating?: boolean;
  /** 🎓 From «كلاص» ← «حساب جديد»: what happens on Starlink after «إنشاء». */
  lesson?: LessonHow;
  onLesson?: (how: LessonHow) => void;
  /** ➕ «إنشاء حساب» in «كلاص»: what it read in the conversation - the form asks for the rest. */
  seen?: SeenAccount | null;
  /** ⚡ «شحن / تفعيل» of a «غير مفعّل» device (lib/saleDevices.ts): the add forms («جهاز له حساب» /
   * «🆕 إنشاء حساب جديد») on this same device - its customer and KIT already there. */
  activating?: boolean;
  clients: Client[];
  onCreateClient: (input: CreateClientInput) => Client;
  /** ✎ Edit the chosen customer from the customer field (his Oct 30 2026 ask). */
  onUpdateClient?: (clientId: string, input: CreateClientInput) => void;
  /** 📊 A customer's devices and balance, for the customer list. */
  clientInfo?: (clientId: string) => ClientPickerInfo;
  representatives: Representative[];
  onCreateRepresentative: (input: CreateRepresentativeInput) => Representative;
  onClose: () => void;
  onSave: (account: StarlinkAccountSummary) => void;
  onDelete?: (account: StarlinkAccountSummary) => void;
  /** Every device, to warn when the email / KIT / phone / name is already registered. */
  existingAccounts?: StarlinkAccountSummary[];
}

const statusOptions = [
  { value: DeviceStatus.GREEN, label: "طبيعي" },
  { value: DeviceStatus.YELLOW, label: "تنبيه" },
  { value: DeviceStatus.RED, label: "غير متصل" },
  { value: DeviceStatus.GRAY, label: "لا توجد بيانات" },
];

function createBlankAccount(): StarlinkAccountSummary {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `local-${Date.now()}`;

  return {
    id,
    customerId: `customer-${id}`,
    addedAt: new Date().toISOString(),
    name: "",
    phone: "",
    expectedEmail: "",
    deviceName: "Standard Kit",
    kitNumber: "",
    serialNumber: "",
    standbyDate: "",
    // Empty until the first sync reads it (shown as «لم يُقرأ بعد») - a made-up date looked real.
    rechargeDate: "",
    balanceDue: "0",
    currency: "$",
    dishStatus: DeviceStatus.GRAY,
    wifiStatus: DeviceStatus.GRAY,
    alertReason: "",
    lastUpdated: "الآن",
    lastSuccessfulScanAt: null,
    planName: "Residential",
  };
}

function inputDate(date: string): string {
  return date.replace(/\//g, "-");
}

function displayValue(value: string | null): string {
  return value?.trim() || "—";
}

export function AccountDialog({
  mode,
  account,
  prefill,
  startCreating = false,
  lesson,
  onLesson,
  seen,
  activating = false,
  clients,
  onCreateClient,
  onUpdateClient,
  clientInfo,
  representatives,
  onCreateRepresentative,
  onClose,
  onSave,
  onDelete,
  existingAccounts = [],
}: Props) {
  // ✂️ «إضافة جهاز مبسّطة» on a rep's phone: no «إنشاء حساب», customer or note, and he is the rep.
  const [simpleRep] = useState(() => simpleAddRepId());
  // 🔒 The rep's app (his Dec 20 2026 final decision): no «إنشاء حساب جديد», no device data editing (the customer's name + phone only),
  // no delete, no plan price; the rep is always himself. The operator's phone refuses a device edit that arrives anyway.
  const [repLocked] = useState(() => isRepWorkspace());
  const [lockedRepId] = useState(() => (isRepWorkspace() ? loadRepCopy()?.repId ?? null : null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initial = useMemo(() => account ?? { ...createBlankAccount(), ...prefill, ...(seen ? { phone: seenPhone(seen.phone), kitNumber: seen.kit ?? "", expectedEmail: mailOnDomain(seen.mail, loadMailDomain()) } : {}), ...(simpleRep ? { representativeId: simpleRep } : lockedRepId ? { representativeId: lockedRepId } : {}) }, [account]);
  const [draft, setDraft] = useState(initial);
  const [paymentCards] = useState(() => loadPaymentCards());
  // The passwords used most on the other devices - one tap to fill a field.
  const passwordSuggestions = useMemo(() => usedPasswords(existingAccounts ?? []).slice(0, 4).map((p) => p.value), [existingAccounts]);
  // السعر الشهري الثابت - kept as raw strings while typing; all four empty means "no plan".
  const [planSale, setPlanSale] = useState(initial.renewalPlan ? String(initial.renewalPlan.saleAmount) : "");
  const [planSaleCurrency, setPlanSaleCurrency] = useState(initial.renewalPlan?.saleCurrency ?? "MRU");
  const [planCost, setPlanCost] = useState(initial.renewalPlan ? String(initial.renewalPlan.costAmount) : "");
  const [planCostCurrency, setPlanCostCurrency] = useState(initial.renewalPlan?.costCurrency ?? "USD");
  const [planCostPending, setPlanCostPending] = useState(initial.renewalPlan?.costPending ?? true);
  // 💱 The monthly price in another currency than the device's rep / customer is stopped by a window.
  const expectedCurrency = useMemo(
    () => loadExpectedCurrency({ accountId: account?.id, clientId: draft.clientId, representativeId: draft.representativeId }),
    [account?.id, draft.clientId, draft.representativeId],
  );
  const currencyGuard = useCurrencyGuard(expectedCurrency);
  const [planError, setPlanError] = useState<string | null>(null);
  // 🚫 a KIT already on another device: no save (his Oct 31 2026 choice)
  const [saveError, setSaveError] = useState<string | null>(null);
  // Every registered currency can be Starlink's cost currency; a hidden one stays listed only
  // when this device's plan already uses it.
  const [currencyStore] = useState(loadCurrencyStore);
  const costCurrencies = useMemo(() => {
    const list = listCurrencies(currencyStore);
    const current = getCurrency(currencyStore, planCostCurrency);
    return current && !list.some((c) => c.code === current.code) ? [...list, current] : list;
  }, [currencyStore, planCostCurrency]);
  const costCurrency = getCurrency(currencyStore, planCostCurrency);
  const isView = mode === "view";
  // 🛰️ The store sale this device came with (his Oct 22 2026 ask) - its price and shipping.
  const storeInvoiceLines = useMemo(() => {
    if (!isView || !draft.storeInvoiceId) return null;
    const invoice = loadInvoices().find((i) => i.id === draft.storeInvoiceId);
    if (!invoice) return null;
    const items = loadStoreItems();
    return deviceInvoiceLines(invoice, (id) => items[id]?.name, (code) => LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code);
  }, [isView, draft.storeInvoiceId]);
  const title = activating ? "⚡ شحن / تفعيل" : mode === "add" ? "إضافة حساب جديد" : mode === "edit" ? "تعديل الحساب" : "معلومات الحساب";
  // ⚡ activating a sold device shows the add forms, saved onto this same device.
  const formMode: AccountDialogMode = activating ? "add" : mode;
  const clientName = (clientId?: string) => clients.find((c) => c.id === clientId)?.name;
  const [sendNote, setSendNote] = useState<string | null>(null);
  // 🆕 «إنشاء حساب جديد»: a brand-new Starlink account (new email + «تفعيل Starlink»), instead of
  // adding a device that already has one.
  const [creating, setCreating] = useState(startCreating && !simpleRep && !repLocked);
  const [createError, setCreateError] = useState<string | null>(null);
  // 1️⃣ The account's full name, typed first (the customer below is optional).
  const [creationName, setCreationName] = useState(() => (activating ? clients.find((c) => c.id === account?.clientId)?.name ?? "" : ""));
  // ✉️ The email and its code written by themselves from the name (lib/emailSuggest.ts) - while the
  // field is empty or still holds the last suggestion, so what he typed himself is never replaced.
  const suggestedEmail = useRef("");
  const suggestedCode = useRef("");
  // 📶 «📌 ثابت»: the Wi-Fi code every new dish starts with.
  const [wifiDefault, setWifiDefault] = useState(() => loadWifiDefault());
  const [wifiNote, setWifiNote] = useState("");

  function pinWifiDefault() {
    const code = (draft.wifiPassword ?? "").trim();
    if (!isValidWifiCode(code)) {
      setWifiNote("اكتب كود الواي فاي أولًا (8 أحرف أو أكثر)");
      return;
    }
    if (saveWifiDefault(code)) {
      setWifiDefault(code);
      setWifiNote("✓ صار ثابتًا: يُكتب وحده في كل حساب جديد");
    }
  }
  // 📮 His own domain (lib/mailDomain.ts): the address is just a name on it - no Outlook signup.
  const [mailDomain] = useState(() => loadMailDomain());
  // his Nov 21 2026 rule: a new device's email is only on his domain - no Outlook / Gmail offered (an Outlook he
  // can't open once cost him a device); Outlook stays only on a phone with no domain saved
  const [onDomain] = useState(() => Boolean(loadMailDomain()));
  // 🔑 his one activation password (settings, this phone only): the email, Starlink and the Wi-Fi start with it
  const [activationPassword] = useState(() => loadActivationPassword());
  const emailDomain = onDomain && mailDomain ? mailDomain : "outlook.com";

  function changeCreationName(name: string) {
    setCreationName(name);
    const current = (draft.expectedEmail ?? "").trim();
    if (!current || current === suggestedEmail.current) {
      const base = emailBaseFor(name);
      // Same name base → keep the digits already shown (no flicker while typing a space).
      const keep = suggestedEmail.current && suggestedEmail.current.slice(base.length).replace(/^\d{3}@/, "") === emailDomain && /^\d{3}@/.test(suggestedEmail.current.slice(base.length)) && suggestedEmail.current.startsWith(base) ? suggestedEmail.current : "";
      const next = base ? keep || suggestEmail(name, Math.random, emailDomain) : "";
      suggestedEmail.current = next;
      update("expectedEmail", next);
    }
    // 🔑 His Oct 17 2026 patterns: the account's code «StarNetOm#» + its own 4 digits, and his one
    // fixed Wi-Fi code (saved on this phone, lib/wifiDefault.ts) - both still editable.
    const code = draft.expectedEmailPassword ?? "";
    if (name.trim() && (!code || code === suggestedCode.current) && !suggestedCode.current) {
      suggestedCode.current = activationPassword || suggestPassword(Math.random, takenCodes());
      update("expectedEmailPassword", suggestedCode.current);
    }
    const wifiStart = activationPassword || wifiDefault;
    if (name.trim() && !draft.wifiPassword && wifiStart) update("wifiPassword", wifiStart);
  }

  // ➕ the name read in the conversation, as if he typed it (its password and Wi-Fi code come with it)
  const seenTaken = useRef(false);
  useEffect(() => {
    if (!seen || seenTaken.current) return;
    seenTaken.current = true;
    if (seen.name) changeCreationName(seen.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fromKlas = Boolean(lesson || seen);
  const asked = fromKlas ? askedFields({ name: creationName, phone: draft.phone, kit: draft.kitNumber, repId: draft.representativeId }) : [];
  const ask = (field: AskedField) => (asked.includes(field) ? " is-asked" : "");

  function takenCodes(): string[] {
    return (existingAccounts ?? []).flatMap((a) => [a.starlinkPassword, a.expectedEmailPassword]).filter((v): v is string => Boolean(v));
  }

  function anotherEmail() {
    const next = suggestEmail(creationName, Math.random, emailDomain);
    if (!next) return;
    suggestedEmail.current = next;
    update("expectedEmail", next);
  }

  function anotherCode() {
    suggestedCode.current = suggestPassword(Math.random, takenCodes());
    update("expectedEmailPassword", suggestedCode.current);
  }

  // A customer added right here isn't in `clients` until the parent re-renders.
  const createdClient = useRef<Client | null>(null);
  const findClient = (clientId?: string) =>
    clients.find((c) => c.id === clientId) ?? (createdClient.current?.id === clientId ? createdClient.current : undefined);

  function createCreationClient(input: CreateClientInput): Client {
    const client = onCreateClient(input);
    createdClient.current = client;
    return client;
  }

  function pickCreationClient(clientId: string | undefined) {
    update("clientId", clientId);
    // His name, unless one was already typed (a customer «بلا اسم» has only his number).
    const picked = findClient(clientId);
    const name = picked?.noName ? undefined : picked?.name;
    if (name && !creationName.trim()) changeCreationName(name);
    // The customer's phone, unless one was already typed.
    const phone = findClient(clientId)?.phone;
    if (phone && !phoneLocalNumber) {
      const split = splitPhoneNumber(phone);
      setPhoneDialCode(split.dialCode);
      setPhoneLocalNumber(split.localNumber);
      update("phone", combinePhoneNumber(split.dialCode, split.localNumber));
    }
  }

  function submitCreation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = {
      fullName: creationName,
      phone: draft.phone,
      kit: draft.kitNumber,
      email: draft.expectedEmail ?? "",
      password: draft.expectedEmailPassword ?? "",
      wifiPassword: draft.wifiPassword ?? "",
      forwarded: isOnMailDomain(draft.expectedEmail, mailDomain),
    };
    const problem = creationProblem(input);
    setCreateError(problem);
    if (problem) return;
    if (duplicates.length > 0 && !window.confirm(duplicateQuestion(duplicates))) return;
    onSave(buildCreatedAccount({ ...draft, name: "", kitNumber: "", serialNumber: "", rechargeDate: draft.rechargeDate.replace(/-/g, "/") }, input));
  }

  /** «إرسال البيانات»: the whole device (as edited so far) to WhatsApp / Telegram / anywhere. */
  async function sendDeviceData() {
    const client = clients.find((c) => c.id === draft.clientId);
    const result = await shareText(buildFullDeviceMessage(draft, client), `بيانات ${draft.name}`);
    setSendNote(result === "copied" ? "✓ نُسخت البيانات - الصقها حيث تريد" : result === "failed" ? "تعذّر الإرسال" : null);
  }
  const representativeName = (representativeId?: string) => representatives.find((r) => r.id === representativeId)?.name;
  // Shown as a small colored badge next to the plan NAME itself (rule: never the generic "نشط"
  // word standing in for the plan's own name - see extractPlanName's own doc for that bug).
  const planStatus = presentServiceStatus(effectiveServiceStatus(draft));
  const deviceCountry = countryFromIso2(draft.serviceCountry);

  function update<K extends keyof StarlinkAccountSummary>(key: K, value: StarlinkAccountSummary[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  // Tracked as its OWN state, never re-derived from draft.phone on every render - real, confirmed
  // bug this fixes: combinePhoneNumber intentionally returns "" once the local number is still
  // empty (never persists a bare country code with no digits), which - if the dial code were
  // instead derived fresh from draft.phone each time - silently forgot the operator's just-picked
  // country the moment they picked it BEFORE typing any digits (a completely natural order).
  const [phoneDialCode, setPhoneDialCode] = useState(() => splitPhoneNumber(initial.phone).dialCode);
  const [phoneLocalNumber, setPhoneLocalNumber] = useState(() => splitPhoneNumber(initial.phone).localNumber);

  function updatePhone(dialCode: string, localNumber: string) {
    setPhoneDialCode(dialCode);
    setPhoneLocalNumber(localNumber);
    update("phone", combinePhoneNumber(dialCode, localNumber));
  }

  const extraEmails = draft.extraEmails ?? [];
  // In the rep's app: the operator's other devices, known only by fingerprint (his copy).
  const knownDevices = useMemo(() => (isRepWorkspace() ? loadRepCopy()?.known : undefined), []);
  const duplicates = useMemo(
    () =>
      isView
        ? []
        : findDeviceDuplicates({ id: draft.id, name: draft.name, phone: draft.phone, expectedEmail: draft.expectedEmail, extraEmails, kitNumber: draft.kitNumber }, existingAccounts, knownDevices),
    [isView, draft.id, draft.name, draft.phone, draft.expectedEmail, extraEmails, draft.kitNumber, existingAccounts, knownDevices],
  );

  function updateExtraEmail(index: number, field: "address" | "password", value: string) {
    update("extraEmails", extraEmails.map((entry, i) => (i === index ? { ...entry, [field]: value } : entry)));
  }

  function addExtraEmail() {
    if (extraEmails.length >= 2) return;
    update("extraEmails", [...extraEmails, { address: "", password: "" }]);
  }

  function removeExtraEmail(index: number) {
    update("extraEmails", extraEmails.filter((_, i) => i !== index));
  }

  async function confirmDelete() {
    if (!account || !onDelete) return;
    if (await askDeleteCode(`هل أنت متأكد من حذف حساب "${account.name}"؟ لا يمكن التراجع عن هذا الإجراء.`)) {
      onDelete(account);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isView) return;

    // Transferring an already-linked device to a different client is a meaningful, easy-to-mistake
    // action (it moves every future statement/accounting entry with it) - a first-time link from
    // "الزبون غير محدد" needs no confirmation, only an actual change of owner does.
    if (mode === "edit" && account?.clientId && draft.clientId && account.clientId !== draft.clientId) {
      const fromName = clientName(account.clientId) ?? "الزبون الحالي";
      const toName = clientName(draft.clientId) ?? "الزبون الجديد";
      if (!window.confirm(`هل تريد نقل هذا الجهاز من "${fromName}" إلى "${toName}"؟`)) return;
    }

    // Same reasoning as the client transfer above - reassigning an already-linked device to a
    // different rep affects future commission attribution, so it gets its own confirmation.
    if (
      mode === "edit" &&
      account?.representativeId &&
      draft.representativeId &&
      account.representativeId !== draft.representativeId
    ) {
      const fromName = representativeName(account.representativeId) ?? "المندوب الحالي";
      const toName = representativeName(draft.representativeId) ?? "المندوب الجديد";
      if (!window.confirm(`هل تريد نقل هذا الجهاز من المندوب "${fromName}" إلى "${toName}"؟`)) return;
    }

    const kitBlock = kitDuplicateBlock(duplicates);
    setSaveError(kitBlock);
    if (kitBlock) return;
    if (duplicates.length > 0 && !window.confirm(duplicateQuestion(duplicates))) return;

    let renewalPlan: StarlinkAccountSummary["renewalPlan"];
    if (planSale.trim() || planCost.trim()) {
      renewalPlan = {
        saleAmount: Number(planSale),
        saleCurrency: planSaleCurrency,
        costAmount: Number(planCost),
        costCurrency: planCostCurrency.trim().toUpperCase(),
        costPending: planCostPending,
        currencyConfirmed: (initial.renewalPlan?.saleCurrency === planSaleCurrency && initial.renewalPlan?.currencyConfirmed) || undefined,
      };
      const planProblem = validateRenewalPlan(renewalPlan);
      if (planProblem) {
        setPlanError(planProblem);
        return;
      }
    }
    setPlanError(null);

    currencyGuard.ask(
      renewalPlan?.currencyConfirmed ? "" : (renewalPlan?.saleCurrency ?? ""),
      renewalPlan?.saleAmount ?? 0,
      (confirmed) => finishSave(renewalPlan && confirmed ? { ...renewalPlan, currencyConfirmed: true } : renewalPlan),
      (next) => setPlanSaleCurrency(next),
    );
  }

  function finishSave(renewalPlan: StarlinkAccountSummary["renewalPlan"]) {
    // 🏷️ the name is optional: the email, else the KIT, else «جهاز جديد»
    const trimmedExtraEmails = extraEmails
      .map((entry) => ({ address: entry.address.trim(), password: entry.password?.trim() || undefined }))
      .filter((entry) => entry.address.length > 0);

    onSave({
      ...draft,
      name: fallbackDeviceName(draft),
      phone: draft.phone?.trim() || undefined,
      expectedEmail: draft.expectedEmail?.trim() || undefined,
      expectedEmailPassword: draft.expectedEmailPassword?.trim() || undefined,
      extraEmails: trimmedExtraEmails.length > 0 ? trimmedExtraEmails : undefined,
      wifiPassword: draft.wifiPassword?.trim() || undefined,
      starlinkPassword: draft.starlinkPassword?.trim() || undefined,
      kitNumber: draft.kitNumber.trim(),
      serialNumber: draft.serialNumber.trim(),
      rechargeDate: draft.rechargeDate.replace(/-/g, "/"),
      balanceDue: draft.balanceDue.trim() || "0",
      planName: cleanPlanName(draft.planName) ?? "",
      alertReason: draft.alertReason.trim(),
      lastUpdated: "الآن",
      renewalPlan,
    });
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-dialog-title">
        <header className="dialog-header">
          <div>
            <h2 id="account-dialog-title">{title}</h2>
            <p>{isView ? "بيانات الحساب المسجلة" : "تُحفظ البيانات على هذا الجهاز في الوضع التجريبي"}</p>
          </div>
          <button className="dialog-close" type="button" onClick={onClose} aria-label="إغلاق">×</button>
        </header>

        {isView ? (
          <div className="account-info-grid">
            <div><span>اسم الزبون</span><strong>{clientName(draft.clientId) ?? "الزبون غير محدد"}</strong></div>
            <div><span>المندوب</span><strong>{representativeName(draft.representativeId) ?? "غير محدد"}</strong></div>
            <div><span>اسم الحساب / البطاقة</span><strong>{displayValue(draft.name)}</strong></div>
            {draft.starlinkAccountHolderName && (
              <div><span>الاسم من Starlink</span><strong>{draft.starlinkAccountHolderName}</strong></div>
            )}
            <div><span>رقم الهاتف</span><strong dir="ltr">{draft.phone ? `+${draft.phone}` : "—"}</strong></div>
            {storeInvoiceLines && (
              <div className="account-info-wide">
                <span>🧾 بيع من المتجر</span>
                <strong className="account-info-invoice">
                  {storeInvoiceLines.map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </strong>
              </div>
            )}
            <div>
              <span>الخطة</span>
              <strong>
                {displayValue(draft.planName)}
                {planStatus && (
                  <span className={`badge ${planStatus.className} account-info-plan-status`}>{planStatus.label}</span>
                )}
              </strong>
            </div>
            <div><span>KIT</span><strong dir="ltr">{displayValue(draft.kitNumber)}</strong></div>
            <div><span>Serial</span><strong dir="ltr">{displayValue(draft.serialNumber)}</strong></div>
            <div><span>موعد التجديد</span>{draft.rechargeDate.trim() ? <strong dir="ltr">{draft.rechargeDate}</strong> : <strong>{RENEWAL_DATE_UNREAD}</strong>}</div>
            <div><span>الرصيد المستحق لـStarlink</span><strong dir="ltr">{draft.currency}{displayValue(draft.balanceDue)}</strong></div>
            <div><span>حالة الجهاز</span><strong>{statusOptions.find((item) => item.value === draft.dishStatus)?.label ?? "—"}</strong></div>
            <div><span>حالة Wi-Fi</span><strong>{statusOptions.find((item) => item.value === draft.wifiStatus)?.label ?? "—"}</strong></div>
            {draft.accountNumber && <div><span>رقم الحساب</span><strong dir="ltr">{draft.accountNumber}</strong></div>}
            {draft.subscriptionId && <div><span>رقم الاشتراك</span><strong dir="ltr">{draft.subscriptionId}</strong></div>}
            {draft.starlinkId && <div><span>معرف Starlink</span><strong dir="ltr">{draft.starlinkId}</strong></div>}
            {draft.dataUsageGb && <div><span>إجمالي استهلاك الباقة</span><strong dir="ltr">{draft.dataUsageGb} GB</strong></div>}
            {draft.starlinkAccountEmail && (
              <div><span>البريد الإلكتروني (Starlink)</span><strong dir="ltr">{draft.starlinkAccountEmail}</strong></div>
            )}
            {draft.expectedEmail && (
              <div><span>البريد الإلكتروني الرئيسي</span><strong dir="ltr">{draft.expectedEmail}</strong></div>
            )}
            {draft.expectedEmailPassword && (
              <div><span>كلمة سر البريد الرئيسي</span><strong dir="ltr">{draft.expectedEmailPassword}</strong></div>
            )}
            {(draft.extraEmails ?? []).map((entry, index) => (
              <div key={index}>
                <span>بريد إضافي {index + 1}</span>
                <strong dir="ltr">{entry.address}{entry.password ? ` - ${entry.password}` : ""}</strong>
              </div>
            ))}
            {draft.starlinkPassword && (
              <div><span>كلمة مرور Starlink</span><strong dir="ltr">{draft.starlinkPassword}</strong></div>
            )}
            {draft.wifiPassword && (
              <div><span>كلمة سر Wi-Fi</span><strong dir="ltr">{draft.wifiPassword}</strong></div>
            )}
            {emailsMismatch(draft.expectedEmail, draft.starlinkAccountEmail) && (
              <div className="info-wide info-warning">
                <span>تحذير</span>
                <strong>البريد الإلكتروني من Starlink لا يطابق المتوقع</strong>
              </div>
            )}
            {draft.pendingCancellationDate && (
              <div className="info-wide info-notice">
                <span>ملاحظة</span>
                <strong>
                  الجهاز على وضع إيقاف الاشتراك - لن يتوقف الآن، بل سيتوقف تلقائيًا بتاريخ{" "}
                  <span dir="ltr">{draft.pendingCancellationDate}</span> ما لم يُستأنف الاشتراك من Starlink
                </strong>
              </div>
            )}
            {formatRelativeTime(draft.lastSuccessfulScanAt) && (
              <div><span>آخر مزامنة من Starlink</span><strong>{formatRelativeTime(draft.lastSuccessfulScanAt)}</strong></div>
            )}
            <div className="info-wide"><span>التنبيه</span><strong>{displayValue(draft.alertReason)}</strong></div>
          </div>
        ) : formMode === "add" && creating ? (
          // 🆕 A brand-new account: the customer, the KIT/SN on the box, and the new Outlook email
          // to make - then Microsoft's signup and «تفعيل Starlink» open, already filled in.
          <form className="account-form add-device-form" onSubmit={submitCreation}>
            <CreationToggle creating onChange={setCreating} />
            {fromKlas && (
              <div className={`seen-account${asked.length ? "" : " is-ready"}`} role="status">
                {seenNotes(seen ?? {}).map((n) => <span key={n}>{n}</span>)}
                <strong>{asked.length ? "✍️ " : ""}{askedText(asked)}</strong>
              </div>
            )}
            {lesson && onLesson && (
              <div className="creation-toggle is-three" role="tablist" aria-label="كيف يُكمل كلاص في ستارلينك">
                {(["teach", "do", "guide"] as const).map((how) => (
                  <button key={how} type="button" role="tab" aria-selected={lesson === how} className={lesson === how ? "active" : ""} onClick={() => onLesson(how)}>
                    {how === "teach" ? "🎓 أعلّمه" : how === "do" ? "🤖 وحده" : "🧭 يرشدني"}
                  </button>
                ))}
              </div>
            )}
            {lesson && (
              <p className="sync-choice-hint">
                {lesson === "do" ? "🤖 بعد «إنشاء» يُكمل كلاص الحساب في ستارلينك وحده." : lesson === "guide" ? "🧭 بعد «إنشاء» يرشدك كلاص في ستارلينك: يكتب، وأنت تضغط." : "🎓 بعد «إنشاء» علّم كلاص كيف تُكمل الحساب في ستارلينك."}
              </p>
            )}
            {/* His Oct 17 2026 order: name · phone · KIT/SN · Wi-Fi · email + its code · customer (optional) · rep. */}
            <label className={`form-field add-field add-field-name${ask("name")}`}>
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">1</b> اسم الحساب الكامل *</span>
              <input value={creationName} onChange={(e) => changeCreationName(e.target.value)} placeholder="الاسم والعائلة" autoComplete="off" />
            </label>

            <div className={`form-field add-field add-field-phone${ask("phone")}`}>
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">2</b> رقم الهاتف</span>
              <PhoneField dialCode={phoneDialCode} localNumber={phoneLocalNumber} onChange={updatePhone} placeholder="رقم الهاتف" />
              <FieldDuplicate hits={duplicates} field="phone" />
            </div>

            <label className={`form-field add-field add-field-kit${ask("kit")}`}>
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">3</b> رقم KIT أو SN *</span>
              <input dir="ltr" value={draft.kitNumber} onChange={(e) => update("kitNumber", e.target.value)} placeholder="KIT…" autoCapitalize="characters" />
              <FieldDuplicate hits={duplicates} field="kit" />
            </label>

            <label className="form-field add-field add-field-wifi">
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">4</b> كود الواي فاي</span>
              <div className="suggest-input-row">
                <input dir="ltr" value={draft.wifiPassword ?? ""} onChange={(e) => { update("wifiPassword", e.target.value); setWifiNote(""); }} placeholder="اختياري" />
                {wifiDefault && (draft.wifiPassword ?? "").trim() === wifiDefault ? (
                  <span className="suggest-again is-pinned" title="الكود الثابت">📌 ثابت</span>
                ) : (
                  <button type="button" className="suggest-again" onClick={pinWifiDefault} title="اجعله يُكتب وحده في كل حساب جديد">📌 اجعله ثابتًا</button>
                )}
              </div>
              {wifiNote && <small className="add-field-note">{wifiNote}</small>}
              <PasswordChips values={passwordSuggestions} current={draft.wifiPassword} onPick={(v) => update("wifiPassword", v)} />
            </label>

            <label className="form-field add-field add-field-email">
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">5</b> {onDomain && mailDomain ? "البريد على نطاقك (يصل إلى Gmail) *" : "البريد الجديد (أوتلوك) *"}</span>

              <div className="suggest-input-row">
                <input dir="ltr" value={draft.expectedEmail ?? ""} onChange={(e) => update("expectedEmail", e.target.value)} placeholder={mailDomain ? `name@${mailDomain}` : "name@outlook.com"} autoCapitalize="none" />
                <button type="button" className="suggest-again" onClick={anotherEmail} disabled={!emailBaseFor(creationName)} title="اقتراح آخر من الاسم">🔄 اقتراح آخر</button>
              </div>
              {mailDomain && (draft.expectedEmail ?? "").trim() && !isOnMailDomain(draft.expectedEmail, mailDomain) && (
                <small className="account-card-alert">⚠️ هذا البريد ليس على نطاقك @{mailDomain} - قد لا تستطيع الدخول إليه. استعمل «🔄 اقتراح آخر».</small>
              )}
              <FieldDuplicate hits={duplicates} field="email" />
            </label>

            <label className="form-field add-field add-field-code">
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">6</b> {onDomain && mailDomain ? "🔑 كلمة مرور Starlink *" : "كود البريد وStarlink * (8 أحرف أو أكثر)"}</span>
              {onDomain && mailDomain && (
                <small className="add-field-note">لحساب Starlink (8 أحرف أو أكثر) - تُكتب وحدها في صفحة «تعيين كلمة مرور» عند التفعيل. البريد على نطاقك لا كلمة مرور له.</small>
              )}
              <div className="suggest-input-row">
                <input dir="ltr" value={draft.expectedEmailPassword ?? ""} onChange={(e) => update("expectedEmailPassword", e.target.value)} placeholder="كلمة المرور" />
                <button type="button" className="suggest-again" onClick={anotherCode} title="كود آخر">🔄</button>
              </div>
              <PasswordChips values={passwordSuggestions} current={draft.expectedEmailPassword} onPick={(v) => update("expectedEmailPassword", v)} />
            </label>

            <div className="form-field add-field add-field-client">
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">7</b> الزبون (اختياري - يُسجَّل عليه الجهاز)</span>
              <ClientPicker clients={clients} selectedClientId={draft.clientId} onSelect={pickCreationClient} onCreateClient={createCreationClient} onUpdateClient={onUpdateClient} clientInfo={clientInfo} />
            </div>

            {!repLocked && (
            <div className={`form-field add-field add-field-rep${ask("rep")}`}>
              <span className="add-field-label"><b className="add-field-num" aria-hidden="true">8</b> المندوب</span>
              <RepresentativePicker
                representatives={representatives}
                selectedRepresentativeId={draft.representativeId}
                onSelect={(representativeId) => update("representativeId", representativeId)}
                onCreateRepresentative={onCreateRepresentative}
              />
            </div>
            )}

            {onDomain && mailDomain ? (
              <p className="creation-steps">
                📮 بعد «إنشاء» يُفتح «تفعيل Starlink» مباشرة - لا بريد يُنشأ: كل ما يصل إلى هذا العنوان يصلك في Gmail
                «بريد الرموز»، ورمز ستارلينك يُكتب منه وحده.
              </p>
            ) : (
              <p className="creation-steps">
                بعد «إنشاء»: ١- تُفتح صفحة إنشاء بريد أوتلوك مكتوبة - أكمل التحقق بيدك. ٢- بعد فتح البريد
                ننتقل إلى «تفعيل Starlink»: يُكتب KIT ويُضغط «متابعة»، ثم الاسم والبريد والهاتف - وتكمل أنت يدوياً.
              </p>
            )}

            <DuplicateWarning hits={duplicates} inline={["phone", "kit", "email"]} />
            {createError && <span className="account-card-alert ledger-form-error" role="alert">{createError}</span>}

            <div className="dialog-actions">
              <button className="dialog-secondary" type="button" onClick={onClose}>إلغاء</button>
              <button className="dialog-primary" type="submit">🆕 إنشاء</button>
            </div>
          </form>
        ) : formMode === "add" ? (
          // A new device needs only what Starlink can't tell us - the rest (KIT, plan, renewal,
          // phone...) comes from the first Starlink sync, or from "تعديل" later.
          <form className="account-form add-device-form" onSubmit={submit}>
            {!simpleRep && !repLocked && <CreationToggle creating={false} onChange={setCreating} />}
            <label className="form-field add-field add-field-email">
              <span className="add-field-label"><b aria-hidden="true">📧</b> البريد الإلكتروني الرئيسي للجهاز</span>
              <input dir="ltr" type="email" value={draft.expectedEmail ?? ""} onChange={(e) => update("expectedEmail", e.target.value)} placeholder="name@example.com" />
              <FieldDuplicate hits={duplicates} field="email" />
            </label>

            <label className="form-field add-field add-field-code">
              <span className="add-field-label"><b aria-hidden="true">🔑</b> كود البريد</span>
              <input dir="ltr" value={draft.expectedEmailPassword ?? ""} onChange={(e) => update("expectedEmailPassword", e.target.value)} placeholder="اختياري" />
              <PasswordChips values={passwordSuggestions} current={draft.expectedEmailPassword} onPick={(v) => update("expectedEmailPassword", v)} />
            </label>

            <label className="form-field add-field add-field-wifi">
              <span className="add-field-label"><b aria-hidden="true">📶</b> كود الواي فاي</span>
              <input dir="ltr" value={draft.wifiPassword ?? ""} onChange={(e) => update("wifiPassword", e.target.value)} placeholder="اختياري" />
              <PasswordChips values={passwordSuggestions} current={draft.wifiPassword} onPick={(v) => update("wifiPassword", v)} />
            </label>

            {!simpleRep && (
              <>
              <div className="form-field add-field add-field-client">
                <span className="add-field-label"><b aria-hidden="true">👤</b> الزبون</span>
                <ClientPicker
                  clients={clients}
                  selectedClientId={draft.clientId}
                  onSelect={(clientId) => update("clientId", clientId)}
                  onCreateClient={onCreateClient}
                  onUpdateClient={onUpdateClient}
                  clientInfo={clientInfo}
                />
              </div>

              {!repLocked && (
              <div className="form-field add-field add-field-rep">
                <span className="add-field-label"><b aria-hidden="true">🤝</b> المندوب</span>
                <RepresentativePicker
                  representatives={representatives}
                  selectedRepresentativeId={draft.representativeId}
                  onSelect={(representativeId) => update("representativeId", representativeId)}
                  onCreateRepresentative={onCreateRepresentative}
                />
              </div>
              )}
              </>
            )}

            <label className="form-field add-field add-field-name">
              <span className="add-field-label"><b aria-hidden="true">🏷️</b> اسم الحساب / البطاقة</span>
              {/* optional (his Nov 2 2026 ask «اسم الحساب اجعله غير ضروري»): empty = the email, else the KIT */}
              <input value={draft.name} onChange={(e) => update("name", e.target.value)} placeholder="اختياري - فارغ = الإيميل" />
              <FieldDuplicate hits={duplicates} field="name" />
            </label>

            {!simpleRep && !repLocked && (
              <label className="form-field add-field add-field-note">
                <span className="add-field-label"><b aria-hidden="true">📝</b> ملاحظة</span>
                <textarea rows={2} value={draft.alertReason} onChange={(e) => update("alertReason", e.target.value)} placeholder="اختياري" />
              </label>
            )}

            <DuplicateWarning hits={duplicates} inline={["email", "name"]} />
            {saveError && <div className="account-card-alert ledger-form-error">{saveError}</div>}

            <div className="dialog-actions">
              <button className="dialog-secondary" type="button" onClick={onClose}>إلغاء</button>
              <button className="dialog-primary" type="submit">إضافة الحساب</button>
            </div>
          </form>
        ) : repLocked ? (
          // 🔒 The rep's «تعديل»: the device's data is read-only (his Dec 20 2026 decision); only the customer - name + phone - is his to edit
          <form
            className="account-form add-device-form"
            onSubmit={(event) => {
              event.preventDefault();
              onSave({ ...draft, clientId: draft.clientId });
            }}
          >
            <div className="info-grid">
              <div><span>الجهاز</span><strong>{displayValue(draft.name)}</strong></div>
              <div><span>البريد</span><strong dir="ltr">{displayValue(draft.expectedEmail ?? null)}</strong></div>
              <div><span>KIT</span><strong dir="ltr">{displayValue(draft.kitNumber)}</strong></div>
              <div><span>البلد</span><strong>{displayValue(draft.serviceCountry ?? null)}</strong></div>
            </div>
            <p className="settings-hint">بيانات الجهاز لا تُعدَّل من هنا (يعدّلها المسؤول). يمكنك تعديل اسم الزبون ورقمه، أو ربط الجهاز بزبون.</p>
            <div className="form-field add-field add-field-client">
              <span className="add-field-label"><b aria-hidden="true">👤</b> الزبون</span>
              <ClientPicker
                clients={clients}
                selectedClientId={draft.clientId}
                onSelect={(clientId) => update("clientId", clientId)}
                onCreateClient={onCreateClient}
                onUpdateClient={onUpdateClient}
                clientInfo={clientInfo}
              />
            </div>
            <div className="dialog-actions">
              <button className="dialog-secondary" type="button" onClick={onClose}>إلغاء</button>
              <button className="dialog-primary" type="submit">حفظ</button>
            </div>
          </form>
        ) : (
          // تعديل الحساب: the same colored fields as "إضافة", plus what Starlink reported about
          // the device; rarely-edited extras stay folded under "المزيد".
          <form className="account-form add-device-form" onSubmit={submit}>
            <label className="form-field add-field add-field-email">
              <span className="add-field-label"><b aria-hidden="true">📧</b> البريد الإلكتروني الرئيسي للجهاز</span>
              <input dir="ltr" type="email" value={draft.expectedEmail ?? ""} onChange={(e) => update("expectedEmail", e.target.value)} placeholder="name@example.com" />
              <FieldDuplicate hits={duplicates} field="email" />
            </label>

            <label className="form-field add-field add-field-half add-field-code">
              <span className="add-field-label"><b aria-hidden="true">🔑</b> كود البريد</span>
              <input dir="ltr" value={draft.expectedEmailPassword ?? ""} onChange={(e) => update("expectedEmailPassword", e.target.value)} placeholder="اختياري" />
              <PasswordChips values={passwordSuggestions} current={draft.expectedEmailPassword} onPick={(v) => update("expectedEmailPassword", v)} />
            </label>

            <label className="form-field add-field add-field-half add-field-wifi">
              <span className="add-field-label"><b aria-hidden="true">📶</b> كود الواي فاي</span>
              <input dir="ltr" value={draft.wifiPassword ?? ""} onChange={(e) => update("wifiPassword", e.target.value)} placeholder="اختياري" />
              <PasswordChips values={passwordSuggestions} current={draft.wifiPassword} onPick={(v) => update("wifiPassword", v)} />
            </label>

            <label className="form-field add-field add-field-code">
              <span className="add-field-label"><b aria-hidden="true">🔐</b> كلمة مرور Starlink (إن كانت غير الكودين)</span>
              <input dir="ltr" value={draft.starlinkPassword ?? ""} onChange={(e) => update("starlinkPassword", e.target.value)} placeholder="اختياري - تُحفظ وحدها حين تتغيّر" />
              <PasswordChips values={passwordSuggestions} current={draft.starlinkPassword} onPick={(v) => update("starlinkPassword", v)} />
            </label>

            {!simpleRep && (
              <>
              <div className="form-field add-field add-field-client">
                <span className="add-field-label"><b aria-hidden="true">👤</b> الزبون</span>
                <ClientPicker
                  clients={clients}
                  selectedClientId={draft.clientId}
                  onSelect={(clientId) => update("clientId", clientId)}
                  onCreateClient={onCreateClient}
                  onUpdateClient={onUpdateClient}
                  clientInfo={clientInfo}
                />
              </div>

              {!repLocked && (
              <div className="form-field add-field add-field-rep">
                <span className="add-field-label"><b aria-hidden="true">🤝</b> المندوب</span>
                <RepresentativePicker
                  representatives={representatives}
                  selectedRepresentativeId={draft.representativeId}
                  onSelect={(representativeId) => update("representativeId", representativeId)}
                  onCreateRepresentative={onCreateRepresentative}
                />
              </div>
              )}
              </>
            )}

            <label className="form-field add-field add-field-name">
              <span className="add-field-label"><b aria-hidden="true">🏷️</b> اسم الحساب / البطاقة</span>
              {/* optional (his Nov 2 2026 ask «اسم الحساب اجعله غير ضروري»): empty = the email, else the KIT */}
              <input value={draft.name} onChange={(e) => update("name", e.target.value)} placeholder="اختياري - فارغ = الإيميل" />
              <FieldDuplicate hits={duplicates} field="name" />
            </label>

            <p className="add-section-title">🛰️ من Starlink</p>

            <div className="form-field add-field add-field-slname">
              <span className="add-field-label"><b aria-hidden="true">🪪</b> الاسم من الجهاز</span>
              <div className="add-field-value">{draft.starlinkAccountHolderName || "— يُقرأ من Starlink"}</div>
            </div>

            <div className="form-field add-field add-field-half add-field-country">
              <span className="add-field-label"><b aria-hidden="true">🌍</b> الدولة</span>
              <div className="add-field-value">
                {deviceCountry ? `${countryFlag(draft.serviceCountry)} ${deviceCountry.country}` : draft.serviceCountry || "—"}
              </div>
            </div>

            <label className="form-field add-field add-field-half add-field-date">
              <span className="add-field-label"><b aria-hidden="true">📅</b> موعد التجديد</span>
              <DateInput value={inputDate(draft.rechargeDate)} onChange={(e) => update("rechargeDate", e.target.value)} />
            </label>

            <label className="form-field add-field add-field-plan">
              <span className="add-field-label"><b aria-hidden="true">📡</b> الخطة المفعّلة</span>
              <input value={cleanPlanName(draft.planName) ?? ""} onChange={(e) => update("planName", e.target.value)} placeholder="مثال: التجوال - غير محدود" />
            </label>

            <label className="form-field add-field add-field-kit">
              <span className="add-field-label"><b aria-hidden="true">🔢</b> KIT</span>
              <input dir="ltr" value={draft.kitNumber} onChange={(e) => update("kitNumber", e.target.value)} placeholder="KIT…" />
              <FieldDuplicate hits={duplicates} field="kit" />
            </label>

            <label className="form-field add-field add-field-sn">
              <span className="add-field-label"><b aria-hidden="true">🔖</b> SN</span>
              <input dir="ltr" value={draft.serialNumber} onChange={(e) => update("serialNumber", e.target.value)} placeholder="Serial…" />
            </label>

            <label className="form-field add-field add-field-sub">
              <span className="add-field-label"><b aria-hidden="true">🧾</b> رقم الاشتراك</span>
              <input dir="ltr" value={draft.subscriptionId ?? ""} onChange={(e) => update("subscriptionId", e.target.value)} placeholder="SL-…" />
            </label>

            <label className="form-field add-field add-field-note">
              <span className="add-field-label"><b aria-hidden="true">📝</b> ملاحظة</span>
              <textarea rows={2} value={draft.alertReason} onChange={(e) => update("alertReason", e.target.value)} placeholder="اختياري" />
            </label>

            {draft.dotTrace && (
              <p className="dot-trace" dir="ltr">🔍 {draft.dotTrace}</p>
            )}

            <DuplicateWarning hits={duplicates} inline={["email", "name", "kit"]} />

            <details className="add-more">
              <summary>⚙️ المزيد: رقم الهاتف، بريد إضافي، السعر الشهري، بطاقة الدفع</summary>
              <div className="add-more-body">
            <label className="form-field form-wide">
              <span>💳 بطاقة الدفع لـ Starlink (KAST)</span>
              <select value={draft.paymentCardLast4 ?? ""} onChange={(e) => update("paymentCardLast4", e.target.value || undefined)}>
                <option value="">— غير محددة —</option>
                {paymentCards.map((card) => (
                  <option key={card.id} value={card.last4}>{cardLabel(card)}</option>
                ))}
                {draft.paymentCardLast4 && !paymentCards.some((c) => c.last4 === draft.paymentCardLast4) && (
                  <option value={draft.paymentCardLast4}>•{draft.paymentCardLast4}</option>
                )}
              </select>
              {paymentCards.length === 0 && <small className="settings-hint">أضف بطاقاتك من «ستارلينك والبطاقة» ← «بطاقاتي».</small>}
            </label>
            <div className="form-field form-wide">
              <span>رقم الهاتف (واتساب)</span>
              <PhoneField dialCode={phoneDialCode} localNumber={phoneLocalNumber} onChange={updatePhone} placeholder="رقم الهاتف" />
            </div>
            <div className="form-field form-wide">
              <span>بريد إلكتروني إضافي (حتى بريدين إضافيين، أي 3 بريدات كحد أقصى للجهاز)</span>
              <div className="extra-emails-list">
                {extraEmails.map((entry, index) => (
                  <div className="extra-email-row" key={index}>
                    <input
                      dir="ltr"
                      type="email"
                      value={entry.address}
                      onChange={(e) => updateExtraEmail(index, "address", e.target.value)}
                      placeholder="بريد إضافي"
                    />
                    <input
                      dir="ltr"
                      value={entry.password ?? ""}
                      onChange={(e) => updateExtraEmail(index, "password", e.target.value)}
                      placeholder="كلمة السر"
                    />
                    <button type="button" className="ledger-entry-delete" onClick={() => removeExtraEmail(index)} aria-label="حذف البريد الإضافي">×</button>
                  </div>
                ))}
              </div>
              {extraEmails.length < 2 && (
                <button type="button" className="text-action" onClick={addExtraEmail}>+ إضافة بريد آخر</button>
              )}
            </div>
            <fieldset className="form-field form-wide renewal-plan-fields">
              <legend>💰 السعر الشهري الثابت</legend>
              <div className="renewal-plan-row">
                <label className="renewal-plan-field">
                  <span>سعر البيع للزبون</span>
                  <input
                    type="text" inputMode="decimal"
                    min="0"
                    step="0.01"
                    dir="ltr"
                    placeholder="0"
                    value={planSale}
                    onChange={(e) => setPlanSale(e.target.value)}
                  />
                </label>
                <label className="renewal-plan-field">
                  <span>عملة البيع</span>
                  <select value={planSaleCurrency} onChange={(e) => setPlanSaleCurrency(e.target.value)}>
                    {LEDGER_CURRENCIES.map((c) => (
                      <option key={c} value={c}>{LEDGER_CURRENCY_LABELS[c]} ({c})</option>
                    ))}
                  </select>
                </label>
              </div>
              <CurrencyBanner expected={expectedCurrency} chosen={planSale.trim() ? planSaleCurrency : ""} amount={Number(planSale)} />
              <div className="renewal-plan-row">
                <label className="renewal-plan-field">
                  <span>تكلفة Starlink</span>
                  <input
                    type="text" inputMode="decimal"
                    min="0"
                    step="0.01"
                    dir="ltr"
                    placeholder="0"
                    value={planCost}
                    onChange={(e) => setPlanCost(e.target.value)}
                  />
                </label>
                <label className="renewal-plan-field">
                  <span>عملة التكلفة</span>
                  <select value={planCostCurrency} onChange={(e) => setPlanCostCurrency(e.target.value)}>
                    {!costCurrency && <option value={planCostCurrency}>{planCostCurrency || "اختر"}</option>}
                    {costCurrencies.map((c) => (
                      <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
                    ))}
                  </select>
                </label>
              </div>
              {costCurrency && costCurrency.code !== "USD" && (
                <small className="renewal-plan-rate">
                  سعر الصرف: <bdi dir="ltr">1 USD = {formatAmount(costCurrency.rateFromUsd)} {costCurrency.code}</bdi>
                  {Number(planCost) > 0 && (
                    <>
                      {" "}· التكلفة ≈ <bdi dir="ltr">{formatAmount(Number(planCost) / costCurrency.rateFromUsd)} USD</bdi>
                    </>
                  )}
                </small>
              )}
              {!costCurrency && planCostCurrency && (
                <small className="account-card-alert">عملة {planCostCurrency} غير مسجّلة - أضفها من صفحة العملات</small>
              )}
              <div className="renewal-plan-field">
                <span>تكلفة Starlink عند التجديد</span>
                <div className="renewal-cost-status" role="radiogroup" aria-label="تكلفة Starlink عند التجديد">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!planCostPending}
                    className={`renewal-cost-option${!planCostPending ? " renewal-cost-option-active" : ""}`}
                    onClick={() => setPlanCostPending(false)}
                  >
                    ✓ مدفوعة
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={planCostPending}
                    className={`renewal-cost-option renewal-cost-option-d${planCostPending ? " renewal-cost-option-active" : ""}`}
                    onClick={() => setPlanCostPending(true)}
                  >
                    D لم تُدفع بعد
                  </button>
                </div>
              </div>
              <small className="settings-hint">
                عند الضغط على "تجديد" تُسجَّل الشحنة تلقائيًا بهذا السعر وبأسعار الصرف الحالية (ويمكنك تغيير ✓/D وقتها). اتركه فارغًا للتسجيل اليدوي.
              </small>
              {planError && <span className="account-card-alert ledger-form-error">{planError}</span>}
            </fieldset>
              </div>
            </details>

            <button type="button" className="dialog-secondary account-send-data" onClick={() => void sendDeviceData()}>
              📤 إرسال بيانات الجهاز كاملة
            </button>
            {sendNote && <span className="settings-hint">{sendNote}</span>}

            {saveError && <div className="account-card-alert ledger-form-error">{saveError}</div>}
            <div className="dialog-actions">
              {onDelete && (
                <button className="dialog-danger" type="button" onClick={confirmDelete}>حذف الحساب</button>
              )}
              <button className="dialog-secondary" type="button" onClick={onClose}>إلغاء</button>
              <button className="dialog-primary" type="submit">حفظ التعديل</button>
            </div>
          </form>
        )}

        {isView && (
          <div className="dialog-actions form-wide">
            {onDelete && !repLocked && <button className="dialog-danger" type="button" onClick={confirmDelete}>حذف الحساب</button>}
            <button className="dialog-primary dialog-done" type="button" onClick={onClose}>تم</button>
          </div>
        )}
        {currencyGuard.modal}
      </section>
    </div>
  );
}

/** The most used passwords as one-tap chips under a password field (not the one already in it). */
/** «➕ جهاز موجود» / «🆕 إنشاء حساب جديد» at the top of «إضافة حساب جديد». */
function CreationToggle({ creating, onChange }: { creating: boolean; onChange: (creating: boolean) => void }) {
  return (
    <div className="creation-toggle" role="tablist">
      <button type="button" role="tab" aria-selected={!creating} className={creating ? "" : "active"} onClick={() => onChange(false)}>➕ جهاز له حساب</button>
      <button type="button" role="tab" aria-selected={creating} className={creating ? "active" : ""} onClick={() => onChange(true)}>🆕 إنشاء حساب جديد</button>
    </div>
  );
}

/** The most used passwords, as a translucent list that floats under the field only while it is
 * tapped (focused) - hidden otherwise, so the form stays short. Narrowed by what is typed. */
function PasswordChips({ values, current, onPick }: { values: string[]; current?: string; onPick: (value: string) => void }) {
  const typed = (current ?? "").trim().toLowerCase();
  const shown = values.filter((v) => v.toLowerCase() !== typed && (!typed || v.toLowerCase().includes(typed)));
  if (shown.length === 0) return null;
  return (
    <span className="password-chips" role="listbox" aria-label="كلمات مرور مقترحة">
      {shown.map((v) => (
        <button
          key={v}
          type="button"
          role="option"
          aria-selected={false}
          className="password-chip"
          dir="ltr"
          // Keeps the field focused (the list would close before the tap lands).
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            onPick(v);
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          🔑 {v}
        </button>
      ))}
    </span>
  );
}
