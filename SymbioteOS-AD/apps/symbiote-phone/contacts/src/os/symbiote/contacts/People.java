/*
 * Symbiote Contacts: reading and writing Android's own contacts store.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.contacts;

import android.content.ContentProviderOperation;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.SyncAdapterType;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.ContactsContract.AggregationExceptions;
import android.provider.ContactsContract.CommonDataKinds.Email;
import android.provider.ContactsContract.CommonDataKinds.Note;
import android.provider.ContactsContract.CommonDataKinds.Organization;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import android.provider.ContactsContract.CommonDataKinds.StructuredName;
import android.provider.ContactsContract.Contacts;
import android.provider.ContactsContract.Data;
import android.provider.ContactsContract.RawContacts;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Everything goes through Android's contacts store, so Symbiote Contacts shows the same people as every other
 * app, and syncing (for example Proton contacts through a sync app) keeps working underneath it.
 */
final class People {
    private People() {}

    static final class Row {
        long id;
        String lookup, name;
        boolean starred;
    }

    /** One value as shown (a number, an address, the name) and the data rows it came from. */
    static final class Val {
        String value = "", label = "";
        final List<Long> ids = new ArrayList<Long>(); // rows we may change; a joined contact can hold the same number twice
        boolean readOnly; // some row with this value belongs to an account that doesn't take changes (for example a chat app)
        Val() {}
        Val(String v, String l) { value = v; label = l; }
    }

    static final class Detail {
        long id = -1;
        String lookup = "", name = "";
        boolean starred;
        Val ownName = new Val(), org = new Val(), note = new Val(); // ownName is the saved name, not a number Android shows instead
        final List<Val> phones = new ArrayList<Val>();
        final List<Val> emails = new ArrayList<Val>();
        long rawId = -1;  // where new details go: a part of this person that takes changes, or -1 for a new one on the phone
        long anyRaw = -1; // any part of this person, to join a new part to
    }

    static final class Saved {
        long id = -1;
        boolean keptSome; // some changed detail belongs to an account that doesn't take changes and stays as it was
    }

    static List<Row> list(Context c) {
        List<Row> out = new ArrayList<Row>();
        Cursor cur = c.getContentResolver().query(Contacts.CONTENT_URI,
                new String[]{Contacts._ID, Contacts.LOOKUP_KEY, Contacts.DISPLAY_NAME_PRIMARY, Contacts.STARRED},
                null, null, Contacts.SORT_KEY_PRIMARY + " COLLATE LOCALIZED ASC");
        if (cur == null) return out;
        try {
            while (cur.moveToNext()) {
                Row r = new Row();
                r.id = cur.getLong(0);
                r.lookup = cur.getString(1);
                r.name = cur.getString(2);
                if (r.name == null || r.name.trim().isEmpty()) r.name = "No name";
                r.starred = cur.getInt(3) != 0;
                out.add(r);
            }
        } finally { cur.close(); }
        return out;
    }

    static Detail load(Context c, long id) {
        ContentResolver cr = c.getContentResolver();
        Detail d = new Detail();
        d.id = id;
        long nameRaw = -1;
        Cursor cur = cr.query(Contacts.CONTENT_URI, new String[]{Contacts.LOOKUP_KEY, Contacts.DISPLAY_NAME_PRIMARY, Contacts.STARRED,
                        Contacts.NAME_RAW_CONTACT_ID},
                Contacts._ID + "=?", new String[]{String.valueOf(id)}, null);
        if (cur == null) return null;
        try {
            if (!cur.moveToFirst()) return null;
            d.lookup = nz(cur.getString(0));
            d.name = nz(cur.getString(1));
            d.starred = cur.getInt(2) != 0;
            nameRaw = cur.isNull(3) ? -1 : cur.getLong(3);
        } finally { cur.close(); }
        // Which parts of this person may be changed: on the phone, or in an account whose sync app takes changes.
        Set<Long> writable = new LinkedHashSet<Long>();
        cur = cr.query(RawContacts.CONTENT_URI, new String[]{RawContacts._ID, RawContacts.ACCOUNT_TYPE, RawContacts.RAW_CONTACT_IS_READ_ONLY},
                RawContacts.CONTACT_ID + "=? AND " + RawContacts.DELETED + "=0", new String[]{String.valueOf(id)}, RawContacts._ID);
        if (cur != null) {
            try {
                while (cur.moveToNext()) {
                    if (d.anyRaw < 0) d.anyRaw = cur.getLong(0);
                    if (cur.getInt(2) == 0 && accountWritable(cur.getString(1))) writable.add(cur.getLong(0));
                }
            } finally { cur.close(); }
        }
        d.rawId = writable.contains(nameRaw) ? nameRaw : writable.isEmpty() ? -1 : writable.iterator().next();
        List<Val> names = new ArrayList<Val>();
        cur = cr.query(Data.CONTENT_URI, new String[]{Data.MIMETYPE, Data.DATA1, Data.DATA2, Data.DATA3, Data.RAW_CONTACT_ID,
                        Data._ID, Data.IS_READ_ONLY},
                Data.CONTACT_ID + "=?", new String[]{String.valueOf(id)}, Data.IS_PRIMARY + " DESC, " + Data.RAW_CONTACT_ID);
        if (cur == null) return d;
        try {
            while (cur.moveToNext()) {
                String mime = cur.getString(0), v = nz(cur.getString(1));
                long row = cur.getLong(5);
                boolean canWrite = writable.contains(cur.getLong(4)) && cur.getInt(6) == 0;
                if (v.trim().isEmpty()) continue;
                if (Phone.CONTENT_ITEM_TYPE.equals(mime)) {
                    CharSequence label = Phone.getTypeLabel(c.getResources(), cur.getInt(2), cur.getString(3));
                    add(d.phones, v, String.valueOf(label), row, canWrite);
                } else if (Email.CONTENT_ITEM_TYPE.equals(mime)) {
                    CharSequence label = Email.getTypeLabel(c.getResources(), cur.getInt(2), cur.getString(3));
                    add(d.emails, v, String.valueOf(label), row, canWrite);
                } else if (StructuredName.CONTENT_ITEM_TYPE.equals(mime)) {
                    add(names, v, "", row, canWrite);
                } else if (Organization.CONTENT_ITEM_TYPE.equals(mime)) {
                    if (d.org.value.isEmpty()) d.org.value = v;
                    if (d.org.value.equals(v)) keep(d.org, row, canWrite);
                } else if (Note.CONTENT_ITEM_TYPE.equals(mime)) {
                    if (d.note.value.isEmpty()) d.note.value = v;
                    if (d.note.value.equals(v)) keep(d.note, row, canWrite);
                }
            }
        } finally { cur.close(); }
        // The name to edit is the one Android shows, if it is a saved name; a person shown by number has none.
        for (Val n : names) if (n.value.equals(d.name)) { d.ownName = n; break; }
        if (d.ownName.value.isEmpty() && !names.isEmpty()) d.ownName = names.get(0);
        return d;
    }

    private static void add(List<Val> l, String v, String label, long row, boolean canWrite) {
        // names come with no label and must match exactly; numbers and addresses match without spacing and dashes
        for (Val x : l) if (label.isEmpty() ? x.value.equals(v) : same(x.value, v)) { keep(x, row, canWrite); return; }
        Val x = new Val(v, label);
        keep(x, row, canWrite);
        l.add(x);
    }

    private static void keep(Val x, long row, boolean canWrite) {
        if (canWrite) x.ids.add(row); else x.readOnly = true;
    }

    private static boolean same(String a, String b) {
        // "+1 555-0100" and "+1 (555) 0100" are one number; letters and digits of any script count
        return a.replaceAll("[^\\p{L}\\p{N}+@.]", "").equals(b.replaceAll("[^\\p{L}\\p{N}+@.]", ""));
    }

    /** False for accounts whose sync app says it never sends changes back (chat apps and the like); Android would undo the edit. */
    static boolean accountWritable(String type) {
        if (type == null || type.isEmpty()) return true;
        try {
            for (SyncAdapterType t : ContentResolver.getSyncAdapterTypes()) {
                if (ContactsContract.AUTHORITY.equals(t.authority) && type.equals(t.accountType)) return t.supportsUploading();
            }
        } catch (Throwable ignored) {}
        return true; // no sync app (for example a phone maker's own on-phone account): the change stays
    }

    static String nz(String s) { return s == null ? "" : s; }

    /**
     * Saves a new contact (on the phone, no account) or only the changes made to an existing one, row by row, so other
     * numbers, types, job titles, photos and parts of the person from other accounts stay as they were.
     * phones holds number and type label for each row of the edit sheet; row i below d.phones.size() is the edit of d.phones.get(i).
     */
    static Saved save(Context c, Detail d, String name, String org, String note, List<String[]> phones, String email) throws Exception {
        ContentResolver cr = c.getContentResolver();
        ArrayList<ContentProviderOperation> ops = new ArrayList<ContentProviderOperation>();
        Saved s = new Saved();
        Target t = new Target(ops, d);
        if (d.id < 0) {
            t.raw = -1;
            t.ref = 0;
            ops.add(ContentProviderOperation.newInsert(RawContacts.CONTENT_URI)
                    .withValue(RawContacts.ACCOUNT_TYPE, null).withValue(RawContacts.ACCOUNT_NAME, null).build());
            if (!name.isEmpty()) ops.add(t.insert(StructuredName.CONTENT_ITEM_TYPE).withValue(StructuredName.DISPLAY_NAME, name).build());
            for (String[] p : phones) {
                if (p[0].trim().isEmpty()) continue;
                ops.add(t.insert(Phone.CONTENT_ITEM_TYPE).withValue(Phone.NUMBER, p[0].trim()).withValue(Phone.TYPE, typeFor(p[1])).build());
            }
            if (!email.isEmpty()) ops.add(t.insert(Email.CONTENT_ITEM_TYPE).withValue(Email.ADDRESS, email).withValue(Email.TYPE, Email.TYPE_OTHER).build());
            if (!org.isEmpty()) ops.add(t.insert(Organization.CONTENT_ITEM_TYPE).withValue(Organization.COMPANY, org).build());
            if (!note.isEmpty()) ops.add(t.insert(Note.CONTENT_ITEM_TYPE).withValue(Note.NOTE, note).build());
            android.content.ContentProviderResult[] res = cr.applyBatch(ContactsContract.AUTHORITY, ops);
            s.id = contactIdForRaw(cr, ContentUris.parseId(res[0].uri));
            return s;
        }
        if (!name.equals(d.ownName.value.trim())) {
            if (d.ownName.readOnly) s.keptSome = true;
            if (name.isEmpty()) {
                deleteRows(ops, d.ownName.ids);
            } else if (!d.ownName.ids.isEmpty()) {
                // Only the full name is given, so Android splits it into first and last name again; phonetic names stay.
                for (long r : d.ownName.ids) ops.add(update(r).withValue(StructuredName.DISPLAY_NAME, name).build());
            } else {
                long row = rowIn(cr, t.raw, StructuredName.CONTENT_ITEM_TYPE); // one name per part of a person
                ops.add((row >= 0 ? update(row) : t.insert(StructuredName.CONTENT_ITEM_TYPE)).withValue(StructuredName.DISPLAY_NAME, name).build());
            }
        }
        if (!org.equals(d.org.value.trim())) {
            if (d.org.readOnly) s.keptSome = true;
            if (!d.org.ids.isEmpty()) {
                for (long r : d.org.ids) ops.add(update(r).withValue(Organization.COMPANY, org.isEmpty() ? null : org).build()); // keeps job title
            } else if (!org.isEmpty()) {
                long row = rowIn(cr, t.raw, Organization.CONTENT_ITEM_TYPE);
                ops.add((row >= 0 ? update(row) : t.insert(Organization.CONTENT_ITEM_TYPE)).withValue(Organization.COMPANY, org).build());
            }
        }
        if (!note.equals(d.note.value.trim())) {
            if (d.note.readOnly) s.keptSome = true;
            if (note.isEmpty()) deleteRows(ops, d.note.ids);
            else if (!d.note.ids.isEmpty()) for (long r : d.note.ids) ops.add(update(r).withValue(Note.NOTE, note).build());
            else ops.add(t.insert(Note.CONTENT_ITEM_TYPE).withValue(Note.NOTE, note).build());
        }
        for (int i = 0; i < phones.size(); i++) {
            String n = phones.get(i)[0].trim(), type = phones.get(i)[1];
            if (i >= d.phones.size()) {
                if (!n.isEmpty()) ops.add(t.insert(Phone.CONTENT_ITEM_TYPE).withValue(Phone.NUMBER, n).withValue(Phone.TYPE, typeFor(type)).build());
                continue;
            }
            Val old = d.phones.get(i);
            boolean typeChanged = !type.equals(old.label);
            if (n.equals(old.value.trim()) && !typeChanged) continue;
            if (old.readOnly) s.keptSome = true;
            if (n.isEmpty()) { deleteRows(ops, old.ids); continue; }
            if (old.ids.isEmpty()) {
                ops.add(t.insert(Phone.CONTENT_ITEM_TYPE).withValue(Phone.NUMBER, n).withValue(Phone.TYPE, typeFor(type)).build());
                continue;
            }
            for (long r : old.ids) {
                ContentProviderOperation.Builder b = update(r).withValue(Phone.NUMBER, n);
                if (typeChanged) b.withValue(Phone.TYPE, typeFor(type)).withValue(Phone.LABEL, null);
                ops.add(b.build());
            }
        }
        // Only the first email is on the edit sheet; any others stay as they are.
        Val oldMail = d.emails.isEmpty() ? new Val() : d.emails.get(0);
        if (!email.equals(oldMail.value.trim())) {
            if (oldMail.readOnly) s.keptSome = true;
            if (email.isEmpty()) deleteRows(ops, oldMail.ids);
            else if (!oldMail.ids.isEmpty()) for (long r : oldMail.ids) ops.add(update(r).withValue(Email.ADDRESS, email).build());
            else ops.add(t.insert(Email.CONTENT_ITEM_TYPE).withValue(Email.ADDRESS, email).withValue(Email.TYPE, Email.TYPE_OTHER).build());
        }
        if (!ops.isEmpty()) cr.applyBatch(ContactsContract.AUTHORITY, ops);
        s.id = resolve(cr, d);
        return s;
    }

    /** Where new rows go: the part of the person picked at load, or a new part on the phone, joined to them. */
    private static final class Target {
        final ArrayList<ContentProviderOperation> ops;
        final Detail d;
        long raw;
        int ref = -1;

        Target(ArrayList<ContentProviderOperation> ops, Detail d) { this.ops = ops; this.d = d; raw = d.rawId; }

        ContentProviderOperation.Builder insert(String mime) {
            if (raw < 0 && ref < 0) {
                // Every part of this person is read-only (for example only a chat app has them): keep the edit on the phone.
                ref = ops.size();
                ops.add(ContentProviderOperation.newInsert(RawContacts.CONTENT_URI)
                        .withValue(RawContacts.ACCOUNT_TYPE, null).withValue(RawContacts.ACCOUNT_NAME, null).build());
                if (d.anyRaw >= 0) ops.add(ContentProviderOperation.newUpdate(AggregationExceptions.CONTENT_URI)
                        .withValue(AggregationExceptions.TYPE, AggregationExceptions.TYPE_KEEP_TOGETHER)
                        .withValue(AggregationExceptions.RAW_CONTACT_ID1, d.anyRaw)
                        .withValueBackReference(AggregationExceptions.RAW_CONTACT_ID2, ref).build());
            }
            ContentProviderOperation.Builder b = ContentProviderOperation.newInsert(Data.CONTENT_URI);
            b = raw >= 0 ? b.withValue(Data.RAW_CONTACT_ID, raw) : b.withValueBackReference(Data.RAW_CONTACT_ID, ref);
            return b.withValue(Data.MIMETYPE, mime);
        }
    }

    private static ContentProviderOperation.Builder update(long row) {
        return ContentProviderOperation.newUpdate(ContentUris.withAppendedId(Data.CONTENT_URI, row));
    }

    private static void deleteRows(ArrayList<ContentProviderOperation> ops, List<Long> rows) {
        for (long r : rows) ops.add(ContentProviderOperation.newDelete(ContentUris.withAppendedId(Data.CONTENT_URI, r)).build());
    }

    private static long rowIn(ContentResolver cr, long raw, String mime) {
        if (raw < 0) return -1;
        Cursor cur = cr.query(Data.CONTENT_URI, new String[]{Data._ID}, Data.RAW_CONTACT_ID + "=? AND " + Data.MIMETYPE + "=?",
                new String[]{String.valueOf(raw), mime}, null);
        if (cur == null) return -1;
        try { return cur.moveToFirst() ? cur.getLong(0) : -1; } finally { cur.close(); }
    }

    /** The person's id after a save; joining a new part can give them a new one, the lookup key still finds them. */
    private static long resolve(ContentResolver cr, Detail d) {
        try {
            Uri u = Contacts.lookupContact(cr, Contacts.getLookupUri(d.id, d.lookup));
            if (u != null) return ContentUris.parseId(u);
        } catch (Throwable ignored) {}
        return d.id;
    }

    static int typeFor(String label) {
        if ("Work".equalsIgnoreCase(label)) return Phone.TYPE_WORK;
        if ("Home".equalsIgnoreCase(label)) return Phone.TYPE_HOME;
        return Phone.TYPE_MOBILE;
    }

    private static long contactIdForRaw(ContentResolver cr, long raw) {
        Cursor cur = cr.query(RawContacts.CONTENT_URI, new String[]{RawContacts.CONTACT_ID}, RawContacts._ID + "=?",
                new String[]{String.valueOf(raw)}, null);
        if (cur == null) return -1;
        try { return cur.moveToFirst() && !cur.isNull(0) ? cur.getLong(0) : -1; } finally { cur.close(); }
    }

    static void star(Context c, long id, boolean on) {
        ContentValues v = new ContentValues();
        v.put(Contacts.STARRED, on ? 1 : 0);
        c.getContentResolver().update(Contacts.CONTENT_URI, v, Contacts._ID + "=?", new String[]{String.valueOf(id)});
    }

    static void delete(Context c, String lookup, long id) {
        Uri u = lookup == null || lookup.isEmpty() ? null : Contacts.getLookupUri(id, lookup);
        if (u == null) u = ContentUris.withAppendedId(Contacts.CONTENT_URI, id);
        c.getContentResolver().delete(u, null, null);
    }

    static Uri vcardUri(String lookup) {
        return Uri.withAppendedPath(Contacts.CONTENT_VCARD_URI, lookup);
    }

    /** Contact id for a contact URI another app hands us (view or edit), or -1. */
    static long idFromUri(Context c, Uri u) {
        if (u == null) return -1;
        List<String> seg = u.getPathSegments();
        if (!seg.isEmpty() && ("raw_contacts".equals(seg.get(0)) || "people".equals(seg.get(0)))) {
            // a raw contact (content://com.android.contacts/raw_contacts/5) or an old-style person (content://contacts/people/5),
            // whose number is a raw contact id, not a contact id
            try { return contactIdForRaw(c.getContentResolver(), ContentUris.parseId(u)); } catch (Throwable t) { return -1; }
        }
        try {
            Uri looked = Contacts.lookupContact(c.getContentResolver(), u);
            if (looked != null) return ContentUris.parseId(looked);
        } catch (Throwable ignored) {}
        try { return ContentUris.parseId(u); } catch (Throwable t) { return -1; }
    }

    /** Two letters for the round badge: "Ada Lovelace" gives "AL". */
    static String initials(String name) {
        String[] parts = name.trim().split("\\s+");
        StringBuilder sb = new StringBuilder();
        for (String p : parts) {
            if (p.isEmpty()) continue;
            int cp = p.codePointAt(0);
            if (Character.isLetterOrDigit(cp)) sb.appendCodePoint(Character.toUpperCase(cp));
            if (sb.length() >= 2) break;
        }
        return sb.length() == 0 ? "#" : sb.toString();
    }

    /** Index letter for the list: A to Z, or # for anything else. */
    static String letter(String name) {
        if (name.isEmpty()) return "#";
        int cp = name.codePointAt(0);
        if (!Character.isLetter(cp)) return "#";
        String s = new String(Character.toChars(cp)).toUpperCase();
        String n = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.isEmpty() ? s : n.substring(0, 1);
    }
}
