// SPDX-License-Identifier: GPL-3.0-or-later
package os.symbiote.stream

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.net.toUri
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.FileNotFoundException
import java.io.IOException
import java.util.concurrent.TimeUnit
import org.json.JSONException
import org.schabi.newpipe.R
import org.schabi.newpipe.download.DownloadActivity

/** Sends one download to Jellyfin in the background, and tries again when the connection drops. */
class SendWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    private val name = inputData.getString("name").orEmpty()
    private val folder = inputData.getString("folder").orEmpty()
    private val progressId = id.hashCode()
    private var shown = 0L

    override fun doWork(): Result {
        val context = applicationContext
        try {
            val uri = inputData.getString("uri").orEmpty().toUri()
            val file = context.contentResolver.openAssetFileDescriptor(uri, "r") ?: throw FileNotFoundException()
            file.use {
                val length = it.length
                if (length <= 0) throw FileNotFoundException()
                show(0, length)
                it.createInputStream().use { input ->
                    Jellyfin.send(context, input, length, folder, name) { done ->
                        if (isStopped) throw IOException("stopped")
                        show(done, length)
                    }
                }
            }
            finish(context.getString(R.string.jellyfin_sent, folder))
            return Result.success()
        } catch (e: Jellyfin.Problem) {
            return fail(e.text)
        } catch (e: FileNotFoundException) {
            return fail(R.string.jellyfin_file_missing)
        } catch (e: SecurityException) {
            return fail(R.string.jellyfin_file_missing)
        } catch (e: JSONException) {
            return fail(R.string.jellyfin_receiver_error)
        } catch (e: IOException) {
            Log.w("SendWorker", "sending failed, attempt $runAttemptCount: ${e.javaClass.simpleName}")
            return if (runAttemptCount < MOST_RETRIES) Result.retry() else fail(R.string.jellyfin_no_answer)
        }
    }

    private fun builder(title: String, text: String) = NotificationCompat.Builder(applicationContext, CHANNEL)
        .setSmallIcon(R.drawable.ic_newpipe_triangle_white)
        .setContentTitle(title)
        .setContentText(text)
        .setContentIntent(
            PendingIntent.getActivity(
                applicationContext,
                0,
                Intent(applicationContext, DownloadActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE
            )
        )

    private fun show(done: Long, length: Long) {
        val now = SystemClock.elapsedRealtime()
        if (done in 1 until length && now - shown < 1000) return
        shown = now
        val notification = builder(applicationContext.getString(R.string.jellyfin_queued, folder), name)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(100, (done * 100 / length).toInt(), false)
            .build()
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
        if (done == 0L) {
            try {
                setForegroundAsync(ForegroundInfo(progressId, notification, type)).get()
                return
            } catch (e: Exception) {
                // Android may refuse this while the app is closed. The work then runs without it.
                Log.w("SendWorker", "no foreground: ${e.javaClass.simpleName}")
            }
        }
        post(progressId, notification)
    }

    private fun fail(reason: Int): Result {
        finish(applicationContext.getString(R.string.jellyfin_failed), applicationContext.getString(reason))
        return Result.failure()
    }

    private fun finish(title: String, reason: String? = null) {
        NotificationManagerCompat.from(applicationContext).cancel(progressId)
        val text = if (reason == null) name else "$name\n$reason"
        post(progressId + 1, builder(title, reason ?: name).setAutoCancel(true).setStyle(NotificationCompat.BigTextStyle().bigText(text)).build())
    }

    private fun post(id: Int, notification: Notification) {
        try {
            NotificationManagerCompat.from(applicationContext).notify(id, notification)
        } catch (e: SecurityException) {
            // Notifications are turned off for the app.
        }
    }

    companion object {
        private const val CHANNEL = "symbioteJellyfin"
        private const val MOST_RETRIES = 6

        fun start(context: Context, uri: Uri, name: String, folder: String, wifiOnly: Boolean) {
            NotificationManagerCompat.from(context).createNotificationChannel(
                NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW).setName(context.getString(R.string.jellyfin)).build()
            )
            val work = OneTimeWorkRequestBuilder<SendWorker>()
                .setInputData(workDataOf("uri" to uri.toString(), "name" to name, "folder" to folder))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            // KEEP: tapping twice does not send the same file twice at once.
            WorkManager.getInstance(context).enqueueUniqueWork("jellyfin $folder $uri", ExistingWorkPolicy.KEEP, work)
        }
    }
}
