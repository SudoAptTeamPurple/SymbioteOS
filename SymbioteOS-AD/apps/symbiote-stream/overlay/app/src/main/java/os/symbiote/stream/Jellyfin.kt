// SPDX-License-Identifier: GPL-3.0-or-later
package os.symbiote.stream

import android.content.Context
import android.content.SharedPreferences
import androidx.annotation.StringRes
import androidx.core.content.edit
import java.io.IOException
import java.io.InputStream
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.Proxy
import java.net.UnknownHostException
import java.util.UUID
import java.util.concurrent.TimeUnit
import okhttp3.Dns
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import org.json.JSONException
import org.json.JSONObject
import org.schabi.newpipe.BuildConfig
import org.schabi.newpipe.R

/**
 * Signs in to the person's Jellyfin and hands files to the receiver beside it (receiver/ in our source).
 *
 * Both are reached over Tailscale only: the connection itself is plain http, and Tailscale encrypts it.
 * So every connection first checks that the address belongs to a tailnet.
 */
object Jellyfin {
    /** Something the person has to solve, with a text to show. Trying again by itself won't help. */
    class Problem(@StringRes val text: Int) : IOException()

    private const val JELLYFIN_PORT = 8096
    private const val RECEIVER_PORT = 8097

    /** The only name that network_security_config.xml allows without https. */
    private const val PLAIN_HOST = "jellyfin.internal"

    // A file of its own, so the sign-in is not in the settings that NewPipe can export.
    private fun store(context: Context): SharedPreferences = context.getSharedPreferences("jellyfin", Context.MODE_PRIVATE)

    fun user(context: Context) = store(context).getString("user", "").orEmpty()
    fun address(context: Context) = store(context).getString("address", "").orEmpty()
    fun signedIn(context: Context) = store(context).contains("token")
    fun automatic(context: Context) = store(context).getBoolean("automatic", false)
    fun setAutomatic(context: Context, on: Boolean) = store(context).edit { putBoolean("automatic", on) }
    fun folder(context: Context, sound: Boolean) = store(context).getString(if (sound) "soundFolder" else "videoFolder", null)
    fun setFolder(context: Context, sound: Boolean, folder: String) =
        store(context).edit { putString(if (sound) "soundFolder" else "videoFolder", folder) }

    fun signIn(context: Context, typed: String, user: String, password: String) {
        val trimmed = typed.trim().trimEnd('/')
        val url = (if ("://" in trimmed) trimmed else "http://$trimmed").toHttpUrlOrNull()
        if (url == null || url.isHttps) throw Problem(R.string.jellyfin_not_tailnet)
        val port = if (Regex(":\\d+$").containsMatchIn(trimmed)) url.port else JELLYFIN_PORT
        val address = "${if (':' in url.host) "[${url.host}]" else url.host}:$port"
        val body = JSONObject().put("Username", user).put("Pw", password).toString()
        val request = Request.Builder().url(at(address, port, "Users", "AuthenticateByName"))
            .post(body.toRequestBody("application/json".toMediaType()))
        val answer = try {
            call(context, address, null, request)
        } catch (e: Problem) {
            throw e
        } catch (e: IOException) {
            throw Problem(R.string.jellyfin_no_answer)
        }
        when (answer.first) {
            200 -> Unit
            400, 401, 403 -> throw Problem(R.string.jellyfin_wrong_password)
            else -> throw Problem(R.string.jellyfin_no_answer)
        }
        try {
            val json = JSONObject(answer.second)
            val token = json.getString("AccessToken")
            val name = json.getJSONObject("User").getString("Name")
            store(context).edit {
                putString("address", address)
                putString("user", name)
                putString("token", token)
            }
        } catch (e: JSONException) {
            throw Problem(R.string.jellyfin_no_answer)
        }
    }

    /** Forgets the sign-in here, and tells Jellyfin to end it when it can be reached. */
    fun signOut(context: Context) {
        val address = address(context)
        val token = store(context).getString("token", null) ?: return
        forget(context)
        try {
            call(context, address, token, Request.Builder().url(at(address, portOf(address), "Sessions", "Logout")).post(ByteArray(0).toRequestBody()))
        } catch (e: IOException) {
            // The sign-in stays listed in Jellyfin's dashboard, under Devices, until it is removed there.
        }
    }

    private fun forget(context: Context) = store(context).edit {
        remove("token")
        remove("automatic")
    }

    fun folders(context: Context): List<String> {
        val json = receiver(context, Request.Builder().url(at(address(context), RECEIVER_PORT, "folders")))
        val list = JSONObject(json).getJSONArray("folders")
        return List(list.length()) { list.getString(it) }
    }

    /** Sends one file and returns once the computer has all of it. */
    fun send(context: Context, input: InputStream, length: Long, folder: String, name: String, step: (Long) -> Unit) {
        val body = object : RequestBody() {
            override fun contentType() = "application/octet-stream".toMediaType()
            override fun contentLength() = length
            override fun isOneShot() = true
            override fun writeTo(sink: BufferedSink) {
                val block = ByteArray(1 shl 16)
                var done = 0L
                while (done < length) {
                    val n = input.read(block, 0, minOf(block.size.toLong(), length - done).toInt())
                    if (n < 0) throw Problem(R.string.jellyfin_file_missing)
                    sink.write(block, 0, n)
                    done += n
                    step(done)
                }
            }
        }
        receiver(context, Request.Builder().url(at(address(context), RECEIVER_PORT, "files", folder, name)).put(body))
    }

    private fun receiver(context: Context, request: Request.Builder): String {
        val token = store(context).getString("token", null) ?: throw Problem(R.string.jellyfin_expired)
        val (status, text) = call(context, address(context), token, request)
        when (status) {
            200, 201 -> return text
            401 -> {
                forget(context)
                throw Problem(R.string.jellyfin_expired)
            }
            403 -> throw Problem(R.string.jellyfin_not_admin)
            404 -> throw Problem(R.string.jellyfin_no_folder)
            415 -> throw Problem(R.string.jellyfin_wrong_type)
            507 -> throw Problem(R.string.jellyfin_full)
            502 -> throw IOException("Jellyfin is not running")
            else -> throw Problem(R.string.jellyfin_receiver_error)
        }
    }

    private fun portOf(address: String) = address.substringAfterLast(':').toInt()

    private fun at(address: String, port: Int, vararg path: String): HttpUrl =
        HttpUrl.Builder().scheme("http").host(PLAIN_HOST).port(port).apply { path.forEach { addPathSegment(it) } }.build()

    private fun call(context: Context, address: String, token: String?, request: Request.Builder): Pair<Int, String> {
        val host = address.substringBeforeLast(':').trim('[', ']')
        val store = store(context)
        val device = store.getString("device", null) ?: UUID.randomUUID().toString().also { store.edit { putString("device", it) } }
        val login = "MediaBrowser Client=\"Symbiote Lamprey\", Device=\"Android\", DeviceId=\"$device\", " +
            "Version=\"${BuildConfig.VERSION_NAME}\"" + if (token == null) "" else ", Token=\"$token\""
        val client = OkHttpClient.Builder()
            .proxy(Proxy.NO_PROXY)
            .followRedirects(false)
            .connectTimeout(15, TimeUnit.SECONDS)
            .writeTimeout(60, TimeUnit.SECONDS)
            // The computer writes the last blocks to its disk before it answers.
            .readTimeout(180, TimeUnit.SECONDS)
            .dns(object : Dns {
                override fun lookup(hostname: String): List<InetAddress> {
                    val found = try {
                        InetAddress.getAllByName(host).filter(::inTailnet)
                    } catch (e: UnknownHostException) {
                        emptyList()
                    }
                    if (found.isEmpty()) throw Problem(R.string.jellyfin_not_tailnet)
                    return found
                }
            })
            .build()
        try {
            val built = request.header("Authorization", login).header("Host", address.substringBeforeLast(':')).build()
            client.newCall(built).execute().use { return it.code to it.body.string() }
        } finally {
            client.connectionPool.evictAll()
            client.dispatcher.executorService.shutdown()
        }
    }

    /** Tailscale's own ranges (100.64.0.0/10 and fd7a:115c:a1e0::/48), or this phone itself. */
    fun inTailnet(address: InetAddress): Boolean {
        val b = address.address.map { it.toInt() and 0xff }
        return address.isLoopbackAddress ||
            (address is Inet4Address && b[0] == 100 && b[1] in 64..127) ||
            (address is Inet6Address && b.take(6) == listOf(0xfd, 0x7a, 0x11, 0x5c, 0xa1, 0xe0))
    }
}
