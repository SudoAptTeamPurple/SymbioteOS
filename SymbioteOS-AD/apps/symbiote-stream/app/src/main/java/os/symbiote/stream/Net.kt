package os.symbiote.stream

import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.downloader.Request
import org.schabi.newpipe.extractor.downloader.Response
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException
import java.util.concurrent.TimeUnit

/** The one HTTP client of the app. It has no cookie jar, so a site can't tie one visit to the next with a cookie. */
object Net : Downloader() {
    const val AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0"

    val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    override fun execute(request: Request): Response {
        val call = okhttp3.Request.Builder().url(request.url())
            .method(request.httpMethod(), request.dataToSend()?.toRequestBody())
            .header("User-Agent", AGENT)
        request.headers().forEach { (name, values) ->
            call.removeHeader(name)
            values.forEach { call.addHeader(name, it) }
        }
        client.newCall(call.build()).execute().use {
            if (it.code == 429) throw ReCaptchaException("Too many requests", request.url())
            return Response(it.code, it.message, it.headers.toMultimap(), it.body.string(), it.request.url.toString())
        }
    }
}
