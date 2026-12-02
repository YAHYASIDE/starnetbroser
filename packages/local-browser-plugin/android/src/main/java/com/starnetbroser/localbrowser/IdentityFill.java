package com.starnetbroser.localbrowser;

/**
 * 🪪 Starlink's «Your Information» identity pages, filled from what the operator saved for this device (his Dec 2 2026 ask «معلومات
 * توثيق أريدها أن تعبّي تلقائي»): full legal name, nationality, date of birth, document type «Passport», passport number - and the
 * passport photo and the selfie put into their file inputs (no picker, no tap). Only empty fields; it NEVER presses a button - the
 * operator reviews and sends. Pure (builds the script) so it is unit-tested; values are only embedded as JSON string literals.
 */
final class IdentityFill {

    private IdentityFill() {}

    /** yyyy-mm-dd → mm/dd/yyyy (Starlink's own date format); anything else as it is. */
    static String usDate(String iso) {
        if (iso == null) return "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$").matcher(iso.trim());
        return m.matches() ? m.group(2) + "/" + m.group(3) + "/" + m.group(1) : iso.trim();
    }

    /** Null when there is nothing to fill. */
    static String script(String name, String nationality, String birthIso, String passport, String passportPhoto, String selfiePhoto) {
        boolean any = notEmpty(name) || notEmpty(nationality) || notEmpty(birthIso) || notEmpty(passport) || notEmpty(passportPhoto) || notEmpty(selfiePhoto);
        if (!any) return null;
        return "(function(nm,nat,dob,pp,ph1,ph2){"
            + "if(window.__starnetIdentity)return;window.__starnetIdentity=1;"
            + SignupFill.PRELUDE
            // a drop-down: a real <select>, or a custom combobox whose options open in a list
            + "function choose(label,text){if(!text||d[label])return;"
            + "var sel=document.querySelectorAll('select');for(var i=0;i<sel.length;i++){var s=sel[i];if(!vis(s)||!new RegExp(label,'i').test(desc(s)))continue;"
            + "for(var j=0;j<s.options.length;j++)if(s.options[j].text.trim().toLowerCase()===text.toLowerCase()){if(s.selectedIndex!==j){s.selectedIndex=j;s.dispatchEvent(new Event('change',{bubbles:true}));}d[label]=1;return;}}"
            + "var cb=document.querySelectorAll('[role=combobox],input[aria-haspopup],div[aria-haspopup]');"
            + "for(var k=0;k<cb.length;k++){var c=cb[k];if(!vis(c)||!new RegExp(label,'i').test(desc(c)+' '+(c.parentElement?c.parentElement.textContent:'')))continue;"
            + "var cur=(c.value||c.textContent||'').trim().toLowerCase();if(cur===text.toLowerCase()){d[label]=1;return;}"
            + "if(c.tagName==='INPUT'){put(c,text);}else c.click();"
            + "d[label]=Date.now();setTimeout(function(){var o=document.querySelectorAll('[role=option],li[role=menuitem],ul li');"
            + "for(var q=0;q<o.length;q++)if(vis(o[q])&&(o[q].textContent||'').trim().toLowerCase()===text.toLowerCase()){o[q].click();d[label]=1;return;}d[label]=0;},600);return;}}"
            // a file input: what is near it says which photo it wants
            + "function near(el){var t='',p=el;for(var i=0;i<4&&p;i++){t+=' '+(p.textContent||'').slice(0,300);p=p.parentElement;}return t;}"
            + "function attach(el,url,fname){el.__sn=1;fetch(url).then(function(r){return r.blob();}).then(function(b){"
            + "var f=new File([b],fname,{type:'image/jpeg'});var dt=new DataTransfer();dt.items.add(f);el.files=dt.files;"
            + "el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}).catch(function(){el.__sn=0;});}"
            + "function tick(){"
            + "var body=(document.body&&document.body.innerText)||'';"
            + "if(!/your information|identification|passport|selfie|معلوماتك/i.test(body))return;"
            + "once('n',/full legal name|legal name/i,nm);once('pp',/passport number|document number|id number/i,pp);"
            + "if(dob&&!d.dob){var b=field(/date of birth|birth/i);if(b&&!b.value){put(b,dob);d.dob=1;}}"
            + "choose('nationality',nat);choose('identification document type','Passport');"
            + "var fs=document.querySelectorAll('input[type=file]');"
            + "for(var i=0;i<fs.length;i++){var f=fs[i];if(f.__sn||f.disabled)continue;var t=near(f);"
            + "if(ph2&&/selfie|face|yourself|self-portrait|سيلفي/i.test(t))attach(f,ph2,'selfie.jpg');"
            + "else if(ph1&&/passport|id page|identification|document/i.test(t))attach(f,ph1,'passport.jpg');}}"
            + "tick();var n=0;var t=setInterval(function(){tick();if(++n>700)clearInterval(t);},700);"
            + "})(" + LoginAutofill.literal(nz(name)) + "," + LoginAutofill.literal(nz(nationality)) + "," + LoginAutofill.literal(usDate(birthIso)) + ","
            + LoginAutofill.literal(nz(passport)) + "," + LoginAutofill.literal(nz(passportPhoto)) + "," + LoginAutofill.literal(nz(selfiePhoto)) + ");";
    }

    private static boolean notEmpty(String s) {
        return s != null && !s.trim().isEmpty();
    }

    private static String nz(String s) {
        return s == null ? "" : s.trim();
    }
}
