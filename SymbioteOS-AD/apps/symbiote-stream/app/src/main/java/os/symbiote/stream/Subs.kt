package os.symbiote.stream

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Reads and writes lists of followed channels, so they can move between this app, NewPipe, FreeTube and YouTube's own export. */
object Subs {
    /** NewPipe's format. FreeTube reads it too. */
    fun write(channels: List<Channel>): String = JSONObject()
        .put("app_version", BuildConfig.VERSION_NAME)
        .put("app_version_int", BuildConfig.VERSION_CODE)
        .put("subscriptions", JSONArray(channels.map { JSONObject().put("service_id", it.site).put("url", it.url).put("name", it.name) }))
        .toString(2)

    /** Takes a NewPipe .json, a FreeTube .db or YouTube's subscriptions.csv. An unknown file gives an empty list. */
    fun read(text: String): List<Channel> {
        val clean = text.removePrefix("\uFEFF").trim()
        val found = if (clean.startsWith("{")) json(clean) else csv(clean)
        return found.filter { it.url.startsWith("https://") && Site.entries.any { s -> s.id == it.site } }.distinctBy { it.url }
    }

    private fun json(text: String): List<Channel> {
        val whole = try { JSONObject(text) } catch (e: JSONException) { null }
        if (whole != null && whole.optJSONArray("subscriptions")?.optJSONObject(0)?.has("service_id") == true) return whole.getJSONArray("subscriptions").objects().map {
            Channel(it.optString("url").replaceFirst("http://", "https://"), it.optInt("service_id", -1), it.optString("name").ifEmpty { it.optString("url") })
        }
        // FreeTube writes one profile per line; every profile lists its own channels.
        return text.lines().mapNotNull { try { JSONObject(it) } catch (e: JSONException) { null } }
            .flatMap { it.optJSONArray("subscriptions")?.objects().orEmpty() }
            .filter { YOUTUBE_ID.matches(it.optString("id")) }
            .map { youtube(it.getString("id"), it.optString("name")) }
    }

    private fun csv(text: String): List<Channel> = text.lines().mapNotNull { line ->
        val cells = line.split(",", limit = 3)
        if (cells.size == 3 && YOUTUBE_ID.matches(cells[0].trim())) youtube(cells[0].trim(), cells[2].trim().removeSurrounding("\"").replace("\"\"", "\"")) else null
    }

    private fun youtube(id: String, name: String) = Channel("https://www.youtube.com/channel/$id", Site.YOUTUBE.id, name.ifEmpty { id })
    private fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }
    private val YOUTUBE_ID = Regex("UC[A-Za-z0-9_-]{22}")
}
