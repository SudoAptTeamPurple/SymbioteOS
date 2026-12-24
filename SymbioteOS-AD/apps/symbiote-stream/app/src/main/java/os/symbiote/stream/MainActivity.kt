package os.symbiote.stream

import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        setContent { BrandTheme { Surface(Modifier.fillMaxSize(), color = Brand.Void) { Shell(this) } } }
        if (state == null) take(intent)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); take(intent) }

    private fun take(intent: Intent?) {
        val text = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.dataString
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
            else -> null
        }
        if (text != null) Ui.open(text)
    }

    // Leaving the app

    private val floats get() = App.prefs.leave == Leave.FLOAT && Playback.playing && Playback.hasPicture

    private fun window(): PictureInPictureParams {
        val shape = Playback.shape.coerceIn(0.42f, 2.39f)
        return PictureInPictureParams.Builder().setAspectRatio(Rational((shape * 1000).toInt(), 1000))
            .apply { if (Build.VERSION.SDK_INT >= 31) setAutoEnterEnabled(floats) }.build()
    }

    fun updateWindow() = setPictureInPictureParams(window())

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (floats && Build.VERSION.SDK_INT < 31) enterPictureInPictureMode(window())
    }

    override fun onPictureInPictureModeChanged(on: Boolean, config: Configuration) {
        super.onPictureInPictureModeChanged(on, config)
        Ui.floating = on
        // The window either grew back into the app or was thrown away. Only then is the activity already stopped.
        if (!on && lifecycle.currentState == androidx.lifecycle.Lifecycle.State.CREATED) Playback.player.pause()
        else if (!on && Playback.video != null) Ui.expanded = true
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations && App.prefs.leave == Leave.PAUSE) Playback.player.pause()
    }

    fun turn(full: Boolean) {
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (full) bars.hide(WindowInsetsCompat.Type.systemBars()) else bars.show(WindowInsetsCompat.Type.systemBars())
        // An upright video fills an upright screen.
        requestedOrientation = if (full && Playback.shape > 1) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }
}

@Composable
private fun Shell(activity: MainActivity) {
    val video = Playback.video
    LaunchedEffect(Playback.playing, Playback.shape, Playback.hasPicture, App.prefs.leave) { activity.updateWindow() }
    if (Ui.floating) { os.symbiote.stream.Surface(Modifier.fillMaxSize()); return }

    // A phone turned on its side has no room for anything but the picture.
    val config = LocalConfiguration.current
    val sideways = config.orientation == Configuration.ORIENTATION_LANDSCAPE && config.screenHeightDp < 480
    val open = Ui.expanded && video != null
    val full = open && (Ui.full || sideways)
    LaunchedEffect(open && Ui.full, full) { activity.turn(full) }
    LaunchedEffect(video == null) { if (video == null) { Ui.expanded = false; Ui.full = false } }
    BackHandler(Ui.full || Ui.expanded || Ui.stack.size > 1 || Ui.stack.first().page != Page.Following) { Ui.back() }

    Box(Modifier.fillMaxSize()) {
        when {
            full -> Stage(Modifier.fillMaxSize(), full = true)
            open -> Watch()
            else -> Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f).windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
                    key(Ui.here) { Screen(Ui.here) }
                }
                if (!WindowInsets.isImeVisible) { MiniPlayer(); Tabs() }
            }
        }
        Ui.saving?.let { SaveSheet(it) }
        Ui.notice?.let {
            LaunchedEffect(it) { delay(4000); Ui.notice = null }
            Snackbar(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp).padding(bottom = 80.dp), containerColor = Brand.Raised, contentColor = Brand.Ink) { Text(it) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
private val WindowInsets.Companion.isImeVisible @Composable get() = ime.getBottom(androidx.compose.ui.platform.LocalDensity.current) > 0

@Composable
private fun Tabs() {
    val all: List<Triple<Page, ImageVector, String>> = listOf(Triple(Page.Following, Icons.Following, "Following"), Triple(Page.Browse, Icons.Browse, "Browse"), Triple(Page.Library, Icons.Library, "Library"))
    NavigationBar(containerColor = Brand.Surface) {
        all.forEach { (page, icon, name) ->
            NavigationBarItem(Ui.stack.first().page == page, { Ui.tab(page) }, { Icon(icon, null) }, label = { Text(name) }, colors = NavigationBarItemDefaults.colors(
                selectedIconColor = Brand.Ink, selectedTextColor = Brand.Ink, indicatorColor = Brand.Deep, unselectedIconColor = Brand.Muted, unselectedTextColor = Brand.Muted))
        }
    }
}
