package os.symbiote.stream

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.exoplayer.dash.manifest.DashManifestParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class PiecesTest {
    private fun track(h: Int, mime: String = "video/mp4", codec: String = "avc1.4D401F", rate: Int = h * 1000) =
        Track("https://x.example/v?a=1&b=$h", mime, codec, rate, 0..700, 701..1500, width = h * 16 / 9, height = h, fps = 30)
    private fun sound(lang: String?, original: Boolean) =
        Track("https://x.example/a?l=$lang", "audio/mp4", "mp4a.40.2", 128_000, 0..600, 601..900, rate = 44_100, channels = 2, lang = lang, name = lang?.let { "\"$it\" & more" }, original = original)

    @Test fun `the manifest is one the player can read`() {
        val text = manifest(listOf(track(720), track(360), track(1080, "video/webm", "vp9"), sound("en-US", true), sound("de", false)), 61.5)
        val read = DashManifestParser().parse(Uri.parse("https://x.example/"), text.byteInputStream())
        assertEquals(61_500, read.durationMs)
        val sets = read.getPeriod(0).adaptationSets
        assertEquals(listOf(C.TRACK_TYPE_VIDEO, C.TRACK_TYPE_VIDEO, C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_AUDIO), sets.map { it.type })
        assertEquals(listOf(360, 720), sets[0].representations.map { it.format.height })
        assertEquals("https://x.example/v?a=1&b=360", sets[0].representations[0].baseUrls[0].url)
        assertEquals(701L, sets[0].representations[0].indexUri!!.start)
        assertEquals("en-us", sets[2].representations[0].format.language)
        assertTrue(sets[2].representations[0].format.roleFlags and C.ROLE_FLAG_MAIN != 0)
        assertTrue(sets[3].representations[0].format.roleFlags and C.ROLE_FLAG_DUB != 0)
    }

    @Test fun `a track without an index is left out`() {
        assertTrue(track(720).usable)
        assertFalse(track(720).copy(index = 0..0).usable)
        assertFalse(track(720).copy(codec = "").usable)
        assertFalse(track(720).copy(init = -1..-1).usable)
    }

    private val a = "UC" + "a".repeat(22)
    private val b = "UC" + "b".repeat(22)

    @Test fun `channels survive a round trip`() {
        val all = listOf(Channel("https://www.youtube.com/channel/$a", 0, "Öne \"two\""), Channel("https://framatube.org/accounts/x", 3, "X"))
        assertEquals(all, Subs.read(Subs.write(all)))
    }

    @Test fun `reads YouTube's csv`() {
        val csv = "\uFEFFChannel Id,Channel Url,Channel Title\r\n$a,http://www.youtube.com/channel/$a,First\r\n$b,http://www.youtube.com/channel/$b,\"Second, with comma\"\r\n\r\n"
        assertEquals(listOf("First", "Second, with comma"), Subs.read(csv).map { it.name })
    }

    @Test fun `reads FreeTube's profiles and drops repeats`() {
        val line = """{"_id":"allChannels","name":"All","subscriptions":[{"id":"$a","name":"First","thumbnail":null},{"id":"$b","name":"Second"}]}"""
        assertEquals(listOf("https://www.youtube.com/channel/$a", "https://www.youtube.com/channel/$b"), Subs.read("$line\n$line").map { it.url })
    }

    @Test fun `a wrong file gives nothing`() {
        listOf("", "{", "{}", "hello", "a,b,c", "{\"subscriptions\":[{\"service_id\":9,\"url\":\"https://x\"}]}", "{\"subscriptions\":[{\"service_id\":0,\"url\":\"javascript:x\"}]}").forEach { assertEquals(it, emptyList<Channel>(), Subs.read(it)) }
    }

    @Test fun `the store keeps, orders and forgets`() {
        val s = Store(RuntimeEnvironment.getApplication(), null)
        val one = Channel("c1", 0, "zeta"); val two = Channel("c2", 0, "Alpha")
        s.follow(listOf(one, two))
        assertEquals(listOf("Alpha", "zeta"), s.channels().map { it.name })
        s.setFresh(one, listOf(Video("v1", 0, "old", published = 1), Video("v2", 0, "new", published = 9, short = true)))
        assertEquals(listOf("v2", "v1"), s.fresh(true).map { it.url })
        assertEquals(listOf("v1"), s.fresh(false).map { it.url })

        s.watched(Video("v1", 0, "old", duration = 60), 5000)
        s.setFresh(one, listOf(Video("v1", 0, "old, renamed")))
        assertEquals("old, renamed" to 60L, s.seen().single().video.let { it.title to it.duration })
        assertEquals(mapOf("v1" to 5000L), s.positions())

        s.put(Store.LATER, Video("v3", 0, "later"), true); s.put(Store.LATER, Video("v3", 0, "later"), true)
        assertEquals(1, s.lists().single().count)
        assertEquals(setOf(Store.LATER), s.listsWith("v3"))
        s.dropList(Store.LATER)
        assertEquals(1, s.lists().size)
        val mine = s.newList("Mine"); s.put(mine, Video("v4", 0, "x"), true); s.dropList(mine)
        assertEquals(1, s.lists().size)

        s.unfollow("c1"); s.forgetAll()
        assertEquals(emptyList<Video>(), s.fresh(true))
        val left = s.readableDatabase.rawQuery("select url from video", null).use { c -> buildList { while (c.moveToNext()) add(c.getString(0)) } }
        assertEquals("only the saved video is left", listOf("v3"), left)
        // A refresh that finishes after an unfollow must not bring the channel back.
        s.setFresh(one, listOf(Video("v9", 0, "late")))
        assertEquals(emptyList<Video>(), s.fresh(true))
        ShadowLooper.idleMainLooper()
        assertTrue(s.version > 0)
    }

    @Test fun `resuming starts over near either end`() {
        assertEquals(0, Playback.resumeAt(3_000, 600))
        assertEquals(60_000, Playback.resumeAt(60_000, 600))
        assertEquals(0, Playback.resumeAt(595_000, 600))
        assertEquals(60_000, Playback.resumeAt(60_000, 0))
    }

    @Test fun `numbers read well`() {
        assertEquals("999", short(999)); assertEquals("1.2K", short(1_234)); assertEquals("1K", short(1_050)); assertEquals("12K", short(12_900)); assertEquals("3.4M", short(3_400_000))
        assertEquals("0:05", clock(5)); assertEquals("1:01:01", clock(3661))
    }

    @Test fun `captions follow the phone's language`() {
        val all = listOf(Caption("German", "de", "1", "text/vtt", false), Caption("English", "en-GB", "2", "text/vtt", true))
        assertEquals("2", all.preferred("en")!!.url); assertEquals("1", all.preferred("fr")!!.url)
    }
}
