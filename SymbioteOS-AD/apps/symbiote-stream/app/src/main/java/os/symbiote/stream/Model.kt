package os.symbiote.stream

enum class Site(val id: Int, val label: String) {
    YOUTUBE(0, "YouTube"), PEERTUBE(3, "PeerTube"), SOUNDCLOUD(1, "SoundCloud"), BANDCAMP(4, "Bandcamp"), CCC(2, "media.ccc.de");

    companion object { fun of(id: Int) = entries.first { it.id == id } }
}

sealed interface Item { val url: String }

data class Video(
    override val url: String,
    val site: Int,
    val title: String,
    val channel: String = "",
    val channelUrl: String = "",
    val thumb: String = "",
    /** Seconds. 0 when the site does not say. */
    val duration: Long = 0,
    val live: Boolean = false,
    val views: Long = -1,
    /** When it was published, in milliseconds. 0 when unknown. */
    val published: Long = 0,
    val short: Boolean = false,
) : Item

data class Channel(override val url: String, val site: Int, val name: String, val avatar: String = "", val followers: Long = -1) : Item

data class Playlist(override val url: String, val site: Int, val title: String, val by: String = "", val thumb: String = "", val count: Long = -1) : Item

/** One page of results and how to get the next one. */
class Chunk(val items: List<Item>, val more: (suspend () -> Chunk)? = null, val header: Any? = null)

data class ChannelHead(val channel: Channel, val about: String, val tabs: List<Tab>)
data class Tab(val name: String, val load: suspend () -> Chunk)
data class ListHead(val title: String, val by: String, val count: Long)

data class Chapter(val title: String, val at: Long)
data class Caption(val label: String, val lang: String, val url: String, val mime: String, val auto: Boolean)

/** What the player opens. */
sealed interface Media {
    /** A manifest with several qualities; the player moves between them as the connection changes. */
    data class Adaptive(val uri: String, val mime: String) : Media
    /** Plain files, best first. The person picks one. */
    data class Files(val files: List<File>) : Media
    data class File(val height: Int, val url: String, val mime: String?, val audio: String? = null)
}

data class Details(
    val video: Video,
    val media: Media,
    val about: String = "",
    val aboutHtml: Boolean = false,
    val avatar: String = "",
    val followers: Long = -1,
    val likes: Long = -1,
    val captions: List<Caption> = emptyList(),
    val chapters: List<Chapter> = emptyList(),
    val related: List<Item> = emptyList(),
)
