// 🌐 The customers' page: «#j.…» = the request forms, «#v.…» = one customer's «حسابي». Talks only to the owner's
// portal Firebase project (REST, no sign-in): a request is sealed here with his public key before it leaves the phone.
import { cleanRequest, firestoreDocUrl, openView, readHash, sealForOwner } from "./portal.js";

const app = document.getElementById("app");
const link = readHash(location.hash);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const biz = () => (link && link.data.n) || "STAR NET";

/** The WhatsApp numbers he published (international digits): Mauritania `a`, Mali `m`. */
function waNumbers() {
  const d = (link && link.data) || {};
  return [
    d.a && { n: d.a, label: "🇲🇷 موريتانيا", show: `+${d.a}` },
    d.m && { n: d.m, label: "🇲🇱 مالي", show: `+${d.m}` },
  ].filter(Boolean);
}
const waHref = (n, text) => `https://wa.me/${n}?text=${encodeURIComponent(text)}`;

/** The page: a hero (brand + a title and a line), then the content; a floating WhatsApp button when he gave a number. */
function shell(inner, hero = {}) {
  const name = esc(biz());
  document.title = biz();
  const nums = waNumbers();
  const fab = nums.length && view !== "shop" ? `<a class="fab" href="${waHref(nums[0].n, `السلام عليكم، أريد الاستفسار - ${biz()}`)}" target="_blank" rel="noopener"><span aria-hidden="true">💬</span>واتساب</a>` : "";
  app.innerHTML = `<div class="hero"><div class="brand"><div class="logo" aria-hidden="true">📡</div><div><h1>${name}</h1><p class="tag">خدمات ستارلينك</p></div></div>${hero.title ? `<h2>${hero.title}</h2>` : ""}${hero.lead ? `<p class="lead">${hero.lead}</p>` : ""}</div>${inner}${fab}`;
  window.scrollTo(0, 0);
}

/** Welcome: three big choices - register a device he has, a new device, or WhatsApp - then how it works. */
function landing() {
  view = "landing";
  const nums = waNumbers();
  const wa = nums.length
    ? `<h2 class="sec">💬 تواصل معنا مباشرة</h2>${nums.map((x) => `<a class="pick wa" href="${waHref(x.n, `السلام عليكم، أريد الاستفسار - ${biz()}`)}" target="_blank" rel="noopener"><span class="ic" aria-hidden="true">💬</span><span><b>واتساب ${x.label}</b><small><bdi dir="ltr">${esc(x.show)}</bdi></small></span><span class="go" aria-hidden="true">‹</span></a>`).join("")}`
    : "";
  shell(
    `<h2 class="sec">ماذا تريد أن تفعل؟</h2>
    ${catalog ? `<button type="button" class="pick" id="shopbtn"><span class="ic" aria-hidden="true">🛍️</span><span><b>تسوّق من متجرنا</b><small>أجهزة وإكسسوارات - ادفع بتحويل وأرسل رقم العملية</small></span><span class="go" aria-hidden="true">‹</span></button>` : ""}
    <button type="button" class="pick" data-kind="existing"><span class="ic" aria-hidden="true">📡</span><span><b>عندي جهاز ستارلينك</b><small>سجّل جهازك عندنا لنتابع اشتراكك وتجديده</small></span><span class="go" aria-hidden="true">‹</span></button>
    <button type="button" class="pick" data-kind="new"><span class="ic" aria-hidden="true">🆕</span><span><b>جهاز جديد أريد تفعيله</b><small>أرسل رقم KIT أو SN الذي على العلبة</small></span><span class="go" aria-hidden="true">‹</span></button>
    ${wa}
    <h2 class="sec">كيف يعمل؟</h2>
    <div class="steps"><div class="step"><i>1</i>تسجّل بياناتك</div><div class="step"><i>2</i>نراجع طلبك</div><div class="step"><i>3</i>نتواصل معك</div></div>
    <p class="note">🔒 بياناتك تُقفَل على هاتفك قبل أن تُرسل، ولا يقرؤها إلا ${esc(biz())}.</p>`,
    { title: "أهلًا بك 👋", lead: "سجّل جهازك أو فعّل جهازًا جديدًا في دقيقة، ونردّ عليك بسرعة." },
  );
  for (const b of app.querySelectorAll(".pick[data-kind]")) b.addEventListener("click", () => form(b.dataset.kind));
  const sb = app.querySelector("#shopbtn");
  if (sb) sb.addEventListener("click", shop);
}

function fail(text) {
  shell(`<div class="card"><p>${esc(text)}</p></div>`, { title: "عذرًا" });
}

function digitsLatin(s) {
  return String(s).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
}


// ---- 🛍️ the shop: his store's products (published as one public document), a cart, and a sealed order ----

let catalog = null;
let view = "landing";
const cart = {};

async function loadCatalog() {
  if (catalog !== null) return catalog;
  try {
    const res = await fetch(firestoreDocUrl(link.data.p, `portal/${link.data.s}/catalog/items`, link.data.k));
    if (!res.ok) return (catalog = false);
    const doc = await res.json();
    const c = JSON.parse(doc.fields.c.stringValue);
    catalog = c && Array.isArray(c.items) && c.items.length ? c : false;
  } catch {
    catalog = false;
  }
  return catalog;
}

const money = (n, cur) => `<bdi dir="ltr">${esc(Number(n).toLocaleString("en"))}</bdi> ${esc((catalog && catalog.cur[cur]) || cur)}`;
const cartCount = () => Object.values(cart).reduce((a, q) => a + q, 0);
const cartCurrency = () => {
  const id = Object.keys(cart).find((k) => cart[k] > 0);
  const it = id && catalog.items.find((x) => x.i === id);
  return it ? it.c : "";
};
const cartItems = () => catalog.items.filter((x) => cart[x.i] > 0).map((x) => ({ i: x.i, n: x.n, q: cart[x.i], p: x.p, c: x.c }));
const cartTotal = () => cartItems().reduce((a, x) => a + x.p * x.q, 0);

function shop() {
  view = "shop";
  const cur = cartCurrency();
  const cards = catalog.items
    .map((x) => {
      const q = cart[x.i] || 0;
      const other = cur && x.c !== cur;
      return `<div class="prod"><div class="ph">${x.img ? `<img src="${esc(x.img)}" alt="">` : "📦"}</div><b>${esc(x.n)}</b><span class="pr">${money(x.p, x.c)}</span><div class="qty"><button type="button" data-a="m" data-i="${esc(x.i)}" aria-label="أنقص" ${q ? "" : "disabled"}>−</button><span>${q}</span><button type="button" data-a="p" data-i="${esc(x.i)}" aria-label="زِد" ${other || q >= x.s ? "disabled" : ""}>+</button></div>${other ? `<small class="muted">عملة مختلفة - اطلبه في طلب منفصل</small>` : ""}</div>`;
    })
    .join("");
  const n = cartCount();
  shell(
    `<button type="button" class="back" id="back">› رجوع</button><div class="grid">${cards}</div>${n ? `<div class="cartbar"><button type="button" id="go">🛒 السلة (${n}) · ${money(cartTotal(), cur)} ← إتمام الشراء</button></div>` : ""}`,
    { title: "🛍️ متجرنا", lead: "اختر ما تريد، وادفع بتحويل ثم اكتب رقم العملية." },
  );
  window.scrollTo(0, 0);
  app.querySelector("#back").addEventListener("click", landing);
  for (const b of app.querySelectorAll(".qty button")) {
    b.addEventListener("click", () => {
      const it = catalog.items.find((x) => x.i === b.dataset.i);
      const q = (cart[it.i] || 0) + (b.dataset.a === "p" ? 1 : -1);
      if (q > 0) cart[it.i] = Math.min(q, it.s);
      else delete cart[it.i];
      const y = window.scrollY;
      shop();
      window.scrollTo(0, y);
    });
  }
  const go = app.querySelector("#go");
  if (go) go.addEventListener("click", checkout);
}

/** A photo → a JPEG data URL of at most ~380 KB (the longest side 1200 px, quality lowered until it fits). */
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      let q = 0.8;
      let out = c.toDataURL("image/jpeg", q);
      while (out.length > 380000 && q > 0.3) {
        q -= 0.1;
        out = c.toDataURL("image/jpeg", q);
      }
      out.length > 560000 ? reject(new Error("big")) : resolve(out);
    };
    img.onerror = () => reject(new Error("img"));
    img.src = url;
  });
}

function checkout(prefill = {}) {
  view = "checkout";
  const items = cartItems();
  const cur = cartCurrency();
  const ways = catalog.pay || [];
  const rows = items.map((x) => `<div class="sumrow"><span>${esc(x.n)} × ${x.q}</span><span>${money(x.p * x.q, x.c)}</span></div>`).join("");
  shell(
    `<button type="button" class="back" id="back">› المتجر</button>
    <form class="card" id="f" novalidate>
      <h2 class="card-t">🧾 طلبك</h2>${rows}<div class="sumrow tot"><span>المجموع</span><span>${money(cartTotal(), cur)}</span></div>
      <label for="name">الاسم الكامل</label><input id="name" autocomplete="name" maxlength="80" value="${esc(prefill.name)}">
      <label for="phone">رقم الهاتف (واتساب)</label><input id="phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" maxlength="30" value="${esc(prefill.phone)}">
      <label>طريقة الدفع</label>
      ${ways.length ? ways.map((w, i) => `<label class="way ${i === 0 ? "sel" : ""}"><input type="radio" name="m" value="${esc(w.id)}" ${i === 0 ? "checked" : ""}><span><b>${esc(w.icon)} ${esc(w.label)}</b><small>حوّل إلى: <bdi dir="ltr">${esc(w.account)}</bdi>${w.name ? ` · ${esc(w.name)}` : ""}</small></span></label>`).join("") : `<p class="hint">لم تُحدَّد طرق الدفع بعد - راسلنا على واتساب.</p>`}
      <label for="ref">رقم العملية <span class="opt">(الذي يصلك بعد التحويل)</span></label><input id="ref" dir="ltr" autocomplete="off" maxlength="60">
      <p class="hint">لكل تحويل رقم لا يُقبل إلا مرة واحدة.</p>
      <label for="proof">صورة الدفع <span class="opt">(اختياري)</span></label><input id="proof" type="file" accept="image/*"><img id="prev" class="proofprev" alt="" hidden>
      <button class="send" type="submit">إرسال الطلب</button><div id="err" class="err" hidden></div>
    </form>`,
    { title: "إتمام الشراء", lead: "حوّل المبلغ ثم أرسل رقم العملية." },
  );
  app.querySelector("#back").addEventListener("click", shop);
  const f = app.querySelector("#f");
  let proof = "";
  f.addEventListener("input", () => { app.querySelector("#err").hidden = true; });
  for (const r of f.querySelectorAll('input[name="m"]')) r.addEventListener("change", () => { for (const l of f.querySelectorAll(".way")) l.classList.toggle("sel", l.querySelector("input").checked); });
  f.querySelector("#proof").addEventListener("change", async (ev) => {
    const err = app.querySelector("#err");
    const prev = app.querySelector("#prev");
    proof = "";
    prev.hidden = true;
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try {
      proof = await compressImage(file);
      prev.src = proof;
      prev.hidden = false;
      err.hidden = true;
    } catch {
      err.hidden = false;
      err.textContent = "تعذّر قراءة الصورة - جرّب صورة أخرى أو أرسلها لنا على واتساب.";
    }
  });
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const err = app.querySelector("#err");
    const val = (id) => f.querySelector(`#${id}`).value;
    const m = f.querySelector('input[name="m"]:checked');
    const req = cleanRequest({ kind: "order", name: val("name"), phone: digitsLatin(val("phone")), items: items.map(({ i, n, q, p }) => ({ i, n, q, p })), currency: cur, total: cartTotal(), method: m ? m.value : "", ref: digitsLatin(val("ref")).trim(), proof });
    const ref = digitsLatin(val("ref")).replace(/[^0-9A-Za-z]/g, "");
    if (!val("name").trim()) { err.hidden = false; err.textContent = "اكتب اسمك الكامل."; return; }
    if (digitsLatin(val("phone")).replace(/\D/g, "").length < 6) { err.hidden = false; err.textContent = "اكتب رقم هاتفك لنتواصل معك."; return; }
    if (!m) { err.hidden = false; err.textContent = "اختر طريقة الدفع."; return; }
    if (ref.length < 4) { err.hidden = false; err.textContent = "اكتب رقم العملية كما وصلك بعد التحويل."; return; }
    if (!req) { err.hidden = false; err.textContent = "تعذّر تجهيز الطلب - راجع البيانات."; return; }
    const btn = f.querySelector("button.send");
    btn.disabled = true;
    btn.textContent = "⏳ جارِ الإرسال…";
    err.hidden = true;
    try {
      const sealed = await sealForOwner(link.data.e, { ...req, sentAt: new Date().toISOString() });
      const res = await fetch(firestoreDocUrl(link.data.p, `portal/${link.data.s}/requests`, link.data.k), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { c: { stringValue: sealed } } }),
      });
      if (!res.ok) throw new Error(String(res.status));
      for (const k of Object.keys(cart)) delete cart[k];
      const nums = waNumbers();
      const chat = nums.length ? `<a class="pick wa" href="${waHref(nums[0].n, `السلام عليكم، أنا ${req.name}، أرسلت طلب شراء الآن (رقم العملية ${req.ref}) - ${biz()}`)}" target="_blank" rel="noopener"><span class="ic" aria-hidden="true">💬</span><span><b>أخبرنا على واتساب</b><small>لنؤكد الدفع ونجهّز طلبك أسرع</small></span><span class="go" aria-hidden="true">‹</span></a>` : "";
      shell(`<div class="card ok"><div class="big">✅</div><h2>وصل طلبك</h2><p>شكرًا ${esc(req.name)}، سنتأكد من التحويل ونتواصل معك قريبًا.</p></div>${chat}`, { title: "تم ✅" });
      view = "done";
    } catch {
      btn.disabled = false;
      btn.textContent = "إرسال الطلب";
      err.hidden = false;
      err.textContent = "لم يُرسل - تأكد من الإنترنت وحاول مرة أخرى.";
    }
  });
}

// ---- requests ----

function form(kind, prefill = {}) {
  const existing = kind === "existing";
  shell(
    `<button type="button" class="back" id="back">› رجوع</button>
    <p class="sub">${existing ? "اكتب بيانات حساب ستارلينك لجهازك." : "اكتب رقم KIT أو SN لجهازك الجديد."}</p>
    <form class="card" id="f" novalidate>
      <label for="name">الاسم الكامل</label>
      <input id="name" name="name" autocomplete="name" required maxlength="80" value="${esc(prefill.name)}">
      <label for="phone">رقم الهاتف <span class="opt">(اختياري)</span></label>
      <input id="phone" name="phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" maxlength="30" value="${esc(prefill.phone)}">
      ${
        existing
          ? `<label for="email">إيميل حساب ستارلينك</label>
      <input id="email" name="email" type="email" dir="ltr" inputmode="email" autocomplete="email" required maxlength="120">
      <label for="emailCode">كود البريد <span class="opt">(كلمة سر الإيميل)</span></label>
      <input id="emailCode" name="emailCode" dir="ltr" autocomplete="off" maxlength="120">
      <label for="wifiCode">كود الواي فاي</label>
      <input id="wifiCode" name="wifiCode" dir="ltr" autocomplete="off" maxlength="120">
      <p class="hint">🔒 تُقفَل بياناتك على هاتفك ولا يقرؤها إلا ${esc(biz())}.</p>`
          : `<label for="kit">رقم KIT أو SN</label>
      <input id="kit" name="kit" dir="ltr" autocomplete="off" required maxlength="60" placeholder="KIT… / SN">
      <p class="hint">تجده على علبة الجهاز أو على ملصق خلف الطبق.</p>`
      }
      <button class="send" type="submit">إرسال الطلب</button>
      <div id="err" class="err" hidden></div>
    </form>`,
    { title: existing ? "سجّل جهازك" : "فعّل جهازك الجديد", lead: "نراجع طلبك ونتواصل معك." },
  );
  app.querySelector("#back").addEventListener("click", landing);
  const f = app.querySelector("#f");
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const err = app.querySelector("#err");
    const val = (id) => (f.querySelector(`#${id}`) ? f.querySelector(`#${id}`).value : "");
    const req = cleanRequest({ kind, name: val("name"), phone: digitsLatin(val("phone")), email: val("email"), emailCode: val("emailCode"), wifiCode: val("wifiCode"), kit: digitsLatin(val("kit")) });
    if (!req) {
      err.hidden = false;
      err.textContent = !val("name").trim() ? "اكتب اسمك الكامل." : existing ? "اكتب إيميلًا صحيحًا مثل name@gmail.com" : "اكتب رقم KIT أو SN.";
      return;
    }
    const btn = f.querySelector("button.send");
    btn.disabled = true;
    btn.textContent = "⏳ جارِ الإرسال…";
    err.hidden = true;
    try {
      const sealed = await sealForOwner(link.data.e, { ...req, sentAt: new Date().toISOString() });
      const res = await fetch(firestoreDocUrl(link.data.p, `portal/${link.data.s}/requests`, link.data.k), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { c: { stringValue: sealed } } }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const nums = waNumbers();
      const chat = nums.length ? `<a class="pick wa" href="${waHref(nums[0].n, `السلام عليكم، أنا ${req.name}، أرسلت طلبي الآن من الرابط - ${biz()}`)}" target="_blank" rel="noopener"><span class="ic" aria-hidden="true">💬</span><span><b>تابع معنا على واتساب</b><small>أخبرنا أنك أرسلت الطلب لنراجعه أسرع</small></span><span class="go" aria-hidden="true">‹</span></a>` : "";
      shell(`<div class="card ok"><div class="big">✅</div><h2>وصل طلبك</h2><p>شكرًا ${esc(req.name)}، سنراجعه ونتواصل معك قريبًا.</p></div>${chat}<p style="text-align:center"><button type="button" class="link" id="again">إرسال طلب آخر</button></p>`, { title: "تم ✅" });
      app.querySelector("#again").addEventListener("click", () => form(kind, { name: req.name, phone: req.phone }));
    } catch {
      btn.disabled = false;
      btn.textContent = "إرسال الطلب";
      err.hidden = false;
      err.textContent = "لم يُرسل - تأكد من الإنترنت وحاول مرة أخرى.";
    }
  });
}

// ---- «حسابي» ----

/** "+ 12,000 أوقية" → the signed number kept left-to-right, the currency after it. */
function amountHtml(text) {
  const m = String(text).match(/^([+-]?\s?[\d,.]+)\s+(.+)$/);
  return m ? `<bdi dir="ltr">${esc(m[1].replace(/\s/g, ""))}</bdi> ${esc(m[2])}` : esc(text);
}

function daysText(d) {
  if (!d.renewal) return d.status.includes("لم يُفعَّل") ? "" : "موعد التجديد: لم يُقرأ بعد";
  const day = d.renewal.replace(/-/g, "/");
  if (d.daysLeft === null || d.daysLeft <= 0) return `⛔ انتهى الاشتراك - موعده كان <bdi dir="ltr">${esc(day)}</bdi>`;
  if (d.daysLeft === 1) return `⏰ ينتهي الليلة (<bdi dir="ltr">${esc(day)}</bdi>)`;
  return `🗓️ التجديد يوم <bdi dir="ltr">${esc(day)}</bdi> - بعد ${d.daysLeft - 1} يوم`;
}

async function account() {
  const { p, k, s, t, x } = link.data;
  let res;
  try {
    res = await fetch(firestoreDocUrl(p, `portal/${s}/views/${t}`, k));
  } catch {
    return fail("لا يوجد اتصال بالإنترنت - حاول بعد قليل.");
  }
  if (res.status === 404 || res.status === 403) return fail("هذا الرابط لم يعد يعمل - اطلب رابطًا جديدًا.");
  if (!res.ok) return fail("تعذّر الفتح الآن - حاول بعد قليل.");
  let v;
  try {
    const doc = await res.json();
    v = await openView(x, doc.fields.c.stringValue);
  } catch {
    return fail("هذا الرابط لم يعد يعمل - اطلب رابطًا جديدًا.");
  }
  if (v.business) link.data.n = v.business;
  const owed = v.owed.length
    ? `<div class="owed">💰 عليك: ${v.owed.map((o) => `<bdi>${esc(o)}</bdi>`).join(" + ")}</div>`
    : `<div class="owed zero">✓ لا شيء عليك</div>`;
  const credit = v.credit.length ? `<p class="muted">لك عندنا: ${v.credit.map((o) => `<bdi>${esc(o)}</bdi>`).join(" + ")}</p>` : "";
  const devices = v.devices.length
    ? v.devices
        .map((d) => `<div class="dev"><b>🛰️ ${esc(d.name)}</b><span>${esc(d.status)}</span>${daysText(d) ? `<br><span class="muted">${daysText(d)}</span>` : ""}${d.price ? `<br><span class="muted">سعر التجديد: <bdi>${esc(d.price)}</bdi></span>` : ""}</div>`)
        .join("")
    : `<p class="muted">لا يوجد جهاز مسجّل باسمك بعد.</p>`;
  const rows = v.rows.length
    ? `<div class="card"><h2 class="card-t">🧾 آخر العمليات</h2>${v.rows
        .map((r) => `<div class="row"><span class="l">${esc(r.label)}<br><span class="muted"><bdi dir="ltr">${esc(r.date.replace(/-/g, "/"))}</bdi></span></span><span class="a ${r.paid ? "paid" : ""}">${amountHtml(r.amount)}</span></div>`)
        .join("")}</div>`
    : "";
  const at = new Date(v.at);
  const updated = Number.isNaN(at.getTime()) ? "" : at.toLocaleString("ar", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const nums = waNumbers();
  const talk = nums.length ? `<a class="pick wa" href="${waHref(nums[0].n, `السلام عليكم، أنا ${v.name}`)}" target="_blank" rel="noopener"><span class="ic" aria-hidden="true">💬</span><span><b>تواصل معنا</b><small>أي سؤال عن حسابك أو أجهزتك</small></span><span class="go" aria-hidden="true">‹</span></a>` : "";
  shell(`
    <div class="card">${owed}${credit}</div>
    <div class="card"><h2 class="card-t">📡 أجهزتك</h2>${devices}</div>
    ${rows}
    ${v.pay ? `<div class="card"><h2 class="card-t">💳 طرق الدفع</h2><p class="pay">${esc(v.pay)}</p></div>` : ""}
    ${talk}
    ${link.data.e ? `<p style="text-align:center"><button type="button" class="link" id="add">➕ أضف جهازًا آخر</button></p>` : ""}
    <p class="muted" style="text-align:center">آخر تحديث: <bdi>${esc(updated)}</bdi></p>`, { title: `مرحبًا ${esc(v.name)} 👋`, lead: "حسابك وأجهزتك عندنا." });
  const add = app.querySelector("#add");
  if (add) add.addEventListener("click", () => form("new", { name: v.name }));
}

if (!link || !link.data.p || !link.data.k || !link.data.s) fail("افتح الرابط الذي وصلك من STAR NET كما هو.");
else if (link.kind === "j") {
  if (!link.data.e) fail("الرابط ناقص - اطلب رابطًا جديدًا.");
  else {
    landing();
    void loadCatalog().then((c) => {
      if (c && view === "landing") landing();
    });
  }
} else if (!link.data.t || !link.data.x) fail("الرابط ناقص - اطلب رابطًا جديدًا.");
else void account();

addEventListener("hashchange", () => location.reload());
