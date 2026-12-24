package os.symbiote.stream

import android.app.Application
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.disk.DiskCache
import coil3.disk.directory
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade
import okio.Path.Companion.toOkioPath

class App : Application(), SingletonImageLoader.Factory {
    override fun onCreate() {
        super.onCreate()
        store = Store(this)
        prefs = Prefs(this)
        Source.start(prefs.peertube)
        Playback.start(this)
    }

    override fun newImageLoader(context: PlatformContext) = ImageLoader.Builder(context)
        .components { add(OkHttpNetworkFetcherFactory(callFactory = { Net.client })) }
        .diskCache { DiskCache.Builder().directory(cacheDir.resolve("pictures").toOkioPath()).maxSizeBytes(100L * 1024 * 1024).build() }
        .crossfade(true)
        .build()

    companion object {
        lateinit var store: Store
        lateinit var prefs: Prefs
    }
}
