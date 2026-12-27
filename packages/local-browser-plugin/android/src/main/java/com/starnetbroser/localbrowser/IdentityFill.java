package com.starnetbroser.localbrowser;

/**
 * 🪪 Starlink's «Your Information» identity page, filled from what the operator saved (his Dec 2 2026 ask «معلومات توثيق أريدها أن
 * تعبّي تلقائي», and Dec 27 2026: «يدخل هذه البيانات تلقائيًا في كل جهاز، وصورة البطاقة أو الجواز أنا من أدخله»): full legal name,
 * nationality, date of birth, document type «Passport», passport number. The document's photo is HIS to add - never attached here; a
 * selfie he saved still goes into the selfie's own box. Only empty fields, once each (what he then changes stays his), and nothing at
 * all when the page already carries another person's name. It NEVER presses a button of the form - he reviews and sends.
 * Pure (builds the script) so it is unit-tested; values are only embedded as JSON string literals.
 */
final class IdentityFill {

    private IdentityFill() {}

    /** yyyy-mm-dd → mm/dd/yyyy (Starlink's own date format, in a plain text box); anything else as it is. */
    static String usDate(String iso) {
        if (iso == null) return "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$").matcher(iso.trim());
        return m.matches() ? m.group(2) + "/" + m.group(3) + "/" + m.group(1) : iso.trim();
    }

    /** Null when there is nothing to fill. */
    static String script(String name, String nationality, String birthIso, String passport, String selfiePhoto) {
        boolean any = notEmpty(name) || notEmpty(nationality) || notEmpty(birthIso) || notEmpty(passport) || notEmpty(selfiePhoto);
        if (!any) return null;
        return "(function(nm,nat,iso,us,pp,selfie){"
            + "if(window.__starnetIdentity)return;window.__starnetIdentity=1;"
            + SignupFill.PRELUDE
            + "var BOX='input:not([type=hidden]):not([type=file]),select,textarea,[role=combobox],[aria-haspopup=listbox]';"
            + "var NAME=/legal name|name as (it appears|shown)|الاسم القانوني|الاسم الكامل/i;"
            + "function low(s){return (s||'').replace(/\\s+/g,' ').trim().toLowerCase();}"
            // what a drop-down is for: its own label, else the text around it - never a wrapper that holds another box
            + "function lab(el){var t=[el.getAttribute('aria-label'),el.getAttribute('name'),el.id,el.getAttribute('placeholder')];"
            + "if(el.labels)for(var i=0;i<el.labels.length;i++)t.push(el.labels[i].textContent);"
            + "(el.getAttribute('aria-labelledby')||'').split(' ').forEach(function(id){var x=id&&document.getElementById(id);if(x&&x!==el)t.push(x.textContent);});"
            + "var p=el.parentElement;for(var k=0;k<4&&p;k++){var o=p.querySelectorAll(BOX),alone=true;for(var j=0;j<o.length;j++)if(o[j]!==el&&vis(o[j])&&!el.contains(o[j]))alone=false;"
            + "if(!alone)break;var c=p.cloneNode(true),g=c.querySelectorAll('option');for(var q=0;q<g.length;q++)g[q].remove();t.push(c.textContent);p=p.parentElement;}"
            + "return t.filter(Boolean).join(' | ');}"
            + "function off(el){return el.disabled||el.readOnly&&el.getAttribute('role')!=='combobox'||el.getAttribute('aria-disabled')==='true';}"
            // a text box: once, tried again only when the page itself emptied it right away
            + "function text(el,v){if(!el||!v||el.__snOk)return;if(el.value){el.__snOk=1;return;}el.__snN=(el.__snN||0)+1;if(el.__snN>3){el.__snOk=1;return;}put(el,v);}"
            + "function birth(el){if(!el)return;var ph=low(el.placeholder);"
            // the phone's own date box takes only yyyy-mm-dd, whatever it shows
            + "text(el,el.type==='date'?iso:/^d/.test(ph)?iso.split('-').reverse().join('/'):/^y/.test(ph)?iso:us);}"
            // a drop-down: a real <select>, or a list the page draws itself
            + "var busy=false;"
            + "function options(){var o=document.querySelectorAll('[role=option],[role=listbox] li,li[role=menuitem]'),r=[];for(var i=0;i<o.length;i++)if(vis(o[i]))r.push(o[i]);return r;}"
            + "function fire(el,type){el.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,button:0}));}"
            + "function choose(re,v){if(!v||busy)return;var want=low(v),l=document.querySelectorAll('select,[role=combobox],[aria-haspopup=listbox]');"
            + "for(var i=0;i<l.length;i++){var s=l[i];if(s.__snOk||off(s)||!vis(s)||!re.test(lab(s)))continue;"
            + "if(s.tagName==='SELECT'){s.__snOk=1;for(var j=0;j<s.options.length;j++)if(low(s.options[j].text)===want){if(s.selectedIndex!==j){"
            + "Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,s.options[j].value);"
            + "s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));}return;}return;}"
            + "if(low(s.value||s.textContent).indexOf(want)>=0){s.__snOk=1;return;}"
            + "s.__snN=(s.__snN||0)+1;if(s.__snN>3){s.__snOk=1;return;}open(s,want,v);return;}}"
            + "function open(s,want,v){busy=true;s.focus();s.click();"
            + "if(s.tagName==='INPUT'){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,v);s.dispatchEvent(new Event('input',{bubbles:true}));}"
            + "setTimeout(function(){if(!options().length)fire(s,'mousedown');},250);"
            + "setTimeout(function(){var o=options(),hit=null;for(var i=0;i<o.length;i++)if(low(o[i].textContent)===want){hit=o[i];break;}"
            + "if(hit){hit.scrollIntoView({block:'nearest'});hit.click();}"
            + "setTimeout(function(){if(options().length){if(hit&&hit.isConnected)fire(hit,'pointerup');"
            + "(document.activeElement||s).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',keyCode:27,bubbles:true}));}busy=false;},300);},700);}"
            // the selfie's own file box: the nearest words say what it wants - a document's photo box is never touched
            + "function wants(el){var p=el.parentElement;for(var i=0;i<5&&p;i++){var t=p.textContent||'';if(/passport|id page|identification|document|الجواز|الهوية/i.test(t))return '';"
            + "if(/selfie|yourself|self-portrait|سيلفي/i.test(t))return 'selfie';p=p.parentElement;}return '';}"
            + "function attach(el){el.__sn=1;fetch(selfie).then(function(r){return r.blob();}).then(function(b){"
            + "var dt=new DataTransfer();dt.items.add(new File([b],'selfie.jpg',{type:'image/jpeg'}));el.files=dt.files;"
            + "el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}).catch(function(){el.__sn=0;});}"
            + "function tick(){if(document.hidden||!document.querySelector('input'))return;"
            + "if(selfie){var fs=document.querySelectorAll('input[type=file]');for(var i=0;i<fs.length;i++)if(!fs[i].__sn&&!fs[i].disabled&&wants(fs[i])==='selfie')attach(fs[i]);}"
            + "var n=field(NAME,/card|بطاقة/i);if(!n)return;"
            + "var num=field(/passport number|document number|id number|رقم الجواز|رقم جواز|رقم الوثيقة/i,NAME),b=field(/birth|تاريخ الميلاد/i,NAME);"
            + "if(!num&&!b)return;"
            // another person's page (he typed someone else): not a letter of ours goes in
            + "if(n.value&&nm&&low(n.value)!==low(nm)){return;}"
            + "text(n,nm);text(num,pp);birth(b);"
            + "choose(/nationality|citizenship|الجنسية/i,nat);choose(/document type|type of (id|document)|نوع الوثيقة|نوع وثيقة/i,pp?'Passport':'');}"
            + "tick();setInterval(tick,900);"
            + "})(" + LoginAutofill.literal(nz(name)) + "," + LoginAutofill.literal(nz(nationality)) + "," + LoginAutofill.literal(nz(birthIso)) + ","
            + LoginAutofill.literal(usDate(birthIso)) + "," + LoginAutofill.literal(nz(passport)) + "," + LoginAutofill.literal(nz(selfiePhoto)) + ");";
    }

    private static boolean notEmpty(String s) {
        return s != null && !s.trim().isEmpty();
    }

    private static String nz(String s) {
        return s == null ? "" : s.trim();
    }
}
