package os.symbiote.stream

import android.util.Base64
import androidx.media3.common.MimeTypes
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import org.schabi.newpipe.extractor.Image
import org.schabi.newpipe.extractor.InfoItem
import org.schabi.newpipe.extractor.ListExtractor
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.StreamingService
import org.schabi.newpipe.extractor.channel.ChannelInfo
import org.schabi.newpipe.extractor.channel.ChannelInfoItem
import org.schabi.newpipe.extractor.channel.tabs.ChannelTabInfo
import org.schabi.newpipe.extractor.channel.tabs.ChannelTabs
import org.schabi.newpipe.extractor.exceptions.*
import org.schabi.newpipe.extractor.feed.FeedInfo
import org.schabi.newpipe.extractor.kiosk.KioskInfo
import org.schabi.newpipe.extractor.linkhandler.ListLinkHandler
import org.schabi.newpipe.extractor.localization.ContentCountry
import org.schabi.newpipe.extractor.localization.Localization
import org.schabi.newpipe.extractor.playlist.PlaylistInfo
import org.schabi.newpipe.extractor.playlist.PlaylistInfoItem
import org.schabi.newpipe.extractor.search.SearchInfo
import org.schabi.newpipe.extractor.services.peertube.PeertubeInstance
import org.schabi.newpipe.extractor.stream.AudioTrackType
import org.schabi.newpipe.extractor.stream.DeliveryMethod
import org.schabi.newpipe.extractor.stream.Description
import org.schabi.newpipe.extractor.stream.Stream
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import org.schabi.newpipe.extractor.stream.StreamType
import java.io.IOException
import java.util.Locale

/** Everything the app asks of the streaming sites. NewPipe Extractor reads the pages; this turns them into our own types. */
object Source {
    enum class Kind { VIDEO, CHANNEL, PLAYLIST }

    fun start(peertube: String) {
        val here = Locale.getDefault()
        NewPipe.init(Net, Localization.fromLocale(here), here.country.takeIf { it.length == 2 }?.let(::ContentCountry) ?: ContentCountry.DEFAULT)
        usePeertube(peertube)
    }

    fun usePeertube(url: String) {
        ServiceList.PeerTube.instance = if (url.isBlank()) PeertubeInstance.DEFAULT_INSTANCE else PeertubeInstance(url)
    }

    // The extractor blocks, so a cancelled screen interrupts its thread.
    private suspend fun <T> ask(work: () -> T): T = runInterruptible(Dispatchers.IO) { work() }

    suspend fun suggest(site: Int, text: String): List<String> = ask { NewPipe.getService(site).suggestionExtractor?.suggestionList(text).orEmpty() }

    suspend fun search(site: Int, text: String, kind: Kind?): Chunk = ask {
        val service = NewPipe.getService(site)
        val offered = service.searchQHFactory.availableContentFilter.toList()
        val wanted = when (kind) {
            Kind.VIDEO -> listOf("videos", "tracks", "events")
            Kind.CHANNEL -> listOf("channels", "users", "artists")
            Kind.PLAYLIST -> listOf("playlists", "albums", "conferences")
            null -> emptyList()
        }
        val filter = wanted.firstOrNull { it in offered }
        val query = service.searchQHFactory.fromQuery(text, listOfNotNull(filter), "")
        val found = SearchInfo.getInfo(service, query)
        chunk(found.relatedItems, found.nextPage) { SearchInfo.getMoreItems(service, query, it) }
    }

    /** The site's own front lists, such as Live or Gaming. They are the same for everyone. */
    fun shelves(site: Int): List<String> {
        val list = NewPipe.getService(site).kioskList
        // YouTube closed its general Trending page in 2025; the extractor still names it.
        return (listOf(list.defaultKioskId) + list.availableKiosks).distinct().filter { it != "Trending" }
    }

    suspend fun shelf(site: Int, name: String): Chunk = ask {
        val service = NewPipe.getService(site)
        val extractor = service.kioskList.getExtractorById(name, null)
        extractor.fetchPage()
        val info = KioskInfo.getInfo(extractor)
        chunk(info.relatedItems, info.nextPage) { KioskInfo.getMoreItems(service, info.url, it) }
    }

    suspend fun channel(url: String): ChannelHead = ask {
        val service = NewPipe.getServiceByUrl(url)
        val info = ChannelInfo.getInfo(service, url)
        val channel = Channel(info.url, info.serviceId, info.name, info.avatars.pick(160), info.subscriberCount)
        ChannelHead(channel, info.description.orEmpty(), info.tabs.map { tab ->
            Tab(tab.contentFilters.firstOrNull().orEmpty()) { ask { tab(service, tab, channel) } }
        })
    }

    private fun tab(service: StreamingService, tab: ListLinkHandler, channel: Channel): Chunk {
        val info = ChannelTabInfo.getInfo(service, tab)
        return chunk(info.relatedItems, info.nextPage, channel) { ChannelTabInfo.getMoreItems(service, tab, it) }
    }

    suspend fun playlist(url: String): Chunk = ask {
        val service = NewPipe.getServiceByUrl(url)
        val info = PlaylistInfo.getInfo(service, url)
        chunk(info.relatedItems, info.nextPage, header = ListHead(info.name, info.uploaderName.orEmpty(), info.streamCount)) {
            PlaylistInfo.getMoreItems(service, url, it)
        }
    }

    /** The newest uploads of one followed channel. */
    suspend fun newest(channel: Channel): List<Video> = ask {
        val service = NewPipe.getService(channel.site)
        val items = if (service.getFeedExtractor(channel.url) != null) FeedInfo.getInfo(service, channel.url).relatedItems else {
            val tabs = ChannelInfo.getInfo(service, channel.url).tabs
            val tab = tabs.firstOrNull { it.contentFilters.firstOrNull() in setOf(ChannelTabs.VIDEOS, ChannelTabs.TRACKS) } ?: tabs.firstOrNull()
            tab?.let { ChannelTabInfo.getInfo(service, it).relatedItems }.orEmpty()
        }
        items.filterIsInstance<StreamInfoItem>().map { it.toVideo(channel) }
    }

    /** What a pasted, shared or opened link points at. Null when no site knows it. */
    suspend fun kindOf(url: String): Kind? = ask {
        try {
            when (NewPipe.getServiceByUrl(url).getLinkTypeByUrl(url)) {
                StreamingService.LinkType.STREAM -> Kind.VIDEO
                StreamingService.LinkType.CHANNEL -> Kind.CHANNEL
                StreamingService.LinkType.PLAYLIST -> Kind.PLAYLIST
                else -> null
            }
        } catch (e: ExtractionException) { null }
    }

    suspend fun details(url: String): Details = ask {
        val info = StreamInfo.getInfo(url)
        val live = info.streamType == StreamType.LIVE_STREAM || info.streamType == StreamType.AUDIO_LIVE_STREAM
        val published = info.uploadDate?.instant?.toEpochMilli() ?: 0
        Details(
            video = Video(info.url, info.serviceId, info.name, info.uploaderName.orEmpty(), info.uploaderUrl.orEmpty(), info.thumbnails.pick(640),
                info.duration.coerceAtLeast(0), live, info.viewCount, published, info.isShortFormContent),
            media = media(info, live),
            about = info.description?.content().orEmpty(),
            aboutHtml = info.description?.type() == Description.Type.HTML,
            avatar = info.uploaderAvatars.pick(96),
            followers = info.uploaderSubscriberCount,
            likes = info.likeCount,
            captions = info.subtitles.filter { it.isUrl && it.format != null }
                .map { Caption(it.displayLanguageName, it.languageTag, it.content, it.format!!.mimeType, it.isAutoGenerated) }.sortedBy { it.auto },
            chapters = info.streamSegments.orEmpty().map { Chapter(it.title, it.startTimeSeconds.toLong()) },
            related = info.relatedItems.orEmpty().mapNotNull { it.toItem(null) },
        )
    }

    private fun media(info: StreamInfo, live: Boolean): Media {
        val hls = info.hlsUrl.orEmpty()
        val dash = info.dashMpdUrl.orEmpty()
        if (live) return when {
            hls.isNotEmpty() -> Media.Adaptive(hls, MimeTypes.APPLICATION_M3U8)
            dash.isNotEmpty() -> Media.Adaptive(dash, MimeTypes.APPLICATION_MPD)
            else -> files(info)
        }
        if (info.serviceId == Site.YOUTUBE.id && info.streamType == StreamType.VIDEO_STREAM) {
            val tracks = tracks(info)
            if (tracks.any { it.width > 0 } && tracks.any { it.width == 0 }) {
                val text = manifest(tracks, info.duration.toDouble())
                return Media.Adaptive("data:application/dash+xml;base64," + Base64.encodeToString(text.toByteArray(), Base64.NO_WRAP), MimeTypes.APPLICATION_MPD)
            }
        }
        if (hls.isNotEmpty()) return Media.Adaptive(hls, MimeTypes.APPLICATION_M3U8)
        return files(info)
    }

    /** YouTube's separate picture and sound files, leaving out what the manifest can't describe. */
    private fun tracks(info: StreamInfo): List<Track> {
        val video = info.videoOnlyStreams.filter { it.deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP && it.isUrl && it.format != null }.map {
            Track(it.content, it.format!!.mimeType, it.codec.orEmpty(), it.bitrate, it.initStart..it.initEnd, it.indexStart..it.indexEnd, it.width, it.height, it.fps)
        }.filter { it.usable && it.width > 0 }
        // AV1 needs a chip many phones lack. The other formats cover the same sizes, so it is only used when it is all there is.
        val lighter = video.filterNot { it.codec.startsWith("av01") }.ifEmpty { video }
        val audio = info.audioStreams.filter { it.deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP && it.isUrl && it.format != null }.map {
            val item = it.itagItem
            Track(it.content, it.format!!.mimeType, it.codec.orEmpty(), it.bitrate, it.initStart..it.initEnd, it.indexStart..it.indexEnd,
                rate = item?.sampleRate ?: 0, channels = item?.audioChannels ?: 0, lang = it.audioLocale?.toLanguageTag(), name = it.audioTrackName,
                original = it.audioTrackType == null || it.audioTrackType == AudioTrackType.ORIGINAL)
        }.filter { it.usable }
        return lighter + audio
    }

    private fun files(info: StreamInfo): Media {
        val sound = info.audioStreams.filter { it.playable }.sortedWith(compareBy({ it.deliveryMethod != DeliveryMethod.PROGRESSIVE_HTTP }, { -it.averageBitrate }))
        val whole = info.videoStreams.filter { it.playable }.map { Media.File(it.resolution.lines(), it.content, it.mime) }
        val split = if (whole.isNotEmpty() || sound.isEmpty()) emptyList() else
            info.videoOnlyStreams.filter { it.playable }.map { Media.File(it.resolution.lines(), it.content, it.mime, sound.first().content) }
        val files = (whole + split).sortedByDescending { it.height }.distinctBy { it.height }
            .ifEmpty { sound.take(1).map { Media.File(0, it.content, it.mime) } }
        if (files.isEmpty()) throw ContentNotSupportedException("no stream")
        return Media.Files(files)
    }

    private val Stream.playable get() = isUrl && (deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP || deliveryMethod == DeliveryMethod.HLS)
    private val Stream.mime get() = if (deliveryMethod == DeliveryMethod.HLS) MimeTypes.APPLICATION_M3U8 else format?.mimeType
    private fun String.lines() = takeWhile { it.isDigit() }.toIntOrNull() ?: 0

    private fun <T : InfoItem> chunk(items: List<T>, next: org.schabi.newpipe.extractor.Page?, channel: Channel? = null, header: Any? = null,
                                     more: (org.schabi.newpipe.extractor.Page) -> ListExtractor.InfoItemsPage<out InfoItem>): Chunk =
        Chunk(items.mapNotNull { it.toItem(channel) }, next?.takeIf { org.schabi.newpipe.extractor.Page.isValid(it) }?.let { page ->
            { ask { more(page).let { chunk(it.items, it.nextPage, channel, null, more) } } }
        }, header)

    private fun InfoItem.toItem(channel: Channel?): Item? = when (this) {
        is StreamInfoItem -> toVideo(channel)
        is ChannelInfoItem -> Channel(url, serviceId, name, thumbnails.pick(160), subscriberCount)
        is PlaylistInfoItem -> Playlist(url, serviceId, name, uploaderName.orEmpty(), thumbnails.pick(480), streamCount)
        else -> null
    }

    private fun StreamInfoItem.toVideo(channel: Channel?) = Video(url, serviceId, name,
        uploaderName.orEmpty().ifEmpty { channel?.name.orEmpty() }, uploaderUrl.orEmpty().ifEmpty { channel?.url.orEmpty() }, thumbnails.pick(480),
        duration.coerceAtLeast(0), streamType == StreamType.LIVE_STREAM || streamType == StreamType.AUDIO_LIVE_STREAM, viewCount,
        uploadDate?.instant?.toEpochMilli() ?: 0, isShortFormContent)

    /** The smallest picture that is still wide enough. */
    private fun List<Image>?.pick(width: Int): String = this.orEmpty().let { all ->
        (all.filter { it.width >= width }.minByOrNull { it.width } ?: all.maxByOrNull { it.width })?.url.orEmpty()
    }

    /** One sentence for the screen: what went wrong and, where there is one, the way out. */
    fun explain(e: Throwable): String = when (e) {
        is CancellationException -> throw e
        is ReCaptchaException, is SignInConfirmNotBotException -> "The site is turning this connection away because it thinks you are a bot. Wait a while, or switch your VPN server or network."
        is AgeRestrictedContentException -> "This video has an age limit. The site only shows it to signed-in accounts, and this app has none."
        is PrivateContentException -> "This video is private."
        is PaidContentException, is YoutubeMusicPremiumContentException, is SoundCloudGoPlusContentException -> "This is for paying members only."
        is GeographicRestrictionException, is UnsupportedContentInCountryException -> "This is not available in your country."
        is AccountTerminatedException -> "This channel was closed."
        is ContentNotSupportedException -> "This app can't play this kind of stream yet."
        is ContentNotAvailableException -> "The site says this is not available."
        is IOException -> "Can't reach the site. Check your connection and try again."
        is ExtractionException -> "The site changed something this version can't read. An app update usually fixes it."
        else -> "Something went wrong (${e.javaClass.simpleName})."
    }
}
