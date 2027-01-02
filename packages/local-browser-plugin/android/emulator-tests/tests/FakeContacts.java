package com.starnetbroser.localbrowser;
import android.content.*; import android.database.*; import android.net.Uri; import java.util.*;
import android.provider.ContactsContract; import android.provider.ContactsContract.*; import android.provider.ContactsContract.CommonDataKinds.*;
/** The phone's contacts in memory: what PhoneContacts asks of them, and nothing else. */
class FakeContacts extends ContentProvider {
  static class Raw { long id, contact; String type, account; }
  static class Row { long id, raw; String mime; final ContentValues v=new ContentValues(); }
  final List<Raw> raws=new ArrayList<>(); final List<Row> rows=new ArrayList<>(); long next=100; int deletes; String refuse;
  long add(long contact,String type,String account,String name,String phone){ Raw r=new Raw(); r.id=next++; r.contact=contact; r.type=type; r.account=account; raws.add(r);
    if(name!=null){ Row n=row(r.id,StructuredName.CONTENT_ITEM_TYPE); n.v.put(StructuredName.DISPLAY_NAME,name); n.v.put(StructuredName.FAMILY_NAME,"قديم"); }
    row(r.id,Phone.CONTENT_ITEM_TYPE).v.put(Phone.NUMBER,phone); return r.id; }
  Row row(long raw,String mime){ Row n=new Row(); n.id=next++; n.raw=raw; n.mime=mime; rows.add(n); return n; }
  Raw raw(long id){ for(Raw r:raws) if(r.id==id) return r; return null; }
  String name(long raw){ for(Row r:rows) if(r.raw==raw && r.mime.equals(StructuredName.CONTENT_ITEM_TYPE)) { if(r.v.get(StructuredName.FAMILY_NAME)!=null && r.v.get(StructuredName.GIVEN_NAME)!=null) throw new AssertionError("an old part stayed"); return r.v.getAsString(StructuredName.DISPLAY_NAME); } return null; }
  /** As Android: a writable account's name before WhatsApp's. */
  String nameOf(long contact){ String s=null; for(Raw r:raws) if(r.contact==contact && name(r.id)!=null && (s==null || !"com.whatsapp".equals(r.type))) s=name(r.id); return s; }
  List<String> phones(long raw){ List<String> l=new ArrayList<>(); for(Row r:rows) if(r.raw==raw && r.mime.equals(Phone.CONTENT_ITEM_TYPE)) l.add(r.v.getAsString(Phone.NUMBER)); return l; }
  @Override public boolean onCreate(){ return true; }
  @Override public Cursor query(Uri u,String[] p,String s,String[] a,String o){ MatrixCursor c=new MatrixCursor(p);
    if(u.equals(Phone.CONTENT_URI)) { for(Row r:rows) if(r.mime.equals(Phone.CONTENT_ITEM_TYPE)) { long k=raw(r.raw).contact; String n=nameOf(k); if(s!=null){ if(!s.equals(Phone.DISPLAY_NAME_PRIMARY+"=?")) throw new IllegalArgumentException(s); if(!a[0].equals(n)) continue; } Object[] v=new Object[p.length]; for(int i=0;i<p.length;i++) v[i]=p[i].equals(Phone.CONTACT_ID)?(Object)k:p[i].equals(Phone.NUMBER)?r.v.get(Phone.NUMBER):p[i].equals(Phone.DISPLAY_NAME_PRIMARY)?n:bad(p[i]); c.addRow(v); } return c; }
    if(u.equals(RawContacts.CONTENT_URI)) { for(Raw r:raws) { if(a!=null && r.contact!=Long.parseLong(a[0])) continue; Object[] v=new Object[p.length]; for(int i=0;i<p.length;i++) v[i]=p[i].equals(RawContacts._ID)?(Object)r.id:p[i].equals(RawContacts.ACCOUNT_TYPE)?r.type:p[i].equals(RawContacts.ACCOUNT_NAME)?r.account:bad(p[i]); c.addRow(v); } return c; }
    if(u.equals(Data.CONTENT_URI)) { for(Row r:rows) if(r.raw==Long.parseLong(a[0]) && r.mime.equals(a[1])) c.addRow(new Object[]{r.id}); return c; }
    throw new IllegalArgumentException(""+u); }
  static Object bad(String s){ throw new IllegalArgumentException(s); }
  @Override public Uri insert(Uri u,ContentValues v){ if(u.equals(RawContacts.CONTENT_URI)) { if(refuse!=null && refuse.equals(v.getAsString(RawContacts.ACCOUNT_TYPE))) throw new IllegalArgumentException("account"); Raw r=new Raw(); r.id=next++; r.contact=r.id; r.type=v.getAsString(RawContacts.ACCOUNT_TYPE); r.account=v.getAsString(RawContacts.ACCOUNT_NAME); raws.add(r); return ContentUris.withAppendedId(u,r.id); }
    Row r=row(v.getAsLong(Data.RAW_CONTACT_ID),v.getAsString(Data.MIMETYPE)); r.v.putAll(v); return ContentUris.withAppendedId(u,r.id); }
  @Override public int update(Uri u,ContentValues v,String s,String[] a){ for(Row r:rows) if(r.id==Long.parseLong(a[0])) { r.v.putAll(v); return 1; } return 0; }
  @Override public int delete(Uri u,String s,String[] a){ deletes++; return 0; }
  @Override public String getType(Uri u){ return null; }
}
