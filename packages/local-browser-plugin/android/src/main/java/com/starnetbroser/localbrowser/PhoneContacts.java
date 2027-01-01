package com.starnetbroser.localbrowser;

import android.Manifest;
import android.app.Activity;
import android.content.ContentProviderOperation;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.OperationApplicationException;
import android.content.SyncAdapterType;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.RemoteException;
import android.provider.ContactsContract;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import android.provider.ContactsContract.CommonDataKinds.StructuredName;
import android.provider.ContactsContract.Data;
import android.provider.ContactsContract.RawContacts;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 📇 The phone's contacts, for «SL-KIT 57 محمد» (lib/contactSync.ts; his Jan 1 2027 ask). It reads names and numbers, changes a contact's NAME, adds a
 * number to one, and adds a new one - each only as the app's list, which he agreed to, says. Nothing is ever deleted, and nothing read here is logged
 * or sent: the names go to the app's own page only.
 */
final class PhoneContacts {

    static final int REQUEST = 7412;
    private static final String PREFS = "starnet_contacts";
    private static final String ASKED = "asked";
    /** Accounts whose contacts follow another app: a change in them is lost or refused. */
    private static final String[] FOLLOWERS = {"whatsapp", "telegram", "securesms", "viber", "facebook", "imo.android", "skype", "tachyon", "snapchat", "botim"};

    private PhoneContacts() {}

    static boolean canRead(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
    }

    private static boolean granted(Context context) {
        return canRead(context) && ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_CONTACTS) == PackageManager.PERMISSION_GRANTED;
    }

    /** {do: status | read | write {items}} → {granted, list | failed}. Takes a moment: never on the drawing thread. */
    static JSONObject apply(Context context, String arg) {
        JSONObject answer = new JSONObject();
        try {
            boolean granted = granted(context);
            answer.put("granted", granted);
            JSONObject in = new JSONObject(arg == null || arg.isEmpty() ? "{}" : arg);
            if (!granted) return answer;
            if ("read".equals(in.optString("do"))) answer.put("list", read(context.getContentResolver()));
            else if ("write".equals(in.optString("do"))) answer.put("failed", write(context.getContentResolver(), in.optJSONArray("items")));
        } catch (JSONException | RuntimeException e) {
            android.util.Log.e("StarNet", "contacts: " + e.getClass().getSimpleName());
            try {
                answer.put("error", "failed");
            } catch (JSONException impossible) {
                // a plain word
            }
        }
        return answer;
    }

    /** Android's question; refused for good before = the app's own settings page, where he allows it. */
    static void ask(Activity activity) {
        if (granted(activity)) return;
        boolean asked = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ASKED, false);
        if (asked && !ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.READ_CONTACTS)) {
            activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + activity.getPackageName())));
            return;
        }
        activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(ASKED, true).apply();
        ActivityCompat.requestPermissions(activity, new String[] {Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS}, REQUEST);
    }

    // ---- reading ----

    private static JSONArray read(ContentResolver from) throws JSONException {
        Map<String, JSONObject> all = new LinkedHashMap<>();
        Map<String, Set<String>> numbers = new HashMap<>();
        try (Cursor c = from.query(Phone.CONTENT_URI, new String[] {Phone.CONTACT_ID, Phone.DISPLAY_NAME_PRIMARY, Phone.NUMBER}, null, null, null)) {
            while (c != null && c.moveToNext()) {
                String id = c.getString(0);
                String number = digits(c.getString(2));
                if (id == null || number.length() < 8) continue;
                if (!all.containsKey(id)) {
                    String name = c.getString(1);
                    all.put(id, new JSONObject().put("c", id).put("n", name == null ? "" : name));
                    numbers.put(id, new LinkedHashSet<>());
                }
                numbers.get(id).add(number);
            }
        }
        JSONArray list = new JSONArray();
        for (Map.Entry<String, JSONObject> e : all.entrySet()) list.put(e.getValue().put("p", new JSONArray(numbers.get(e.getKey()))));
        return list;
    }

    private static String digits(String number) {
        return number == null ? "" : ScreenRead.latin(number).replaceAll("\\D", "");
    }

    /** The phones of the contact whose name stands over a conversation: WhatsApp writes the name there, not the number. */
    static List<String> phonesOf(Context context, String name) {
        List<String> out = new ArrayList<>();
        if (name == null || name.trim().isEmpty() || !canRead(context)) return out;
        try (Cursor c = context.getContentResolver().query(Phone.CONTENT_URI, new String[] {Phone.NUMBER}, Phone.DISPLAY_NAME_PRIMARY + "=?", new String[] {name.trim()}, null)) {
            while (c != null && c.moveToNext() && out.size() < 12) {
                String number = digits(c.getString(0));
                if (number.length() >= 8 && !out.contains(number)) out.add(number);
            }
        } catch (RuntimeException refused) {
            // known by the name alone, as before
        }
        return out;
    }

    // ---- writing ----

    /** The customers whose contact could not be written. */
    private static JSONArray write(ContentResolver to, JSONArray items) {
        Set<String> failed = new LinkedHashSet<>();
        String[] home = null;
        Set<String> followers = followers();
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject w = items.optJSONObject(i);
            if (w == null) continue;
            String op = w.optString("op");
            boolean ok = false;
            try {
                if ("name".equals(op)) ok = rename(to, w.optString("c"), w.optString("name"), followers);
                else if ("phone".equals(op)) ok = addPhone(to, w.optString("c"), w.optString("phone"), followers);
                else if ("add".equals(op)) {
                    if (home == null) home = home(to, followers);
                    ok = add(to, w.optString("name"), w.optString("phone"), home);
                }
            } catch (RemoteException | OperationApplicationException | RuntimeException refused) {
                android.util.Log.e("StarNet", "contact not written: " + refused.getClass().getSimpleName());
            }
            if (!ok) failed.add(w.optString("id"));
        }
        return new JSONArray(failed);
    }

    private static boolean rename(ContentResolver to, String contact, String name, Set<String> followers) throws RemoteException, OperationApplicationException {
        if (contact.isEmpty() || name.trim().isEmpty()) return false;
        ArrayList<ContentProviderOperation> ops = new ArrayList<>();
        for (String raw : raws(to, contact, followers)) {
            List<String> rows = new ArrayList<>();
            try (Cursor c = to.query(Data.CONTENT_URI, new String[] {Data._ID}, Data.RAW_CONTACT_ID + "=? AND " + Data.MIMETYPE + "=?", new String[] {raw, StructuredName.CONTENT_ITEM_TYPE}, null)) {
                while (c != null && c.moveToNext()) rows.add(c.getString(0));
            }
            if (rows.isEmpty()) ops.add(named(ContentProviderOperation.newInsert(Data.CONTENT_URI).withValue(Data.RAW_CONTACT_ID, raw).withValue(Data.MIMETYPE, StructuredName.CONTENT_ITEM_TYPE), name));
            for (String row : rows) ops.add(named(ContentProviderOperation.newUpdate(Data.CONTENT_URI).withSelection(Data._ID + "=?", new String[] {row}), name));
        }
        if (ops.isEmpty()) return false;
        to.applyBatch(ContactsContract.AUTHORITY, ops);
        return true;
    }

    /** All of it in the first name: split into parts, a phone that writes the family name first would turn it round. */
    private static ContentProviderOperation named(ContentProviderOperation.Builder row, String name) {
        return row.withValue(StructuredName.DISPLAY_NAME, name)
            .withValue(StructuredName.GIVEN_NAME, name)
            .withValue(StructuredName.PREFIX, null)
            .withValue(StructuredName.MIDDLE_NAME, null)
            .withValue(StructuredName.FAMILY_NAME, null)
            .withValue(StructuredName.SUFFIX, null)
            .build();
    }

    private static boolean addPhone(ContentResolver to, String contact, String phone, Set<String> followers) throws RemoteException, OperationApplicationException {
        List<String> raws = contact.isEmpty() || phone.isEmpty() ? new ArrayList<>() : raws(to, contact, followers);
        if (raws.isEmpty()) return false;
        ArrayList<ContentProviderOperation> ops = new ArrayList<>();
        ops.add(number(ContentProviderOperation.newInsert(Data.CONTENT_URI).withValue(Data.RAW_CONTACT_ID, raws.get(0)), phone));
        to.applyBatch(ContactsContract.AUTHORITY, ops);
        return true;
    }

    private static ContentProviderOperation number(ContentProviderOperation.Builder row, String phone) {
        return row.withValue(Data.MIMETYPE, Phone.CONTENT_ITEM_TYPE).withValue(Phone.NUMBER, phone).withValue(Phone.TYPE, Phone.TYPE_MOBILE).build();
    }

    private static boolean add(ContentResolver to, String name, String phone, String[] home) throws RemoteException, OperationApplicationException {
        if (name.trim().isEmpty() || phone.isEmpty()) return false;
        try {
            to.applyBatch(ContactsContract.AUTHORITY, fresh(name, phone, home));
        } catch (RemoteException | OperationApplicationException | RuntimeException refused) {
            // that account takes none from outside: where the phone keeps new contacts
            if (home.length == 0) throw refused;
            to.applyBatch(ContactsContract.AUTHORITY, fresh(name, phone, new String[0]));
        }
        return true;
    }

    private static ArrayList<ContentProviderOperation> fresh(String name, String phone, String[] home) {
        ArrayList<ContentProviderOperation> ops = new ArrayList<>();
        ContentProviderOperation.Builder raw = ContentProviderOperation.newInsert(RawContacts.CONTENT_URI);
        if (home.length == 2) raw.withValue(RawContacts.ACCOUNT_TYPE, home[0]).withValue(RawContacts.ACCOUNT_NAME, home[1]);
        else raw.withValue(RawContacts.AGGREGATION_MODE, RawContacts.AGGREGATION_MODE_DEFAULT);
        ops.add(raw.build());
        ops.add(named(ContentProviderOperation.newInsert(Data.CONTENT_URI).withValueBackReference(Data.RAW_CONTACT_ID, 0).withValue(Data.MIMETYPE, StructuredName.CONTENT_ITEM_TYPE), name));
        ops.add(number(ContentProviderOperation.newInsert(Data.CONTENT_URI).withValueBackReference(Data.RAW_CONTACT_ID, 0), phone));
        return ops;
    }

    /** One contact is made of what each account knows of it; those of WhatsApp and the like follow the phone's own. */
    private static List<String> raws(ContentResolver from, String contact, Set<String> followers) {
        List<String> out = new ArrayList<>();
        try (Cursor c = from.query(RawContacts.CONTENT_URI, new String[] {RawContacts._ID, RawContacts.ACCOUNT_TYPE}, RawContacts.CONTACT_ID + "=? AND " + RawContacts.DELETED + "=0", new String[] {contact}, null)) {
            while (c != null && c.moveToNext()) if (!follows(c.getString(1), followers)) out.add(c.getString(0));
        }
        return out;
    }

    /** {type, name} of the account most of his contacts are in; empty = the phone itself. */
    private static String[] home(ContentResolver from, Set<String> followers) {
        Map<String, Integer> count = new HashMap<>();
        Map<String, String[]> which = new HashMap<>();
        try (Cursor c = from.query(RawContacts.CONTENT_URI, new String[] {RawContacts.ACCOUNT_TYPE, RawContacts.ACCOUNT_NAME}, RawContacts.DELETED + "=0", null, null)) {
            while (c != null && c.moveToNext()) {
                String type = c.getString(0);
                String name = c.getString(1);
                if (follows(type, followers) || (type != null && type.toLowerCase(Locale.ROOT).contains("sim"))) continue;
                String key = type + "\n" + name;
                Integer had = count.get(key);
                count.put(key, had == null ? 1 : had + 1);
                which.put(key, type == null || name == null ? new String[0] : new String[] {type, name});
            }
        }
        String best = null;
        for (Map.Entry<String, Integer> e : count.entrySet()) if (best == null || e.getValue() > count.get(best)) best = e.getKey();
        return best == null ? new String[0] : which.get(best);
    }

    private static boolean follows(String type, Set<String> followers) {
        if (type == null) return false;
        if (followers.contains(type)) return true;
        String t = type.toLowerCase(Locale.ROOT);
        for (String f : FOLLOWERS) if (t.contains(f)) return true;
        return false;
    }

    private static Set<String> followers() {
        Set<String> out = new HashSet<>();
        try {
            for (SyncAdapterType t : ContentResolver.getSyncAdapterTypes()) if (ContactsContract.AUTHORITY.equals(t.authority) && !t.supportsUploading()) out.add(t.accountType);
        } catch (RuntimeException unknown) {
            // the names above are enough
        }
        return out;
    }
}
