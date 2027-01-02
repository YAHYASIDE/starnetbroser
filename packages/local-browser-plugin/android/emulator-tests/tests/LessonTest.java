package com.starnetbroser.localbrowser;
import static org.junit.Assert.*;
import android.app.*; import android.graphics.*; import android.net.Uri; import android.view.*; import android.webkit.WebView; import android.widget.*;
import androidx.webkit.JavaScriptReplyProxy;
import java.io.*; import java.util.*; import java.util.concurrent.TimeUnit;
import org.json.*; import org.junit.*; import org.junit.runner.RunWith; import org.robolectric.*; import org.robolectric.annotation.*; import org.robolectric.shadows.*; import org.robolectric.util.ReflectionHelpers; import org.robolectric.util.ReflectionHelpers.ClassParameter;
@RunWith(RobolectricTestRunner.class) @Config(sdk = 34, qualifiers="w360dp-h760dp-xhdpi") @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class LessonTest {
  static final String PAGE="https://www.starlink.com/activate";
  Activity act; WebView web; LessonController c; List<JSONObject> sent=new ArrayList<>();
  JavaScriptReplyProxy page=new JavaScriptReplyProxy(){ public void postMessage(String m){ try { sent.add(new JSONObject(m)); } catch(JSONException e){ throw new RuntimeException(e);} } };
  @Before public void up(){ act=Robolectric.buildActivity(Activity.class).setup().get(); act.setTheme(android.R.style.Theme_Material_Light_NoActionBar); web=new WebView(act); web.loadUrl(PAGE); c=open(web); }
  LessonController open(WebView w){ LessonController x=new LessonController(act); ReflectionHelpers.setField(x,"webView",w); ReflectionHelpers.setField(x,"on",true); return x; }
  void from(String json) { ReflectionHelpers.callInstanceMethod(c,"onMessage",ClassParameter.from(String.class,json.replace('\'','"')),ClassParameter.from(Uri.class,Uri.parse("https://www.starlink.com")),ClassParameter.from(JavaScriptReplyProxy.class,page)); ShadowLooper.idleMainLooper(1,TimeUnit.MILLISECONDS); }
  void wait(int ms){ ShadowLooper.idleMainLooper(ms,TimeUnit.MILLISECONDS); }
  JSONObject last(String cmd){ for(int i=sent.size()-1;i>=0;i--) if(cmd.equals(sent.get(i).optString("cmd",sent.get(i).optString("c",sent.get(i).optString("t"))))) return sent.get(i); return null; }
  View bar(){ ViewGroup r=act.findViewById(android.R.id.content); for(int i=0;i<r.getChildCount();i++) if(r.getChildAt(i).getVisibility()==View.VISIBLE && r.getChildAt(i) instanceof LinearLayout) return r.getChildAt(i); return null; }
  static View find(View x,String t){ if(x==null||x.getVisibility()!=View.VISIBLE) return null; if(x instanceof TextView && ((TextView)x).getText().toString().contains(t)) return x; if(x instanceof ViewGroup) for(int i=0;i<((ViewGroup)x).getChildCount();i++){View r=find(((ViewGroup)x).getChildAt(i),t); if(r!=null) return r;} return null; }
  static View tappable(View x,String t){ if(x==null||x.getVisibility()!=View.VISIBLE) return null; if(x.hasOnClickListeners() && x instanceof TextView && ((TextView)x).getText().toString().contains(t)) return x; if(x instanceof ViewGroup) for(int i=0;i<((ViewGroup)x).getChildCount();i++){View r=tappable(((ViewGroup)x).getChildAt(i),t); if(r!=null) return r;} return null; }
  void press(String t){ View v=tappable(bar(),t); assertNotNull(t,v); v.performClick(); wait(1); }
  void sees(String t){ assertNotNull(t,find(bar(),t)); }
  void shot(String n) throws Exception { View b=bar(); b.measure(View.MeasureSpec.makeMeasureSpec(720,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(1520,View.MeasureSpec.AT_MOST)); b.layout(0,0,720,b.getMeasuredHeight()); Bitmap m=Bitmap.createBitmap(720,b.getMeasuredHeight(),Bitmap.Config.ARGB_8888); b.draw(new Canvas(m)); try(FileOutputStream o=new FileOutputStream(System.getProperty("shots")+"/l-"+n+".png")){ m.compress(Bitmap.CompressFormat.PNG,100,o);} }
  static String box(String label,String field){ return "{'t':'box','secret':false,'filled':false,'step':{'kind':'type','label':'"+label+"','field':'"+field+"','role':'input','page':'/activate'}}"; }
  static String typed(String label,String field){ return box(label,field).replace("'t':'box'","'t':'step'"); }
  static String tap(String label,String more){ return "{'t':'step','secret':false,'step':{'kind':'tap','label':'"+label+"','role':'button','page':'/activate'"+more+"}}"; }
  Map<String,String> him(){ Map<String,String> m=new HashMap<>(); m.put("kit","KIT00000001"); m.put("first","Demo"); m.put("last","Personne"); m.put("email","demo@example.com"); m.put("phone","22000001"); return m; }
  void ok(int which){ AlertDialog d=(AlertDialog)ShadowDialog.getLatestDialog(); assertTrue(d.isShowing()); d.getButton(which).performClick(); wait(1); }
  void hello(){ from("{'t':'hello'}"); wait(1900); }
  JSONObject teach() throws Exception {
    c.setAccount(him(),PAGE); c.plan("teach"); assertTrue(c.fillsBoxes()); hello(); assertTrue(c.isRecording()); assertEquals(0,FloatingAssistantService.count); sees("لا خطوات بعد"); shot("start");
    from(box("Starlink ID or KIT","text")); assertEquals("KIT00000001",last("put").getString("value")); sees("كتبتُ «KIT"); shot("wrote");
    press("✏️ ليس هذا"); sees("ماذا أضع هنا"); shot("ask"); press("✓ "); assertEquals(1,FloatingAssistantService.count);
    from(tap("Next","")); sees("لماذا فعلنا هذا"); shot("why"); ((EditText)find2(bar())).setText("ليفتح الاسم"); press("💾 احفظ الجواب"); sees("ليفتح الاسم");
    from(box("First name","text")); assertEquals("Demo",last("put").getString("value"));
    from(box("Promo","text")); press("نص ثابت"); ((EditText)find2(bar())).setText("SUMMER"); shot("fixed"); press("💾 احفظ النص"); assertEquals("SUMMER",last("put").getString("value"));
    from(tap("Country","")); press("تخطَّ"); from(tap("Mauritania",",'role':'option'").replace("'role':'button',","")); sees("✓ ✋ أختار أنا"); shot("option");
    from(box("Card number","card")); sees("بيدك"); from(typed("Card number","card"));
    from(tap("Place order",",'money':true")); press("تخطَّ");
    c.endRecording(); ok(AlertDialog.BUTTON_POSITIVE); assertFalse(c.isRecording()); assertEquals(-1,FloatingAssistantService.count);
    JSONObject l=LessonFiles.newAccount(act.getFilesDir()); assertEquals("حساب جديد",l.getString("name")); return l; }
  static View find2(View v){ if(v instanceof EditText) return v; if(v instanceof ViewGroup) for(int i=0;i<((ViewGroup)v).getChildCount();i++){ View r=find2(((ViewGroup)v).getChildAt(i)); if(r!=null) return r; } return null; }
  @Test public void taughtOnce() throws Exception { JSONObject l=teach(); String all=l.toString(); for(String s:new String[]{"KIT00000001","\"Demo\"","Personne","demo@example.com","22000001"}) assertFalse(s,all.contains(s));
    JSONArray a=l.getJSONArray("steps"); StringBuilder b=new StringBuilder(); for(int i=0;i<a.length();i++) b.append(a.getJSONObject(i).optString("label")).append("=").append(a.getJSONObject(i).optString("put")).append(" "); assertEquals("Starlink ID or KIT=kit Next= First name=first Promo=fixed Country= Mauritania=hand Card number=hand Place order= ",b.toString()); assertEquals("ليفتح الاسم",a.getJSONObject(1).getString("why")); }
  void done(String r){ from("{'t':'did','result':'"+r+"'}"); wait(1900); }
  @Test public void doesItAlone() throws Exception { teach(); WebView w=new WebView(act); w.loadUrl(PAGE); c=open(w); Map<String,String> other=him(); other.put("kit","KIT00000002"); other.put("first","Autre"); c.setAccount(other,PAGE); c.plan("do"); sent.clear(); hello();
    assertEquals("KIT00000002",last("do").getString("value")); shot("run"); done("done"); assertEquals("Next",last("do").getJSONObject("step").getString("label")); done("done"); assertEquals("Autre",last("do").getString("value")); done("done"); assertEquals("SUMMER",last("do").getString("value")); done("done");
    assertEquals("Country",last("do").getJSONObject("step").getString("label")); done("done"); done("yours"); sees("هذه لك"); assertEquals("Mauritania",last("guide").getJSONObject("step").getString("label")); shot("his");
    from("{'t':'guided'}"); wait(700); assertEquals("Card number",last("do").getJSONObject("step").getString("label")); done("yours"); sees("اكتب، ثم"); int before=sent.size(); press("✅ تم");
    for(int i=before;i<sent.size();i++) assertFalse(sent.get(i).toString().contains("Place order")&&sent.get(i).toString().contains("\"do\"")); ok(AlertDialog.BUTTON_POSITIVE); assertTrue(last("do").getBoolean("approved")); done("done"); assertNull(bar()); assertFalse(c.fillsBoxes()); }
  @Test public void passesWhatIsNotNeeded() throws Exception { teach(); c.setAccount(him(),PAGE); c.plan("do"); sent.clear(); hello(); for(int i=0;i<4;i++){ assertFalse(last("do").has("next")); from("{'t':'did','result':'missing'}"); wait(1000); } assertEquals("Next",last("do").getJSONObject("next").getString("label")); from("{'t':'did','result':'skip'}"); assertEquals("Next",last("do").getJSONObject("step").getString("label"));
    for(int i=0;i<13;i++){ from("{'t':'did','result':'missing'}"); wait(1000); } sees("لم أجد"); assertNotNull(last("guide")); press("⏹ أوقف"); assertNull(bar()); }
  @Test public void guides() throws Exception { teach(); c.setAccount(him(),PAGE); c.plan("guide"); sent.clear(); hello(); assertEquals("KIT00000001",last("do").getString("value")); done("done"); assertEquals("Next",last("guide").getJSONObject("step").getString("label")); sees("ليفتح الاسم"); shot("guide"); from("{'t':'guided'}"); wait(700); assertEquals("Demo",last("do").getString("value")); }
  @Test public void offersItself() throws Exception { c.setAccount(him(),PAGE); hello(); sees("ابدأ التعليم"); shot("offer"); press("✖"); assertNull(bar()); hello(); assertNull(bar()); teach(); c.setAccount(him(),PAGE); hello(); sees("🤖 وحدك"); press("🤖 وحدك"); hello(); assertNotNull(last("do")); }
  @Test public void aLongNumberIsNotKept() throws Exception { c.setAccount(him(),PAGE); c.plan("teach"); hello(); from(box("Number","text")); press("نص ثابت"); ((EditText)find2(bar())).setText("4000 0000 0000 0002"); press("💾 احفظ النص"); assertNull(last("put")); c.endRecording(); ok(AlertDialog.BUTTON_POSITIVE); assertFalse(LessonFiles.newAccount(act.getFilesDir()).toString().contains("4000")); }
}
