@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package os.symbiote.stream

import android.text.format.DateUtils
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.delay

/** The player's clock, read twice a second while it is on screen. */
@Composable
private fun position(): Pair<Long, Long> {
    var now by remember { mutableStateOf(0L to 0L) }
    LaunchedEffect(Playback.video?.url) {
        while (true) {
            val p = Playback.player
            val length = p.duration.takeIf { it > 0 } ?: ((Playback.video?.duration ?: 0) * 1000)
            now = p.currentPosition.coerceAtLeast(0) to length
            delay(500)
        }
    }
    return now
}

@Composable
fun Surface(modifier: Modifier) {
    val playing = Playback.playing
    AndroidView({ PlayerView(it).apply {
        useController = false
        setShutterBackgroundColor(android.graphics.Color.BLACK)
        subtitleView?.setStyle(CaptionStyleCompat(android.graphics.Color.WHITE, 0xB3070709.toInt(), 0, CaptionStyleCompat.EDGE_TYPE_NONE, 0, null))
        player = Playback.player
    } }, modifier, onRelease = { it.player = null }) { it.keepScreenOn = playing }
}

/** The bar above the tabs while something plays and the player is folded away. */
@Composable
fun MiniPlayer() {
    val video = Playback.video ?: return
    val (at, length) = position()
    Column(Modifier.fillMaxWidth().background(Brand.Raised).clickable(onClickLabel = "Open the player") { Ui.expanded = true }) {
        Box(Modifier.fillMaxWidth().height(2.dp).background(Brand.Line)) { if (length > 0) Box(Modifier.fillMaxHeight().fillMaxWidth((at.toFloat() / length).coerceIn(0f, 1f)).background(Brand.Bright)) }
        Row(Modifier.height(64.dp), verticalAlignment = Alignment.CenterVertically) {
            Picture(video.thumb, Modifier.fillMaxHeight().aspectRatio(16f / 9))
            Column(Modifier.weight(1f).padding(start = 12.dp)) {
                Text(video.title.ifEmpty { "Loading" }, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleSmall)
                Text(Playback.error?.let { "Couldn't play this" } ?: video.channel, color = Brand.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
            }
            PlayButton(24)
            IconButton({ Playback.close() }) { Icon(Icons.Close, "Close the player") }
        }
    }
}

@Composable
private fun PlayButton(size: Int) {
    val again = Playback.ended || Playback.error != null
    IconButton({ Playback.toggle() }, Modifier.size((size + 24).dp)) {
        Icon(if (again) Icons.Again else if (Playback.playing) Icons.Pause else Icons.Play, if (again) "Play again" else if (Playback.playing) "Pause" else "Play", Modifier.size(size.dp))
    }
}

/** Picture and controls. The controls fade away while a video plays. */
@Composable
fun Stage(modifier: Modifier, full: Boolean) {
    var shown by remember { mutableStateOf(true) }
    var touched by remember { mutableIntStateOf(0) }
    var options by remember { mutableStateOf(false) }
    var jump by remember { mutableIntStateOf(0) }
    val pictured = Playback.hasPicture
    LaunchedEffect(shown, touched, Playback.playing, options) { if (shown && Playback.playing && pictured && !options) { delay(3500); shown = false } }
    LaunchedEffect(jump) { if (jump != 0) { delay(600); jump = 0 } }
    val visible = shown || !Playback.playing || !pictured
    Box(modifier.background(Color.Black)) {
        Surface(Modifier.fillMaxSize())
        if (!pictured) Playback.video?.let { Picture(it.thumb, Modifier.fillMaxSize()) }
        // Taps: one shows or hides the controls, two on a side jump ten seconds.
        Box(Modifier.fillMaxSize().semantics { contentDescription = "Video"; onClick("Show controls") { shown = !shown; true } }.pointerInput(Unit) {
            detectTapGestures(onTap = { shown = !shown }, onDoubleTap = {
                if (it.x < size.width / 2) { Playback.player.seekBack(); jump = -10 } else { Playback.player.seekForward(); jump = 10 }
            })
        })
        if (jump != 0) Text(if (jump > 0) "+10 s" else "−10 s", Modifier.align(if (jump > 0) Alignment.CenterEnd else Alignment.CenterStart).padding(40.dp).background(Brand.Void.copy(alpha = .7f), androidx.compose.foundation.shape.CircleShape).padding(16.dp, 8.dp), style = MaterialTheme.typography.titleMedium)
        val error = Playback.error
        if (error != null) Column(Modifier.fillMaxSize().background(Brand.Void.copy(alpha = .92f)).padding(start = 24.dp, end = 24.dp, top = 40.dp, bottom = 8.dp).verticalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Text(error, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium)
            Button({ Playback.retry() }) { Text("Try again") }
        }
        AnimatedVisibility(visible || error != null, Modifier.fillMaxSize(), fadeIn(), fadeOut()) { Controls(full, error != null, { touched++ }) { options = true } }
        if (Playback.busy && error == null) CircularProgressIndicator(Modifier.align(Alignment.Center).size(64.dp), strokeWidth = 3.dp)
    }
    if (options) Options { options = false }
}

@Composable
private fun Controls(full: Boolean, failed: Boolean, touch: () -> Unit, options: () -> Unit) {
    val (at, length) = position()
    var drag by remember { mutableStateOf<Float?>(null) }
    val live = Playback.video?.live == true
    val shade = if (failed) Color.Transparent else Brand.Void.copy(alpha = .55f)
    Box(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().background(shade).then(if (full) Modifier.windowInsetsPadding(WindowInsets.displayCutout.only(WindowInsetsSides.Horizontal)) else Modifier).padding(4.dp, 0.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton({ if (full) Ui.full = false else Ui.expanded = false }) { Icon(if (full) Icons.Back else Icons.Down, if (full) "Leave full screen" else "Fold the player away") }
            Text(if (full) Playback.video?.title.orEmpty() else "", Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleSmall)
            val captions = Playback.details?.captions.orEmpty()
            if (captions.isNotEmpty()) IconButton({ touch(); Playback.pickCaption(if (Playback.caption != null) null else captions.preferred()) }) { Icon(Icons.Captions, if (Playback.caption != null) "Turn captions off" else "Turn captions on", tint = if (Playback.caption != null) Brand.Soft else Brand.Ink) }
            IconButton(options) { Icon(Icons.Tune, "Quality, speed and captions") }
        }
        if (failed) return@Box
        if (!Playback.busy) Row(Modifier.align(Alignment.Center).background(shade, androidx.compose.foundation.shape.CircleShape), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            if (Playback.queue.size > 1) IconButton({ Playback.previous() }, enabled = Playback.hasPrevious) { Icon(Icons.Previous, "Previous video") }
            PlayButton(40)
            if (Playback.queue.size > 1) IconButton({ Playback.next() }, enabled = Playback.hasNext) { Icon(Icons.Next, "Next video") }
        }
        Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(shade).then(if (full) Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)) else Modifier).padding(start = 12.dp, end = 4.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            if (live) Text("LIVE", Modifier.weight(1f), color = Brand.Soft, style = MaterialTheme.typography.labelSmall)
            else {
                val point = drag?.let { (it * length).toLong() } ?: at
                Text(clock(point / 1000), style = MaterialTheme.typography.labelSmall)
                Slider(if (length > 0) (point.toFloat() / length).coerceIn(0f, 1f) else 0f, { drag = it; touch() }, Modifier.weight(1f).semantics { contentDescription = "Position" }, enabled = length > 0,
                    onValueChangeFinished = { drag?.let { Playback.player.seekTo((it * length).toLong()) }; drag = null }, colors = SliderDefaults.colors(inactiveTrackColor = Brand.Ink.copy(alpha = .3f)))
                Text(clock(length / 1000), style = MaterialTheme.typography.labelSmall)
            }
            IconButton({ Ui.full = !full }) { Icon(if (full) Icons.Small else Icons.Full, if (full) "Leave full screen" else "Full screen") }
        }
    }
}

/** Captions in the phone's language, people-made ones first. */
fun List<Caption>.preferred(language: String = java.util.Locale.getDefault().language): Caption? =
    firstOrNull { it.lang.substringBefore('-') == language } ?: firstOrNull()

@Composable
private fun Options(close: () -> Unit) {
    ModalBottomSheet(close, containerColor = Brand.Raised, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 24.dp), Arrangement.spacedBy(12.dp)) {
            if (Playback.heights.isNotEmpty()) {
                Heading("Quality")
                val auto = Playback.details?.media is Media.Adaptive
                val all = (if (auto) listOf(0) else emptyList()) + Playback.heights
                Chips(all.map { if (it == 0) "Automatic" else "${it}p" }, all.indexOf(Playback.height)) { Playback.pickHeight(all[it]) }
            }
            Heading("Speed")
            val speeds = listOf(.5f, .75f, 1f, 1.25f, 1.5f, 1.75f, 2f)
            Chips(speeds.map { "${it.toString().removeSuffix(".0")}×" }, speeds.indexOf(Playback.speed)) { Playback.pickSpeed(speeds[it]) }
            val captions = Playback.details?.captions.orEmpty()
            if (captions.isNotEmpty()) {
                Heading("Captions")
                val all = listOf(null) + captions
                Column { all.forEach { c ->
                    Row(Modifier.fillMaxWidth().clickable(role = Role.RadioButton) { Playback.pickCaption(c) }.padding(20.dp, 0.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                        RadioButton(c == Playback.caption, null, Modifier.size(44.dp)); Text(if (c == null) "Off" else if (c.auto) "${c.label} (automatic)" else c.label)
                    }
                } }
            }
        }
    }
}

@Composable
private fun Heading(text: String) = Text(text, Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.titleLarge)

/** The open player: picture on top, everything about the video below. */
@Composable
fun Watch() {
    val video = Playback.video ?: return
    val d = Playback.details
    val seen = stored { positions() }.orEmpty()
    val context = LocalContext.current
    Column(Modifier.fillMaxSize().background(Brand.Black).windowInsetsPadding(WindowInsets.safeDrawing)) {
        Stage(Modifier.fillMaxWidth().aspectRatio(16f / 9), full = false)
        LazyColumn(Modifier.weight(1f)) {
            item {
                Column(Modifier.padding(20.dp, 16.dp, 20.dp, 8.dp), Arrangement.spacedBy(4.dp)) {
                    Text(video.title, style = MaterialTheme.typography.titleLarge)
                    Text(listOfNotNull(video.views.takeIf { it >= 0 }?.let { if (video.live) "${short(it)} watching" else "${short(it)} views" }, video.published.takeIf { it > 0 }?.let(::ago), d?.likes?.takeIf { it >= 0 }?.let { "${short(it)} likes" }).joinToString("  ·  "), color = Brand.Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
            if (d != null) {
                if (video.channel.isNotEmpty()) item {
                    val channel = Channel(video.channelUrl, video.site, video.channel, d.avatar, d.followers)
                    if (video.channelUrl.isNotEmpty()) ChannelRow(channel) { FollowButton(channel) } else Text(video.channel, Modifier.padding(20.dp, 8.dp))
                }
                item {
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(16.dp, 8.dp), Arrangement.spacedBy(8.dp)) {
                        Act(Icons.Save, "Save") { Ui.saving = video }
                        Act(Icons.Share, "Share") { share(context, video.url) }
                        if (Playback.heights.isNotEmpty()) Act(Icons.Sound, "Sound only", Playback.soundOnly) { Playback.pickSoundOnly(!Playback.soundOnly) }
                    }
                }
                if (d.about.isNotBlank()) item {
                    val text = remember(d.about) { (if (d.aboutHtml) android.text.Html.fromHtml(d.about, 0).toString() else d.about).trim() }
                    Fold(text, Modifier.padding(20.dp, 8.dp))
                }
                if (d.chapters.isNotEmpty()) {
                    item { Under("Chapters") }
                    itemsIndexed(d.chapters) { _, c ->
                        Row(Modifier.fillMaxWidth().clickable { Playback.player.seekTo(c.at * 1000) }.heightIn(min = 48.dp).padding(20.dp, 8.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
                            Text(clock(c.at), color = Brand.Soft, style = MaterialTheme.typography.labelSmall); Text(c.title)
                        }
                    }
                }
                val rest = Playback.queue.drop(Playback.index + 1)
                if (rest.isNotEmpty()) {
                    item { Under("Up next") }
                    itemsIndexed(rest) { i, v -> VideoRow(v, seen[v.url] ?: 0) { Playback.play(Playback.queue, Playback.index + 1 + i) } }
                }
                val related = d.related.filter { App.prefs.shorts || it !is Video || !it.short }
                if (related.isNotEmpty()) { item { Under("Related") }; results(related, seen) }
            }
        }
    }
}

@Composable
private fun Under(text: String) = Text(text, Modifier.padding(start = 20.dp, top = 24.dp, bottom = 8.dp), style = MaterialTheme.typography.titleLarge)

@Composable
private fun Act(icon: ImageVector, text: String, on: Boolean = false, run: () -> Unit) =
    FilledTonalButton(run, colors = ButtonDefaults.filledTonalButtonColors(if (on) Brand.Bright else Brand.Raised, if (on) Brand.Void else Brand.Ink), contentPadding = PaddingValues(16.dp, 8.dp)) {
        Icon(icon, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text(text)
    }
