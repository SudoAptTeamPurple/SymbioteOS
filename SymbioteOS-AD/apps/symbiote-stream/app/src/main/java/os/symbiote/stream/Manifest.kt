package os.symbiote.stream

import java.util.Locale

/** One video or sound track that sits in its own file, with the byte ranges of its header and index. */
data class Track(
    val url: String,
    val mime: String,
    val codec: String,
    val bitrate: Int,
    val init: IntRange,
    val index: IntRange,
    val width: Int = 0,
    val height: Int = 0,
    val fps: Int = 0,
    val rate: Int = 0,
    val channels: Int = 0,
    val lang: String? = null,
    val name: String? = null,
    val original: Boolean = true,
) {
    val usable get() = codec.isNotBlank() && bitrate > 0 && init.first >= 0 && !init.isEmpty() && index.first > 0 && !index.isEmpty()
}

/**
 * YouTube hands out every quality as a separate file. This writes one DASH manifest over all of them,
 * so the player can change quality mid-video and can fetch sound alone.
 */
fun manifest(tracks: List<Track>, seconds: Double): String = buildString {
    append("""<?xml version="1.0" encoding="UTF-8"?>""")
    append("""<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" minBufferTime="PT1.5S" mediaPresentationDuration="PT${"%.3f".format(Locale.ROOT, seconds)}S"><Period>""")
    var id = 0
    // A set holds tracks the player may switch between: same container, same codec family, same language.
    tracks.groupBy { listOf(it.mime, it.codec.substringBefore('.'), it.lang, it.name) }.values.forEachIndexed { set, group ->
        val first = group.first()
        append("""<AdaptationSet id="$set" mimeType="${first.mime.xml()}" subsegmentAlignment="true"""")
        first.lang?.let { append(""" lang="${it.xml()}"""") }
        append(">")
        if (first.width == 0) append("""<Role schemeIdUri="urn:mpeg:dash:role:2011" value="${if (first.original) "main" else "dub"}"/>""")
        first.name?.let { append("<Label>${it.xml()}</Label>") }
        group.sortedBy { it.bitrate }.forEach {
            append("""<Representation id="${id++}" codecs="${it.codec.xml()}" bandwidth="${it.bitrate}"""")
            if (it.width > 0) append(""" width="${it.width}" height="${it.height}"""")
            if (it.fps > 0) append(""" frameRate="${it.fps}"""")
            if (it.rate > 0) append(""" audioSamplingRate="${it.rate}"""")
            append(">")
            if (it.channels > 0) append("""<AudioChannelConfiguration schemeIdUri="urn:mpeg:dash:23003:3:audio_channel_configuration:2011" value="${it.channels}"/>""")
            append("<BaseURL>${it.url.xml()}</BaseURL>")
            append("""<SegmentBase indexRange="${it.index.first}-${it.index.last}"><Initialization range="${it.init.first}-${it.init.last}"/></SegmentBase></Representation>""")
        }
        append("</AdaptationSet>")
    }
    append("</Period></MPD>")
}

private fun String.xml() = replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")
