package os.symbiote.stream

import android.app.NotificationManager
import android.content.Context
import android.graphics.Bitmap
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Runs on a phone or emulator. Plays an openly licensed film that is split into files the way YouTube splits its videos. */
@RunWith(AndroidJUnit4::class)
class PhoneTest {
    private val tools = InstrumentationRegistry.getInstrumentation()
    private val context: Context = tools.targetContext
    private val base = "https://storage.googleapis.com/wvmedia/clear/h264/tears"

    private fun <T> main(work: () -> T): T { var out: T? = null; tools.runOnMainSync { out = work() }; @Suppress("UNCHECKED_CAST") return out as T }
    private fun until(what: String, seconds: Int = 150, test: () -> Boolean) {
        val end = System.currentTimeMillis() + seconds * 1000
        while (!main(test)) { if (System.currentTimeMillis() > end) throw AssertionError("Never happened: $what (${main { "error=${Playback.error} state=${Playback.player.playbackState} at=${Playback.player.currentPosition}" }})"); Thread.sleep(200) }
    }

    private fun picture(w: Int, h: Int, file: String, rate: Int, codec: String, head: Int) = Track("$base/$file", "video/mp4", codec, rate, 0..head, head + 1..head + 776, w, h, 24)
    private fun film(url: String, sizes: Int = 1) = Details(
        Video(url, 0, "Tears of Steel", "Example Films", "https://www.youtube.com/channel/UC${"x".repeat(22)}", duration = 734, views = 123_456, published = 1_700_000_000_000),
        Media.Adaptive("data:application/dash+xml;base64," + android.util.Base64.encodeToString(manifest(listOfNotNull(
            picture(320, 142, "tears_h264_baseline_240p_800.mp4", 769_255, "avc1.42c01e", 826),
            if (sizes < 2) null else picture(854, 380, "tears_h264_main_480p_2000.mp4", 1_774_254, "avc1.4d401f", 828),
            Track("$base/tears_audio_eng.mp4", "audio/mp4", "mp4a.40.2", 131_596, 0..744, 745..1664, rate = 44_100, channels = 2, lang = "en"),
        ), 734.0).toByteArray(), android.util.Base64.NO_WRAP), "application/dash+xml"),
        about = "An open film by the Blender Foundation (CC BY 3.0).", chapters = listOf(Chapter("Opening", 0), Chapter("The bridge", 95)),
    )

    @Before fun clean() { main { Playback.close() }; App.store.forgetAll() }
    @After fun stop() = main { Playback.close() }

    @Test fun plays_changes_quality_and_remembers() {
        ActivityScenario.launch(MainActivity::class.java).use {
            main { Playback.show(film("https://x.example/1", 2), 0); Ui.expanded = true }
            until("playing") { Playback.player.currentPosition > 1500 && Playback.playing }
            assertEquals(listOf(480, 240).sorted(), main { Playback.heights.sorted() }.map { if (it < 300) 240 else 480 })
            shot("player")

            val low = main { Playback.heights.last() }
            main { Playback.pickHeight(low) }
            until("the small picture") { Playback.player.videoFormat?.width == 320 }

            main { Playback.player.seekTo(300_000) }
            until("playing after a jump") { Playback.playing && Playback.player.currentPosition > 300_500 }

            main { Playback.pickSoundOnly(true) }
            until("sound without picture") { Playback.playing && Playback.player.currentTracks.groups.none { g -> g.type == 2 && g.isSelected } }
            main { Playback.pickSoundOnly(false); Playback.player.pause() }
            Thread.sleep(1500)
            assertTrue("position kept", App.store.position("https://x.example/1") > 300_000)
        }
    }

    @Test fun shows_android_a_player_and_plays_on_in_the_background() {
        App.prefs.leave = Leave.SOUND
        val scene = ActivityScenario.launch(MainActivity::class.java)
        main { Playback.show(film("https://x.example/2"), 0) }
        until("playing") { Playback.playing }
        val notes = context.getSystemService(NotificationManager::class.java)
        until("a media notification") { notes.activeNotifications.isNotEmpty() }
        tools.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME)
        val at = main { Playback.player.currentPosition }
        until("sound in the background") { Playback.player.currentPosition > at + 3000 }
        App.prefs.leave = Leave.FLOAT
        main { Playback.close() }
        until("the notification goes away") { notes.activeNotifications.isEmpty() }
        scene.close()
    }

    @Test fun history_off_keeps_nothing() {
        App.prefs.history = false
        try {
            ActivityScenario.launch(MainActivity::class.java).use {
                main { Playback.show(film("https://x.example/3"), 0) }
                until("playing") { Playback.player.currentPosition > 500 }
                main { Playback.close() }
                Thread.sleep(1000)
                assertTrue(App.store.seen().isEmpty())
                assertNull(main { Playback.video })
            }
        } finally { App.prefs.history = true }
    }

    /** Pictures for the README, with made-up channels. */
    @Test fun screens() {
        val names = listOf("Tide Pool Lab", "Night Garden", "Slow Trains", "Clay & Fire", "Kernel Notes")
        val titles = listOf("What lives under one rock", "Planting for moths", "Across the pass in snow", "A teapot from start to finish", "How a scheduler decides", "Reading the tide table", "The quiet hour before frost", "Sleeper car, twelve hours", "Glazes that break", "Memory, page by page")
        val channels = names.mapIndexed { i, n -> Channel("https://www.youtube.com/channel/UC${"abcde"[i].toString().repeat(22)}", 0, n) }
        val now = System.currentTimeMillis()
        val videos = titles.mapIndexed { i, t -> Video("https://x.example/s$i", 0, t, names[i % 5], channels[i % 5].url, art(i), 240L + i * 137, false, 900L * (i + 1) * (i + 3), now - (i + 1) * 5_400_000L * (i + 1)) }
        App.store.follow(channels)
        channels.forEachIndexed { i, c -> App.store.setFresh(c, videos.filterIndexed { n, _ -> n % 5 == i }) }
        App.store.watched(videos[2], 200_000)
        App.store.put(Store.LATER, videos[1], true)
        ActivityScenario.launch(MainActivity::class.java).use {
            Thread.sleep(6000); shot("following")
            main { Ui.tab(Page.Library) }; Thread.sleep(2500); shot("library")
            main { Ui.go(Page.Settings) }; Thread.sleep(2500); shot("settings")
            main { Ui.go(Page.About) }; Thread.sleep(2500); shot("about")
            main { Ui.back(); Ui.back(); Ui.go(Page.Search) }; Thread.sleep(3000); shot("search")
        }
        channels.forEach { App.store.unfollow(it.url) }
        App.store.put(Store.LATER, videos[1], false)
    }

    private fun art(i: Int): String {
        val b = Bitmap.createBitmap(480, 270, Bitmap.Config.ARGB_8888); val c = android.graphics.Canvas(b); val r = java.util.Random(i * 7L + 3)
        c.drawColor(android.graphics.Color.HSVToColor(floatArrayOf((i * 47f) % 360, .5f, .28f)))
        val p = android.graphics.Paint(1)
        repeat(7) { p.color = android.graphics.Color.HSVToColor(150, floatArrayOf((i * 47f + r.nextInt(60)) % 360, .45f, .45f + r.nextFloat() * .4f)); c.drawCircle(r.nextInt(480).toFloat(), 120f + r.nextInt(200), 40f + r.nextInt(110), p) }
        val f = context.cacheDir.resolve("art$i.png"); f.outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return "file://$f"
    }

    private fun shot(name: String) {
        val b = tools.uiAutomation.takeScreenshot() ?: return
        context.getExternalFilesDir(null)!!.resolve("$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
