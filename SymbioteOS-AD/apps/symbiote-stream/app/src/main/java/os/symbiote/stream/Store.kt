package os.symbiote.stream

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit

data class Seen(val video: Video, val position: Long, val at: Long)
data class MyList(val id: Long, val name: String, val count: Int, val thumb: String)

/** Followed channels, history and lists. It all lives in one database in the app's private folder. */
class Store(context: Context, name: String? = "stream.db") : SQLiteOpenHelper(context, name, null, 1) {
    /** Goes up with every change, so open screens reload. */
    var version by mutableIntStateOf(0)
        private set

    override fun onConfigure(db: SQLiteDatabase) = db.setForeignKeyConstraintsEnabled(true)

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("create table video(url text primary key, site int, title text, channel text, channel_url text, thumb text, duration int, live int, views int, published int, short int)")
        db.execSQL("create table channel(url text primary key, site int, name text, avatar text)")
        db.execSQL("create table fresh(video text primary key references video(url) on delete cascade, channel text references channel(url) on delete cascade)")
        db.execSQL("create table seen(video text primary key references video(url) on delete cascade, position int, at int)")
        db.execSQL("create table list(id integer primary key, name text)")
        db.execSQL("create table entry(list int references list(id) on delete cascade, video text references video(url) on delete cascade, at int, primary key(list, video))")
        db.execSQL("insert into list values($LATER, 'Watch later')")
    }

    override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) = Unit

    private fun change(work: SQLiteDatabase.() -> Unit) {
        writableDatabase.run { beginTransaction(); try { work(); setTransactionSuccessful() } finally { endTransaction() } }
        android.os.Handler(android.os.Looper.getMainLooper()).post { version++ }
    }

    private fun SQLiteDatabase.keep(v: Video) {
        val row = ContentValues().apply {
            put("url", v.url); put("site", v.site); put("title", v.title); put("channel", v.channel); put("channel_url", v.channelUrl); put("thumb", v.thumb)
            put("duration", v.duration); put("live", v.live); put("views", v.views); put("published", v.published); put("short", v.short)
        }
        if (insertWithOnConflict("video", null, row, SQLiteDatabase.CONFLICT_IGNORE) == -1L) {
            // A feed knows less than the video page: never replace something known with nothing.
            if (v.duration == 0L) row.remove("duration")
            if (v.views < 0) row.remove("views")
            if (v.published == 0L) row.remove("published")
            if (v.thumb.isEmpty()) row.remove("thumb")
            update("video", row, "url=?", arrayOf(v.url))
        }
    }

    private fun Cursor.video(): Video {
        fun s(n: String) = getString(getColumnIndexOrThrow(n)).orEmpty()
        fun l(n: String) = getLong(getColumnIndexOrThrow(n))
        return Video(s("url"), l("site").toInt(), s("title"), s("channel"), s("channel_url"), s("thumb"), l("duration"), l("live") == 1L, l("views"), l("published"), l("short") == 1L)
    }

    private fun <T> query(sql: String, vararg args: Any, row: Cursor.() -> T): List<T> =
        readableDatabase.rawQuery(sql, args.map { it.toString() }.toTypedArray()).use { c -> buildList { while (c.moveToNext()) add(c.row()) } }

    /** Drops videos nothing points at any more, so clearing history really clears it. */
    private fun SQLiteDatabase.sweep() =
        execSQL("delete from video where url not in (select video from fresh union select video from seen union select video from entry)")

    // Channels

    fun channels(): List<Channel> = query("select * from channel order by name collate nocase") { Channel(getString(0), getInt(1), getString(2), getString(3).orEmpty()) }
    fun follows(url: String): Boolean = query("select 1 from channel where url=?", url) { 1 }.isNotEmpty()

    fun follow(channels: List<Channel>) = change {
        channels.forEach {
            val row = ContentValues().apply { put("url", it.url); put("site", it.site); put("name", it.name); put("avatar", it.avatar) }
            insertWithOnConflict("channel", null, row, if (it.avatar.isEmpty()) SQLiteDatabase.CONFLICT_IGNORE else SQLiteDatabase.CONFLICT_REPLACE)
        }
    }

    fun unfollow(url: String) = change { delete("channel", "url=?", arrayOf(url)); sweep() }

    // New videos of followed channels

    fun fresh(shorts: Boolean): List<Video> =
        query("select v.* from fresh f join video v on v.url=f.video where ? or v.short=0 order by v.published desc limit 400", if (shorts) 1 else 0) { video() }

    fun setFresh(channel: Channel, videos: List<Video>) = change {
        delete("fresh", "channel=?", arrayOf(channel.url))
        if (query("select 1 from channel where url=?", channel.url) { 1 }.isNotEmpty()) videos.forEach {
            keep(it)
            insertWithOnConflict("fresh", null, ContentValues().apply { put("video", it.url); put("channel", channel.url) }, SQLiteDatabase.CONFLICT_REPLACE)
        }
        sweep()
    }

    // History

    fun seen(): List<Seen> = query("select v.*, s.position, s.at from seen s join video v on v.url=s.video order by s.at desc limit 500") {
        Seen(video(), getLong(columnCount - 2), getLong(columnCount - 1))
    }

    /** Milliseconds watched per video, for the progress line under a picture. */
    fun positions(): Map<String, Long> = query("select video, position from seen") { getString(0) to getLong(1) }.toMap()
    fun position(url: String): Long = query("select position from seen where video=?", url) { getLong(0) }.firstOrNull() ?: 0

    fun watched(video: Video, position: Long) = change {
        keep(video)
        insertWithOnConflict("seen", null, ContentValues().apply { put("video", video.url); put("position", position); put("at", System.currentTimeMillis()) }, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun forget(url: String) = change { delete("seen", "video=?", arrayOf(url)); sweep() }
    fun forgetAll() = change { delete("seen", null, null); sweep() }

    // Lists

    fun lists(): List<MyList> = query("""select l.id, l.name, count(e.video), (select v.thumb from entry x join video v on v.url=x.video where x.list=l.id order by x.at desc limit 1)
        from list l left join entry e on e.list=l.id group by l.id order by l.id""") { MyList(getLong(0), getString(1), getInt(2), getString(3).orEmpty()) }

    fun list(id: Long): List<Video> = query("select v.* from entry e join video v on v.url=e.video where e.list=? order by e.at", id) { video() }
    fun listsWith(url: String): Set<Long> = query("select list from entry where video=?", url) { getLong(0) }.toSet()
    fun newList(name: String): Long { var id = 0L; change { id = insertOrThrow("list", null, ContentValues().apply { put("name", name) }) }; return id }
    fun renameList(id: Long, name: String) = change { update("list", ContentValues().apply { put("name", name) }, "id=?", arrayOf("$id")) }
    fun dropList(id: Long) = change { if (id != LATER) { delete("list", "id=?", arrayOf("$id")); sweep() } }

    fun put(id: Long, video: Video, on: Boolean) = change {
        if (on) { keep(video); insertWithOnConflict("entry", null, ContentValues().apply { put("list", id); put("video", video.url); put("at", System.currentTimeMillis()) }, SQLiteDatabase.CONFLICT_IGNORE) }
        else { delete("entry", "list=? and video=?", arrayOf("$id", video.url)); sweep() }
    }

    companion object { const val LATER = 1L }
}

/** What happens to a playing video when you leave the app. */
enum class Leave(val label: String) { FLOAT("Keep it in a small window"), SOUND("Keep only the sound"), PAUSE("Pause") }

class Prefs(context: Context) {
    private val file = context.getSharedPreferences("stream", Context.MODE_PRIVATE)
    var history by flag("history", true)
    var next by flag("next", false)
    var shorts by flag("shorts", true)
    var leave: Leave
        get() = Leave.entries.getOrElse(file.getInt("leave", 0)) { Leave.FLOAT }
        set(v) = file.edit { putInt("leave", v.ordinal) }
    /** Tallest picture to load. 0 lets the connection decide. */
    var height: Int
        get() = file.getInt("height", 0)
        set(v) = file.edit { putInt("height", v) }
    var site: Int
        get() = file.getInt("site", Site.YOUTUBE.id)
        set(v) = file.edit { putInt("site", v) }
    var peertube: String
        get() = file.getString("peertube", "").orEmpty()
        set(v) = file.edit { putString("peertube", v) }

    private fun flag(name: String, start: Boolean) = object : kotlin.properties.ReadWriteProperty<Any?, Boolean> {
        override fun getValue(thisRef: Any?, property: kotlin.reflect.KProperty<*>) = file.getBoolean(name, start)
        override fun setValue(thisRef: Any?, property: kotlin.reflect.KProperty<*>, value: Boolean) = file.edit { putBoolean(name, value) }
    }
}
