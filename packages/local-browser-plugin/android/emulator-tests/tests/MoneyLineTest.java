package com.starnetbroser.localbrowser;
import static org.junit.Assert.*;
import android.app.Application; import android.content.*; import android.graphics.*; import android.view.*; import android.widget.*;
import java.io.*; import java.util.*;
import org.json.*; import org.junit.*; import org.junit.runner.RunWith;
import org.robolectric.*; import org.robolectric.annotation.*; import org.robolectric.shadows.*;
@RunWith(RobolectricTestRunner.class) @Config(sdk = 34, qualifiers="w360dp-h760dp-xhdpi") @GraphicsMode(GraphicsMode.Mode.NATIVE)
public class MoneyLineTest {
  static final String OUT=System.getProperty("shots")+"/";
  static JSONObject row(String id,String name,String tag,String color,double v,String sh,String text,String unit,String open,String acts) throws Exception {
    return new JSONObject().put("id",id).put("name",name).put("tag",tag).put("color",color).put("value",v).put("short",sh).put("text",text).put("unit",unit).put("open",open)
      .put("form",new JSONObject().put("acts",new JSONArray(acts)).put("to",new JSONArray("[{id:'cash',name:'💵 الكاش'},{id:'s',name:'🟣 سداد'},{id:'m',name:'🔵 مصرفي'}]")).put("said",new JSONArray("[{id:'n1',dir:'out',amount:36000,text:'\u2066-36,000\u2069 · 14:20 · DEMO'}]"))); }
  static JSONObject state(int size,int glass) throws Exception {
    JSONArray r=new JSONArray();
    r.put(row("b|MRU","🟢 بنكيلي","بنكيلي","#0E9F4A",120000,"120,000","120,000","أوقية","","['out','in','move','usdt']"));
    r.put(row("card|USD","💳 بطاقة KAST","KAST","#0B7A8F",-120.5,"-120","-120.50","$","-12.5","['topup']"));
    r.put(row("s|MRU","🟣 سداد","سداد","#8B3DDB",80000,"80,000","80,000","أوقية","","['out']"));
    r.put(row("o|SIFA","🟠 أورانج موني (مالي)","أورانج","#E8710A",90000,"90,000","90,000","فرانك","","['out']"));
    r.put(row("n|USD","🔶 محفظة بينانس","بينانس","#C99700",300,"300","300","$","+84","['usdt','topup','out','in']"));
    r.put(row("cash|MRU","💵 الكاش","الكاش","#2F7D32",250000,"250,000","250,000","أوقية","","['out']"));
    r.put(row("m|MRU","🔵 مصرفي","مصرفي","#1668E3",40000,"40,000","40,000","أوقية","","['out']"));
    r.put(row("total|MRU","🧮 المجموع","المجموع","#111827",480000,"480,000","480,000","أوقية","","[]")); r.getJSONObject(7).getJSONObject("form").put("lines",new JSONArray("['🟢 بنكيلي: \u2066120,000\u2069','🔶 محفظة بينانس: \u2066236,590\u2069 (\u2066300\u2069 $)']"));
    return new JSONObject().put("line",true).put("notice",true).put("size",size).put("glass",glass).put("secure",true).put("rows",r)
      .put("outCats",new JSONArray("[{id:'other',name:'➕ أخرى'},{id:'food',name:'🍽️ الغذاء'},{id:'car',name:'⛽ المواصلات · البنزين'}]")).put("inCats",new JSONArray("[{id:'other',name:'❤️ أخرى'}]"))
      .put("usdt",new JSONObject("{from:[{id:'b',name:'🟢 بنكيلي',said:[{id:'n1',dir:'out',amount:36000,text:'\u2066-36,000\u2069 · 14:20 · DEMO'}]},{id:'s',name:'🟣 سداد',said:[]}],said:[{id:'n2',dir:'in',amount:84,text:'\u2066+84\u2069 · 14:25'}],average:428.5}")); }
  static View find(View x,String t){ if(x instanceof TextView && ((TextView)x).getText().toString().contains(t)) return x;
    if(x instanceof ViewGroup) for(int i=0;i<((ViewGroup)x).getChildCount();i++){View r=find(((ViewGroup)x).getChildAt(i),t); if(r!=null) return r;} return null; }
  static void fields(View x,List<EditText> l){ if(x instanceof EditText) l.add((EditText)x); if(x instanceof ViewGroup) for(int i=0;i<((ViewGroup)x).getChildCount();i++) fields(((ViewGroup)x).getChildAt(i),l); }
  static void save(Bitmap b,String n) throws Exception { try(FileOutputStream o=new FileOutputStream(OUT+n+".png")){b.compress(Bitmap.CompressFormat.PNG,100,o);} }
  List<View> screen(){ return new ArrayList<>(((ShadowWindowManagerImpl)Shadow.extract(RuntimeEnvironment.getApplication().getSystemService(Context.WINDOW_SERVICE))).getViews()); }
  static class Shadow { static Object extract(Object o){ return org.robolectric.shadow.api.Shadow.extract(o);} }
  static WindowManager.LayoutParams at(View v){ return (WindowManager.LayoutParams)v.getLayoutParams(); }
  void shot(String n,int bg) throws Exception { Bitmap b=Bitmap.createBitmap(720,1520,Bitmap.Config.ARGB_8888); Canvas c=new Canvas(b); c.drawColor(bg);
    Paint p=new Paint(); p.setColor(bg==0xffffffff?0xff222222:0xffdddddd); p.setTextSize(28); for(int i=0;i<22;i++) c.drawText("Demo text of the app behind, line "+i,20,60+i*66,p);
    for(View v:screen()){ WindowManager.LayoutParams a=at(v); int w=a.width==-1?720:0,h=a.height==-1?1520:0;
      v.measure(w>0?View.MeasureSpec.makeMeasureSpec(w,1<<30):0,h>0?View.MeasureSpec.makeMeasureSpec(h,1<<30):0); v.layout(0,0,v.getMeasuredWidth(),v.getMeasuredHeight()); v.getViewTreeObserver().dispatchOnPreDraw(); c.save(); c.translate(a.x,a.y); v.draw(c); c.restore(); } save(b,n); }
  @After public void end(){ if(ctl!=null) ctl.destroy(); assertEquals(0,screen().size()); }
  org.robolectric.android.controller.ServiceController<MoneyLineService> ctl;
  MoneyLineService start(JSONObject st) throws Exception { Application app=RuntimeEnvironment.getApplication(); app.getApplicationInfo().flags|=android.content.pm.ApplicationInfo.FLAG_SUPPORTS_RTL; MoneyLineService.appFront(false);
    app.getSharedPreferences("starnet_money_line",0).edit().clear().commit(); MoneyLineService.apply(app,st.toString()); ctl=Robolectric.buildService(MoneyLineService.class,new Intent()); MoneyLineService s=ctl.create().startCommand(0,1).get(); ShadowLooper.idleMainLooper(); return s; }
  void touch(View v,int a,float x,float y){ long t=android.os.SystemClock.uptimeMillis(); MotionEvent e=MotionEvent.obtain(t,t,a,x,y,0); v.dispatchTouchEvent(e); }
  void idle(){ ShadowLooper.idleMainLooper(0,java.util.concurrent.TimeUnit.MILLISECONDS); }
  static void lay(View v){ v.measure(0,0); v.layout(0,0,v.getMeasuredWidth(),v.getMeasuredHeight()); }
  View block(){ View v=screen().get(0); lay(v); return v; }
  /** Where a piece is inside the block. */
  static int[] mid(View root,String words){ View v=find(root,words); int x=v.getWidth()/2,y=v.getHeight()/2; while(v!=root){x+=v.getLeft();y+=v.getTop();v=(View)v.getParent();} return new int[]{x,y}; }
  void noSecure(){ for(View v:screen()) assertEquals(0,at(v).flags&WindowManager.LayoutParams.FLAG_SECURE); }
  void raw(String words){ View b=block(); int[] m=mid(b,words); touch(b,0,m[0],m[1]); touch(b,1,m[0],m[1]); idle(); }
  /** The amounts first (one tap), then the piece itself. */
  void tapOn(String words){ if(ball()) press(); if(!words.equals("＋")&&find(block(),"KAST")!=null&&!open()) raw("KAST"); raw(words); }
  boolean open(){ return find(block(),"80,000")!=null; }
  View panel(){ noSecure(); assertEquals(2,screen().size()); return screen().get(1); }
  JSONObject one(Application app) throws Exception { JSONArray o=MoneyLineService.take(app,System.currentTimeMillis()); assertEquals(1,o.length()); MoneyLineService.apply(app,new JSONObject().put("do","done").put("results",new JSONArray().put(new JSONObject().put("id",o.getJSONObject(0).getString("id")).put("ok",true))).toString()); System.out.println(o.getJSONObject(0)); return o.getJSONObject(0); }
  static final String PEOPLE="[{id:'d1',n:'جهاز أحمد 1',k:['demo1@example.com','90011'],p:['90000001'],l:['🟢 نشط','👤 أحمد التجريبي · \u2066+222 90000001\u2069','💰 عليه \u20664,500\u2069 أوقية']},{id:'d2',n:'مكتب النور',k:['demo2@example.com','77A22'],p:['90000002'],l:['👤 فاطمة الزهراء']},{id:'d3',n:'أحمد قديم',k:[],p:[],l:['🗄️ في الأرشيف','👤 أحمد']}]";
  static JSONObject withClient(JSONObject st) throws Exception { st.getJSONArray("rows").getJSONObject(0).getJSONObject("form").put("acts",new JSONArray("['out','client','debt','in','move','usdt']")).put("said",new JSONArray("[{id:'n1',dir:'out',amount:36000,text:'\u2066-36,000\u2069 · 14:20 · DEMO'},{id:'n7',dir:'in',amount:4500,text:'\u2066+4,500\u2069 · 15:02 · AHMED'}]")); return st; }

  @Test public void oneBlock() throws Exception { Application app=RuntimeEnvironment.getApplication(); start(withClient(state(1,1)));
    assertEquals(1,screen().size()); assertTrue((at(block()).flags&WindowManager.LayoutParams.FLAG_SECURE)==0); shot("b-white",0xffffffff); shot("b-dark",0xff101010);
    View b=block(); assertEquals(720,at(b).x+b.getWidth()); int x0=at(b).x,y0=at(b).y;
    // dragged from any piece: all of it moves, and stays there after new numbers
    int[] m=mid(b,"مصرفي"); touch(b,0,m[0],m[1]); touch(b,2,m[0]-300,m[1]+400); touch(b,1,m[0]-300,m[1]+400); assertEquals(1,screen().size()); assertEquals(x0-300,at(b).x); assertEquals(y0+400,at(b).y);
    JSONObject st=withClient(state(1,1)); st.getJSONArray("rows").getJSONObject(0).put("value",116000).put("short","116,000"); MoneyLineService.apply(app,st.toString()); idle(); assertTrue(Math.abs(at(block()).x-(x0-300))<8&&Math.abs(at(block()).y-(y0+400))<8); shot("b-moved",0xff101010);
    // each piece opens its own place
    tapOn("سداد"); assertNotNull(find(panel(),"80,000")); find(panel(),"✕").performClick(); idle(); assertEquals(1,screen().size());
    tapOn("المجموع"); assertNotNull(find(panel(),"236,590")); shot("b-total",0xffffffff); find(panel(),"✕").performClick(); idle();
    // hide → a dot inside the place it had; it brings them back; a long press hides too; reset
    tapOn("116,000"); find(panel(),"أخفِ الأيقونات").performClick(); idle(); assertEquals(1,screen().size()); assertEquals(0,at(screen().get(0)).flags&WindowManager.LayoutParams.FLAG_SECURE); View d=block(); assertTrue(at(d).y>=y0+390); shot("b-dot",0xffffffff);
    touch(d,0,5,5); touch(d,1,5,5); idle(); assertTrue((at(block()).flags&WindowManager.LayoutParams.FLAG_SECURE)==0);
    touch(block(),0,5,5); ShadowLooper.idleMainLooper(1,java.util.concurrent.TimeUnit.SECONDS); assertEquals(0,at(screen().get(0)).flags&WindowManager.LayoutParams.FLAG_SECURE);
    MoneyLineService.apply(app,"{\"do\":\"reset\"}"); idle(); assertEquals(x0,at(block()).x); assertEquals(y0,at(block()).y);
    MoneyLineService.appFront(true); idle(); assertEquals(0,screen().size()); MoneyLineService.appFront(false); idle(); assertEquals(1,screen().size()); }

  @Test public void plusThenPlaceThenOperation() throws Exception { Application app=RuntimeEnvironment.getApplication(); start(withClient(state(1,1)));
    DeviceIndex.save(app,PEOPLE);
    tapOn("＋"); View p=panel(); assertNotNull(find(p,"على أي حساب؟")); assertNull(find(p,"المجموع")); assertNull(find(p,"سجّل")); shot("p-plus",0xffffffff);
    find(p,"سداد").performClick(); assertNotNull(find(p,"سجّل المصروف")); List<EditText> f=new ArrayList<>(); fields(p,f); f.get(0).setText("500"); shot("p-place",0xffffffff); find(p,"سجّل المصروف").performClick(); idle(); assertEquals(1,screen().size());
    JSONObject op=one(app); assertEquals("s|MRU",op.getString("pick")); assertEquals("out",op.getString("act")); assertEquals(500,op.getDouble("amount"),0);
    // a customer's payment
    tapOn("بنكيلي"); p=panel(); find(p,"دفعة زبون").performClick(); find(p,"4,500").performClick(); find(p,"سجّل الدفعة").performClick(); assertNotNull(find(p,"ابحث عن الزبون واختر"));
    f.clear(); fields(p,f); f.get(1).setText("احمد"); assertNotNull(find(p,"جهاز أحمد 1")); assertNull(find(p,"أحمد قديم")); assertNull(find(p,"مكتب النور")); shot("p-client",0xffffffff);
    f.get(1).setText("٩٠٠٠٠٠٠٢"); assertNotNull(find(p,"مكتب النور")); f.get(1).setText("فاطمه"); assertNotNull(find(p,"مكتب النور")); f.get(1).setText("77a22"); assertNotNull(find(p,"مكتب النور")); f.get(1).setText("زيد"); assertNotNull(find(p,"لا أحد"));
    f.get(1).setText("احمد"); find(p,"جهاز أحمد 1").getParent(); ((View)find(p,"جهاز أحمد 1").getParent()).performClick(); assertNotNull(find(p,"غيّر")); shot("p-client2",0xff101010); find(p,"سجّل الدفعة").performClick(); idle();
    op=one(app); assertEquals("client",op.getString("act")); assertEquals("d1",op.getString("to")); assertEquals(4500,op.getDouble("amount"),0); assertEquals("[\"n7\"]",op.getJSONArray("said").toString());
    // usdt and move as before
    tapOn("بينانس"); p=panel(); find(p,"36,000").performClick(); find(p,"+84").performClick(); f.clear(); fields(p,f); assertEquals(3,f.size()); f.get(1).setText("120"); shot("p-usdt",0xffffffff); find(p,"سجّل الشراء").performClick(); idle(); op=one(app); assertEquals(84,op.getDouble("received"),0); assertEquals("[\"n1\",\"n2\"]",op.getJSONArray("said").toString());
    tapOn("بنكيلي"); p=panel(); find(p,"نقل").performClick(); f.clear(); fields(p,f); f.get(0).setText("١٠٠٠"); find(p,"سجّل النقل").performClick(); assertNotNull(find(p,"اختر الحساب"));
    find(p,"✕").performClick(); idle(); }
  @Test public void nothingLeavesBinanceWithoutHisYes() throws Exception { Application app=RuntimeEnvironment.getApplication(); JSONObject st=state(1,1);
    JSONObject asks=new JSONObject("{acts:['topup','out','debt','move'],name:'محفظة بينانس',has:405.21,unit:'$'}"); for(int i=0;i<7;i++){ JSONObject r=st.getJSONArray("rows").getJSONObject(i); if(r.getString("id").startsWith("card|")||r.getString("id").startsWith("n|")) r.getJSONObject("form").put("asks",asks); }
    start(st); tapOn("KAST"); View p=panel(); List<EditText> f=new ArrayList<>(); fields(p,f); f.get(0).setText("12"); shot("q-form",0xffffffff); find(p,"سجّل الشحن").performClick(); idle();
    assertNotNull(find(p,"سينقص محفظة بينانس")); assertNotNull(find(p,"393.21")); assertNotNull(find(p,"ليست دفعته")); shot("q-ask",0xffffffff); assertEquals(0,MoneyLineService.take(app,System.currentTimeMillis()).length());
    // «غيّر العملية»: back in the form with what he typed, nothing written
    find(p,"غيّر العملية").performClick(); idle(); assertNull(find(p,"سينقص")); f.clear(); fields(p,f); assertEquals("12",f.get(0).getText().toString()); assertTrue(f.get(0).isShown()||f.get(0).getVisibility()==0); assertEquals(0,MoneyLineService.take(app,System.currentTimeMillis()).length());
    find(p,"سجّل الشحن").performClick(); find(p,"موافق").performClick(); idle(); JSONObject op=one(app); assertEquals("topup",op.getString("act")); assertTrue(op.getBoolean("ok")); assertEquals(12,op.getDouble("amount"),0);
    // money coming in is not asked about
    tapOn("بينانس"); p=panel(); find(p,"دخل").performClick(); f.clear(); fields(p,f); f.get(0).setText("5"); find(p,"سجّل الدخل").performClick(); idle(); op=one(app); assertFalse(op.has("ok"));
    // another place while it asks: the question is gone
    tapOn("بينانس"); p=panel(); find(p,"مصروف").performClick(); f.clear(); fields(p,f); f.get(0).setText("5"); find(p,"سجّل المصروف").performClick(); assertNotNull(find(p,"سينقص")); find(p,"✕").performClick(); idle(); assertEquals(0,MoneyLineService.take(app,System.currentTimeMillis()).length()); }

  @Test public void aRepsMoney() throws Exception { Application app=RuntimeEnvironment.getApplication(); JSONObject st=withClient(state(1,1));
    st.put("reps",new JSONArray("[{id:'r1',n:'مندوب أول',p:['33000001'],l:['👤 مندوب · 33000001'],c:2},{id:'r2',n:'مندوب ثان',p:[''],l:['👤 مندوب'],c:2}]"));
    for(int i=0;i<st.getJSONArray("rows").length();i++){ JSONObject r=st.getJSONArray("rows").getJSONObject(i); if(r.getString("id").startsWith("b|")) r.getJSONObject("form").put("acts",new JSONArray("['out','usdt','client','debt','repin','repout','in','move']")); }
    start(st); tapOn("بنكيلي"); View p=panel(); find(p,"استلمت من مندوب").performClick(); idle(); List<EditText> f=new ArrayList<>(); fields(p,f); f.get(0).setText("700"); assertNotNull(find(p,"مندوب أول")); assertNotNull(find(p,"مندوب ثان")); shot("r-in",0xffffffff);
    find(p,"سجّل ما استلمت").performClick(); assertNotNull(find(p,"اختر المندوب")); f.get(1).setText("اول"); idle(); assertNull(find(p,"مندوب ثان")); ((View)find(p,"مندوب أول").getParent()).performClick(); find(p,"سجّل ما استلمت").performClick(); idle(); JSONObject op=one(app); assertEquals("repin",op.getString("act")); assertEquals("r1",op.getString("to")); assertEquals(700,op.getDouble("amount"),0);
    tapOn("بنكيلي"); p=panel(); find(p,"دفعت لمندوب").performClick(); idle(); f.clear(); fields(p,f); f.get(0).setText("400"); ((View)find(p,"مندوب ثان").getParent()).performClick(); find(p,"سجّل الدفعة للمندوب").performClick(); assertNotNull(find(p,"يزيد ما عليه، أو من ربحه")); assertEquals(0,MoneyLineService.take(app,System.currentTimeMillis()).length());
    find(p,"من ربحه").performClick(); shot("r-out",0xffffffff); find(p,"سجّل الدفعة للمندوب").performClick(); idle(); op=one(app); assertEquals("repout",op.getString("act")); assertEquals("profit",op.getString("cat")); assertEquals("r2",op.getString("to")); }

  static BinanceWatch.Withdrawal out(double v,long at){ BinanceWatch.Withdrawal w=new BinanceWatch.Withdrawal(); w.amount=v; w.at=at; w.ends=at+160000; return w; }
  static JSONObject withBinance(JSONObject st,String outs) throws Exception { JSONObject r=row("n|USD","🔶 محفظة بينانس","بينانس","#C99700",405.21,"405.21","405.21","$","","['usdt','topup','out','debt','in','move']");
    r.getJSONObject("form").put("asks",new JSONObject("{acts:['topup','out','debt','move'],name:'محفظة بينانس',has:405.21,unit:'$'}")); return st.put("binance",new JSONObject().put("row",r).put("outs",new JSONArray(outs))); }
  @Test public void aWithdrawalSeenInBinanceIsAskedAbout() throws Exception { Application app=RuntimeEnvironment.getApplication(); long now=System.currentTimeMillis();
    assertFalse(MoneyLineService.offer(app,out(45,now),false)); // no icons on this phone
    start(withBinance(state(1,1),"[]")); assertTrue(MoneyLineService.offer(app,out(45,now),false)); idle(); View p=panel(); assertNotNull(find(p,"سحبت من بينانس")); assertNotNull(find(p,"44.99")); assertNotNull(find(p,"360.21")); assertNull(find(p,"⚠️")); shot("w-ask",0xff101010);
    assertEquals(0,MoneyLineService.take(app,System.currentTimeMillis()).length());
    MoneyLineService.offer(app,out(45,now+3000),false); idle(); assertEquals(2,screen().size());
    find(p,"موافق").performClick(); idle(); assertEquals(1,screen().size()); JSONObject op=one(app); assertEquals("topup",op.getString("act")); assertEquals(45,op.getDouble("amount"),0); assertTrue(op.getBoolean("ok")); assertTrue(op.getString("id").startsWith("binance-")); assertEquals(now,op.getLong("at"));
    // «لا»: nothing, and it does not come back; asked for by a long press it does, and says the books have one like it
    MoneyLineService.apply(app,withBinance(state(1,1),"[{v:45,at:"+now+",label:'شحن بطاقة KAST · 11:34'}]").toString()); idle();
    MoneyLineService.offer(app,out(45,now+3600000),false); idle(); p=panel(); assertNotNull(find(p,"شحن بطاقة KAST · 11:34")); shot("w-twice",0xffffffff); find(p,"🚫").performClick(); idle(); assertEquals(1,screen().size()); assertEquals(0,MoneyLineService.take(app,System.currentTimeMillis()).length());
    MoneyLineService.offer(app,out(45,now+3601000),false); idle(); assertEquals(1,screen().size());
    MoneyLineService.offer(app,out(45,now+3602000),true); idle(); p=panel();
    // another place: the amount is there, no second question
    find(p,"مكان آخر").performClick(); idle(); assertNull(find(p,"شراء USDT")); assertNull(find(p,"أخفِ الأيقونات")); find(p,"مصروف").performClick(); List<EditText> f=new ArrayList<>(); fields(p,f); assertEquals("45",f.get(0).getText().toString()); shot("w-other",0xffffffff); find(p,"سجّل المصروف").performClick(); idle(); assertEquals(1,screen().size()); op=one(app); assertEquals("out",op.getString("act")); assertTrue(op.getBoolean("ok"));
    // more than what left: asked as always
    MoneyLineService.offer(app,out(20,now+9000000),false); idle(); p=panel(); find(p,"مكان آخر").performClick(); find(p,"مصروف").performClick(); f.clear(); fields(p,f); f.get(0).setText("50"); find(p,"سجّل المصروف").performClick(); assertNotNull(find(p,"سينقص محفظة بينانس"));
    // STAR NET comes to the front: it waits, and comes back after
    MoneyLineService.appFront(true); idle(); assertEquals(0,screen().size()); MoneyLineService.appFront(false); idle(); p=panel(); assertNotNull(find(p,"سحبت من بينانس")); find(p,"✕").performClick(); idle(); assertEquals(1,screen().size()); }

  @Test public void amountsHiddenUntilATapForTenSeconds() throws Exception { Application app=RuntimeEnvironment.getApplication(); start(withClient(state(1,1)));
    java.util.concurrent.TimeUnit ms=java.util.concurrent.TimeUnit.MILLISECONDS;
    assertFalse(open()); assertNull(find(block(),"120,000")); assertNull(find(block(),"480")); assertNotNull(find(block(),"بنكيلي")); assertNotNull(find(block(),"المجموع")); shot("h-hidden",0xffffffff); shot("h-hidden-dark",0xff101010);
    // new numbers while hidden: an edge, never the amount
    JSONObject st=withClient(state(1,1)); st.getJSONArray("rows").getJSONObject(0).put("value",116000).put("short","116,000"); MoneyLineService.apply(app,st.toString()); idle(); assertNull(find(block(),"116,000")); assertNull(find(block(),"4,000")); shot("h-moved",0xffffffff);
    int edge=at(block()).x+block().getWidth();
    raw("سداد"); assertEquals(1,screen().size()); assertTrue(open()); assertEquals(edge,at(block()).x+block().getWidth()); shot("h-shown",0xffffffff);
    // the amounts go and the icons with them: a small ball, at the same edge
    ShadowLooper.idleMainLooper(9500,ms); assertTrue(open()); ShadowLooper.idleMainLooper(600,ms); assertTrue(ball()); assertEquals(edge,at(block()).x+block().getWidth()); shot("h-ball",0xffffffff); shot("h-ball-dark",0xff101010);
    // one tap on it: all of them with their amounts, for ten seconds again
    press(); assertTrue(open()); ShadowLooper.idleMainLooper(9500,ms); assertTrue(open()); ShadowLooper.idleMainLooper(600,ms); assertTrue(ball());
    // within the ten seconds a tap opens the place; the icons go behind the window
    press(); raw("سداد"); assertNotNull(find(panel(),"80,000")); ShadowLooper.idleMainLooper(11000,ms); assertNotNull(find(panel(),"80,000")); assertTrue(ball()); find(panel(),"✕").performClick(); idle(); assertTrue(ball());
    // new numbers leave it a ball
    MoneyLineService.apply(app,withClient(state(1,1)).toString()); idle(); assertTrue(ball()); shot("h-ball-news",0xffffffff);
    press(); raw("＋"); assertNotNull(find(panel(),"على أي حساب؟")); find(panel(),"✕").performClick(); idle(); ShadowLooper.idleMainLooper(10100,ms); assertTrue(ball());
    // opened, then into the app and back: covered, and a ball when the time is over
    press(); assertTrue(open()); MoneyLineService.appFront(true); idle(); MoneyLineService.appFront(false); idle(); assertFalse(open()); ShadowLooper.idleMainLooper(10100,ms); assertTrue(ball());
    // a finger dragging it is not disturbed
    press(); View b=block(); touch(b,0,20,20); touch(b,2,-180,220); ShadowLooper.idleMainLooper(10100,ms); assertTrue(open()); touch(b,1,-180,220); ShadowLooper.idleMainLooper(1100,ms); assertTrue(ball()); }
  boolean ball(){ return find(block(),"KAST")==null&&find(block(),"بنكيلي")==null&&block().getWidth()<90; }
  void press(){ View b=block(); touch(b,0,5,5); touch(b,1,5,5); idle(); }
  // ---- a customer with no device, and their statement ----
  static void whatsapp(Application app,String... pkgs){ for(String p:pkgs){ android.content.pm.PackageInfo i=new android.content.pm.PackageInfo(); i.packageName=p; i.applicationInfo=new android.content.pm.ApplicationInfo(); i.applicationInfo.packageName=p; ShadowPackageManager m=Shadows.shadowOf(app.getPackageManager()); m.installPackage(i);
      android.content.pm.ResolveInfo r=new android.content.pm.ResolveInfo(); r.activityInfo=new android.content.pm.ActivityInfo(); r.activityInfo.packageName=p; r.activityInfo.name=p+".Main"; r.activityInfo.applicationInfo=i.applicationInfo; for(String jid:new String[]{"y"}) m.addResolveInfoForIntent(new Intent(Intent.ACTION_SEND).setType("image/png").setPackage(p),r); } }
  static void done(Application app,String id,String sends) throws Exception { MoneyLineService.apply(app,new JSONObject().put("do","done").put("results",new JSONArray().put(new JSONObject().put("id",id).put("ok",true))).put("offer",new JSONObject().put("id",id).put("name","مجموعة تجريبية").put("sends",new JSONArray(sends)).put("route","/clients?kashf=c9")).toString()); }
  static void pic(Application app,String id,String b) throws Exception { MoneyLineService.apply(app,new JSONObject().put("do","picture").put("id",id).put("base64",b).toString()); }
  static final String ONE="[{label:'🖼️ أرسل له كشف حسابه',phone:'22290000009'}]";
  @Test public void aCustomerWithNoDeviceIsFoundAndTheirStatementIsOneTap() throws Exception { Application app=RuntimeEnvironment.getApplication(); whatsapp(app,"com.whatsapp"); start(withClient(state(1,1)));
    DeviceIndex.save(app,PEOPLE.substring(0,PEOPLE.length()-1)+",{id:'client:c9',n:'مجموعة تجريبية',k:[],p:['90000009'],l:['👤 زبون بلا جهاز · \u2066+222 90000009\u2069','💰 عليه \u206615,000\u2069 أوقية'],u:'/clients',c:1}]");
    tapOn("بنكيلي"); View p=panel(); find(p,"دفعة زبون").performClick(); List<EditText> f=new ArrayList<>(); fields(p,f); f.get(0).setText("5000"); f.get(1).setText("مجموعه"); assertNotNull(find(p,"👤 مجموعة تجريبية")); assertNotNull(find(p,"15,000")); shot("s-client",0xffffffff);
    ((View)find(p,"👤 مجموعة تجريبية").getParent()).performClick(); find(p,"سجّل الدفعة").performClick(); idle(); JSONArray o=MoneyLineService.take(app,System.currentTimeMillis()); assertEquals("client:c9",o.getJSONObject(0).getString("to")); String id=o.getJSONObject(0).getString("id");
    done(app,id,ONE); idle(); assertEquals(2,screen().size()); noSecure(); View bar=screen().get(1); assertNotNull(find(bar,"سُجّلت · مجموعة تجريبية")); shot("s-bar",0xffffffff); shot("s-bar-dark",0xff101010);
    pic(app,id,"aGVsbG8="); idle(); assertNull(Shadows.shadowOf(app).getNextStartedActivity()); // nothing goes before his tap
    find(bar,"أرسل له").performClick(); idle(); assertEquals(1,screen().size()); Intent sent=Shadows.shadowOf(app).getNextStartedActivity(); assertEquals("com.whatsapp",sent.getPackage()); assertEquals("22290000009@s.whatsapp.net",sent.getStringExtra("jid")); assertNotNull(sent.getParcelableExtra(Intent.EXTRA_STREAM));
    assertNull(DeviceIndex.find(DeviceIndex.load(app),new ArrayList<>()).devices.stream().findAny().orElse(null)); assertEquals(3,DeviceIndex.find(DeviceIndex.load(app),new ArrayList<>()).searched); }
  static final String TREE="[{id:'d1',n:'جهاز السوق',k:['demo1@example.com'],p:['90000001'],l:['👤 أحمد التجريبي'],g:'client:a',t:500},{id:'d2',n:'جهاز قديم له',k:['demo2@example.com'],p:['90000001'],l:['👤 أحمد التجريبي','💰 عليه \u20662,000\u2069 أوقية'],g:'client:a',t:100,o:1},{id:'d3',n:'جهاز المقهى',k:['demo3@example.com'],p:['90000001'],l:['👤 أحمد التجريبي'],g:'client:a',t:900},{id:'d4',n:'مكتب النور',k:['demo4@example.com'],p:['90000002'],l:['👤 فاطمة التجريبية'],g:'client:b'},{id:'client:a',n:'أحمد التجريبي',k:[],p:['90000001'],l:['👤 زبون · 3 أجهزة · \u2066+222 90000001\u2069','💰 عليه \u20662,000\u2069 أوقية'],u:'/clients',c:1},{id:'client:b',n:'فاطمة التجريبية',k:[],p:['90000002'],l:['👤 زبون · جهاز واحد'],u:'/clients',c:1}]";
  static int top(View v){ int y=0; while(v.getParent() instanceof View){ y+=v.getTop(); v=(View)v.getParent(); } return y; }
  @Test public void theCustomerFirstThenTheirDevicesFolded() throws Exception { Application app=RuntimeEnvironment.getApplication(); start(withClient(state(1,1))); DeviceIndex.save(app,TREE);
    tapOn("بنكيلي"); View p=panel(); find(p,"دفعة زبون").performClick(); List<EditText> f=new ArrayList<>(); fields(p,f); f.get(0).setText("700"); f.get(1).setText("احمد"); shot("e-folded",0xffffffff);
    assertNotNull(find(p,"أحمد التجريبي")); assertNull(find(p,"جهاز السوق")); assertNull(find(p,"فاطمة")); find(p,"📡 3").performClick(); shot("e-open",0xffffffff);
    // the one with money on it first, then the newest
    assertTrue(top(find(p,"جهاز قديم له"))<top(find(p,"جهاز المقهى"))); assertTrue(top(find(p,"جهاز المقهى"))<top(find(p,"جهاز السوق"))); find(p,"📡 3").performClick(); assertNull(find(p,"جهاز السوق"));
    // a device looked for by its email is in sight under its customer
    f.get(1).setText("demo3"); assertNotNull(find(p,"أحمد التجريبي")); assertNotNull(find(p,"جهاز المقهى")); assertNull(find(p,"جهاز السوق")); find(p,"جهاز المقهى").performClick(); shot("e-device",0xff101010); find(p,"سجّل الدفعة").performClick(); idle(); assertEquals("d3",one(app).getString("to"));
    // the customer themselves: on their account, and it says so; who has one device: on it
    tapOn("بنكيلي"); p=panel(); find(p,"دفعة زبون").performClick(); f.clear(); fields(p,f); f.get(0).setText("700"); f.get(1).setText("احمد"); ((View)find(p,"أحمد التجريبي").getParent()).performClick(); assertNotNull(find(p,"على حساب الزبون كله")); shot("e-customer",0xffffffff); find(p,"سجّل الدفعة").performClick(); idle(); assertEquals("client:a",one(app).getString("to"));
    tapOn("بنكيلي"); p=panel(); find(p,"دفعة زبون").performClick(); f.clear(); fields(p,f); f.get(0).setText("700"); f.get(1).setText("فاطمه"); ((View)find(p,"فاطمة التجريبية").getParent()).performClick(); assertNotNull(find(p,"✓ مكتب النور")); find(p,"سجّل الدفعة").performClick(); idle(); assertEquals("d4",one(app).getString("to"));
    // a debt is the customer's
    tapOn("بنكيلي"); p=panel(); find(p,"دين على زبون").performClick(); f.clear(); fields(p,f); f.get(0).setText("700"); f.get(1).setText("فاطمه"); ((View)find(p,"فاطمة التجريبية").getParent()).performClick(); find(p,"سجّل الدين").performClick(); idle(); assertEquals("client:b",one(app).getString("to")); }

  @Test public void tappedBeforeThePictureItWaits() throws Exception { Application app=RuntimeEnvironment.getApplication(); whatsapp(app,"com.whatsapp","com.whatsapp.w4b"); start(state(1,1)); java.util.concurrent.TimeUnit ms=java.util.concurrent.TimeUnit.MILLISECONDS;
    // two WhatsApps, none saved: asked by name, then it waits for the picture
    done(app,"quick-1",ONE); idle(); find(screen().get(1),"أرسل له").performClick(); assertNotNull(find(screen().get(1),"أي واتساب")); shot("s-which",0xffffffff); find(screen().get(1),"الأعمال").performClick(); assertNotNull(find(screen().get(1),"جارِ تجهيز")); shot("s-wait",0xffffffff);
    pic(app,"quick-other","aGVsbG8="); idle(); assertNull(Shadows.shadowOf(app).getNextStartedActivity()); // another customer's picture is never sent
    pic(app,"quick-1","aGVsbG8="); idle(); assertEquals("com.whatsapp.w4b",Shadows.shadowOf(app).getNextStartedActivity().getPackage()); assertEquals(1,screen().size());
    // a rep's customer: two buttons; no picture at all: STAR NET opens on it; untouched it goes by itself
    WhatsAppChoice.set(app,"personal"); Intent launch=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(app.getPackageName()); android.content.pm.ResolveInfo me=new android.content.pm.ResolveInfo(); me.activityInfo=new android.content.pm.ActivityInfo(); me.activityInfo.packageName=app.getPackageName(); me.activityInfo.name="Main"; me.activityInfo.applicationInfo=app.getApplicationInfo(); Shadows.shadowOf(app.getPackageManager()).addResolveInfoForIntent(launch,me);
    done(app,"quick-2","[{label:'🖼️ الكشف للمندوب حسين',phone:'22290000001'},{label:'🖼️ الكشف للزبون نفسه',phone:'22290000009'}]"); idle(); shot("s-rep",0xffffffff); find(screen().get(1),"للزبون نفسه").performClick(); assertNotNull(find(screen().get(1),"جارِ تجهيز")); pic(app,"quick-2",""); idle(); Intent open=Shadows.shadowOf(app).getNextStartedActivity(); assertEquals("/clients?kashf=c9",open.getStringExtra("r")); assertEquals(1,screen().size());
    done(app,"quick-3",ONE); idle(); find(screen().get(1),"أرسل له").performClick(); ShadowLooper.idleMainLooper(12100,ms); assertEquals("/clients?kashf=c9",Shadows.shadowOf(app).getNextStartedActivity().getStringExtra("r"));
    done(app,"quick-4",ONE); idle(); ShadowLooper.idleMainLooper(25100,ms); assertEquals(1,screen().size()); assertNull(Shadows.shadowOf(app).getNextStartedActivity());
    done(app,"quick-5",ONE); idle(); find(screen().get(1),"✕").performClick(); idle(); assertEquals(1,screen().size()); }
  @Test public void noListYet() throws Exception { start(withClient(state(1,1))); tapOn("بنكيلي"); find(panel(),"دفعة زبون").performClick(); assertNotNull(find(panel(),"لم تصل بعد")); }
  @Test public void listGoesWithTheIcons() throws Exception { Application app=RuntimeEnvironment.getApplication(); start(state(1,1)); DeviceIndex.save(app,PEOPLE); assertTrue(MoneyLineService.isWanted(app)); MoneyLineService.apply(app,""); assertNull(DeviceIndex.load(app)); }
  @Test public void sizes() throws Exception { start(state(2,2)); raw("KAST"); shot("b-2",0xffffffff); }
  @Test public void big() throws Exception { start(state(3,3)); shot("b-3h",0xffffffff); raw("KAST"); shot("b-3",0xffffffff); }
  @Test @Config(qualifiers="w760dp-h360dp-land-xhdpi") public void lying() throws Exception { start(state(3,1)); View b=block(); assertTrue(b.getHeight()+at(b).y<=720); assertTrue(((ViewGroup)b).getChildCount()>1); shot("b-land",0xffffffff); }
}
