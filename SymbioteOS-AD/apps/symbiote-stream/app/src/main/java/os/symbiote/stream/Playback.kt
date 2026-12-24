package os.symbiote.stream

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MergingMediaSource
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.session.MediaController
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionToken
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.schabi.newpipe.extractor.services.youtube.YoutubeParsingHelper

/** The one player of the app. Screens read its state here; the service below shows it to Android. */
object Playback {
    lateinit var player: ExoPlayer
        private set
    private lateinit var app: Context
    private lateinit var picker: DefaultTrackSelector
    private lateinit var sources: DefaultMediaSourceFactory
    private val scope: CoroutineScope = MainScope()
    private var loading: Job? = null
    private var controller: com.google.common.util.concurrent.ListenableFuture<MediaController>? = null

    var video by mutableStateOf<Video?>(null); private set
    var details by mutableStateOf<Details?>(null); private set
    var error by mutableStateOf<String?>(null); private set
    var busy by mutableStateOf(false); private set
    var playing by mutableStateOf(false); private set
    var ended by mutableStateOf(false); private set
    var queue by mutableStateOf<List<Video>>(emptyList()); private set
    var index by mutableIntStateOf(0); private set
    /** Heights on offer, tallest first. */
    var heights by mutableStateOf<List<Int>>(emptyList()); private set
    var height by mutableIntStateOf(0); private set
    var speed by mutableStateOf(1f); private set
    var soundOnly by mutableStateOf(false); private set
    var caption by mutableStateOf<Caption?>(null); private set
    /** Width divided by height. */
    var shape by mutableStateOf(16f / 9); private set
    private var retried = 0L

    val hasNext get() = index + 1 < queue.size
    val hasPrevious get() = index > 0
    val hasPicture get() = heights.isNotEmpty() && !soundOnly

    fun start(context: Context) {
        app = context.applicationContext
        picker = DefaultTrackSelector(app)
        val http = OkHttpDataSource.Factory(Net.client)
        val web = ResolvingDataSource.Factory(http) { spec ->
            // YouTube ties a file link to the kind of player that asked for it.
            val agent = if (YoutubeParsingHelper.isVisionOsStreamingUrl(spec.uri.toString())) YoutubeParsingHelper.getVisionOsUserAgent(null) else Net.AGENT
            spec.withAdditionalHeaders(mapOf("User-Agent" to agent))
        }
        sources = DefaultMediaSourceFactory(app).setDataSourceFactory(DefaultDataSource.Factory(app, web))
        player = ExoPlayer.Builder(app).setTrackSelector(picker).setMediaSourceFactory(sources)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
            .setHandleAudioBecomingNoisy(true).setWakeMode(C.WAKE_MODE_NETWORK)
            .setSeekBackIncrementMs(10_000).setSeekForwardIncrementMs(10_000).build()
        player.addListener(Listener)
        scope.launch { while (true) { delay(10_000); if (playing) remember() } }
    }

    /** Plays one video of a list; the rest of the list follows it. */
    fun play(list: List<Video>, at: Int = 0) {
        remember()
        queue = list
        index = at
        open(list[at], null)
    }

    fun play(video: Video) = play(listOf(video))
    fun next() { if (hasNext) { remember(); index++; open(queue[index], null) } }
    fun previous() { if (hasPrevious) { remember(); index--; open(queue[index], null) } }
    fun retry() { video?.let { open(it, player.currentPosition.takeIf { p -> p > 0 }) } }

    fun close() {
        remember()
        loading?.cancel()
        player.stop(); player.clearMediaItems()
        video = null; details = null; error = null; busy = false; queue = emptyList(); index = 0
        controller?.let { MediaController.releaseFuture(it) }
        controller = null
    }

    private fun open(wanted: Video, from: Long?) {
        loading?.cancel()
        player.stop(); player.clearMediaItems()
        video = wanted; details = null; error = null; busy = true; ended = false; caption = null; heights = emptyList(); height = 0; shape = 16f / 9
        loading = scope.launch {
            try {
                val start = from ?: withContext(Dispatchers.IO) { resumeAt(App.store.position(wanted.url), wanted.duration) }
                show(Source.details(wanted.url), start)
            } catch (e: Throwable) {
                busy = false
                error = Source.explain(e)
            }
        }
    }

    internal fun show(d: Details, start: Long) {
        details = d
        video = d.video
        load(d, start)
        connect()
    }

    private fun load(d: Details, at: Long) {
        val about = MediaMetadata.Builder().setTitle(d.video.title).setArtist(d.video.channel)
            .setArtworkUri(d.video.thumb.takeIf { it.isNotEmpty() }?.let(Uri::parse)).build()
        val item = MediaItem.Builder().setMediaId(d.video.url).setMediaMetadata(about).setSubtitleConfigurations(d.captions.map {
            MediaItem.SubtitleConfiguration.Builder(Uri.parse(it.url)).setMimeType(it.mime).setLanguage(it.lang).setLabel(it.label).setId(it.url).build()
        })
        val source = when (val m = d.media) {
            is Media.Adaptive -> sources.createMediaSource(item.setUri(m.uri).setMimeType(m.mime).build())
            is Media.Files -> {
                heights = m.files.map { it.height }.filter { it > 0 }
                val limit = App.prefs.height
                if (height !in heights) height = heights.firstOrNull { limit == 0 || it <= limit } ?: heights.lastOrNull() ?: 0
                val file = m.files.firstOrNull { it.height == height } ?: m.files.first()
                val main = sources.createMediaSource(item.setUri(file.url).setMimeType(file.mime).build())
                file.audio?.let { MergingMediaSource(main, sources.createMediaSource(MediaItem.fromUri(it))) } ?: main
            }
        }
        limits()
        player.setPlaybackSpeed(speed)
        player.setMediaSource(source, if (d.video.live) C.TIME_UNSET else at)
        player.prepare()
        player.play()
    }

    /** Hands the player to Android: media notification, headset buttons and lock screen. */
    private fun connect() {
        if (controller == null) controller = MediaController.Builder(app, SessionToken(app, ComponentName(app, PlaybackService::class.java))).buildAsync()
    }

    fun toggle() {
        when {
            error != null -> retry()
            ended -> { player.seekTo(0); player.play() }
            player.playWhenReady -> player.pause()
            else -> player.play()
        }
    }

    fun pickHeight(value: Int) {
        height = value
        val d = details ?: return
        if (d.media is Media.Files) load(d, player.currentPosition) else limits()
    }

    fun pickSpeed(value: Float) { speed = value; player.setPlaybackSpeed(value) }
    fun pickSoundOnly(value: Boolean) { soundOnly = value; limits() }
    fun pickCaption(value: Caption?) { caption = value; limits() }

    /** Tells the player which tracks it may use: up to the height from Settings, or exactly the one picked for this video. */
    private fun limits() {
        val p = picker.buildUponParameters()
            .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, soundOnly)
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, caption == null)
            .clearOverridesOfType(C.TRACK_TYPE_TEXT).clearOverridesOfType(C.TRACK_TYPE_VIDEO)
            .clearVideoSizeConstraints()
        if (details?.media is Media.Adaptive) {
            val cap = App.prefs.height
            // Upright videos are as tall as others are wide.
            if (cap > 0) p.setMaxVideoSize(cap * 16 / 9 + 2, cap * 16 / 9 + 2)
            if (height > 0) groups(C.TRACK_TYPE_VIDEO).firstNotNullOfOrNull { g ->
                (0 until g.length).filter { g.isTrackSupported(it) && lines(g.getTrackFormat(it).width, g.getTrackFormat(it).height) == height }
                    .takeIf { it.isNotEmpty() }?.let { TrackSelectionOverride(g.mediaTrackGroup, it) }
            }?.let(p::setOverrideForType)
        }
        caption?.let { want ->
            groups(C.TRACK_TYPE_TEXT).firstOrNull { it.getTrackFormat(0).id?.endsWith(want.url) == true }?.let { p.setOverrideForType(TrackSelectionOverride(it.mediaTrackGroup, 0)) }
        }
        picker.setParameters(p)
    }

    private fun groups(type: Int) = player.currentTracks.groups.filter { it.type == type }

    /** The "p" people know: a 1920 by 816 film counts as 1080p. */
    fun lines(width: Int, height: Int): Int = maxOf(minOf(width, height), (maxOf(width, height) * 9 + 8) / 16)

    private fun remember() {
        val v = video ?: return
        if (!App.prefs.history || details == null || player.playbackState == Player.STATE_IDLE) return
        val at = if (v.live) 0 else player.currentPosition
        val known = if (v.duration == 0L && player.duration > 0 && !v.live) v.copy(duration = player.duration / 1000) else v
        scope.launch(Dispatchers.IO) { App.store.watched(known, at) }
    }

    /** Where to go on. A video watched to the end, or barely opened, starts over. */
    fun resumeAt(position: Long, seconds: Long): Long =
        if (position < 5_000 || (seconds > 0 && position > seconds * 1000 - 10_000)) 0 else position

    private object Listener : Player.Listener {
        override fun onIsPlayingChanged(now: Boolean) { playing = now }
        override fun onPlayWhenReadyChanged(wanted: Boolean, reason: Int) { if (!wanted) remember() }

        override fun onPlaybackStateChanged(state: Int) {
            if (state != Player.STATE_IDLE) busy = state == Player.STATE_BUFFERING
            ended = state == Player.STATE_ENDED
            if (!ended) return
            remember()
            if (hasNext) next()
            else if (App.prefs.next) details?.related?.firstOrNull { it is Video && !it.live }?.let { queue = queue + (it as Video); next() }
        }

        override fun onTracksChanged(tracks: Tracks) {
            if (details?.media !is Media.Adaptive) return
            val found = tracks.groups.filter { it.type == C.TRACK_TYPE_VIDEO }
                .flatMap { g -> (0 until g.length).filter { g.isTrackSupported(it) }.map { g.getTrackFormat(it) } }
                .map { lines(it.width, it.height) }.filter { it > 0 }.distinct().sortedDescending()
            if (found.isNotEmpty() && found != heights) heights = found
        }

        override fun onVideoSizeChanged(size: VideoSize) {
            if (size.width > 0 && size.height > 0) shape = size.width * size.pixelWidthHeightRatio / size.height
        }

        override fun onPlayerError(e: PlaybackException) {
            // File links go stale after some hours. Ask for a new one once before giving up.
            val refused = generateSequence<Throwable>(e) { it.cause }.any { it is HttpDataSource.InvalidResponseCodeException }
            val now = android.os.SystemClock.elapsedRealtime()
            if (e.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) { player.seekToDefaultPosition(); player.prepare(); return }
            if (refused && now - retried > 60_000) { retried = now; retry(); return }
            busy = false
            error = when {
                refused -> "The site refused to send this video. Try again, or switch your VPN server or network."
                e.errorCode in 2000..2999 -> "The connection dropped. Check it and try again."
                else -> "This phone can't play this stream (${e.errorCodeName.removePrefix("ERROR_CODE_").lowercase().replace('_', ' ')})."
            }
        }
    }

    /** What the notification and headset buttons talk to: the player plus our own queue. */
    class Remote : ForwardingPlayer(player) {
        override fun getAvailableCommands(): Player.Commands = super.getAvailableCommands().buildUpon()
            .addIf(COMMAND_SEEK_TO_NEXT, hasNext).addIf(COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, hasNext).build()
        override fun isCommandAvailable(command: Int) = availableCommands.contains(command)
        override fun hasNextMediaItem() = hasNext
        override fun seekToNext() = Playback.next()
        override fun seekToNextMediaItem() = Playback.next()
        override fun seekToPrevious() = if (hasPrevious && currentPosition < 3_000) Playback.previous() else super.seekToPrevious()
    }
}

class PlaybackService : MediaSessionService() {
    private var session: MediaSession? = null

    override fun onCreate() {
        super.onCreate()
        val open = android.app.PendingIntent.getActivity(this, 0, android.content.Intent(this, MainActivity::class.java), android.app.PendingIntent.FLAG_IMMUTABLE)
        session = MediaSession.Builder(this, Playback.Remote()).setSessionActivity(open).build()
    }

    override fun onGetSession(info: MediaSession.ControllerInfo) = session

    override fun onTaskRemoved(rootIntent: android.content.Intent?) {
        if (!Playback.playing) { Playback.close(); stopSelf() }
    }

    override fun onDestroy() {
        session?.release()
        session = null
        super.onDestroy()
    }
}
