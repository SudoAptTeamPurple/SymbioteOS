// SPDX-License-Identifier: GPL-3.0-or-later
package os.symbiote.stream

import android.app.Activity
import android.content.Context
import android.text.InputType
import android.view.View
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.widget.SwitchCompat
import java.io.IOException
import kotlin.concurrent.thread
import org.json.JSONException
import org.schabi.newpipe.R
import us.shandian.giga.get.Mission

/** The dialogs for sending downloads to Jellyfin, called from NewPipe's download screen and service. */
object SendToJellyfin {
    private const val SOUND = 'a'

    /** "Send to Jellyfin" on one finished download. */
    @JvmStatic
    fun send(context: Context, mission: Mission) {
        if (!mission.storage.existsAsFile()) {
            Toast.makeText(context, R.string.missing_file, Toast.LENGTH_SHORT).show()
            return
        }
        val sound = mission.kind == SOUND
        withFolders(context) { folders ->
            var chosen = preferred(context, folders, sound)
            AlertDialog.Builder(context)
                .setTitle(R.string.jellyfin_folder)
                .setSingleChoiceItems(folders.toTypedArray(), chosen) { _, i -> chosen = i }
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.jellyfin_send_button) { _, _ ->
                    val folder = folders[chosen]
                    Jellyfin.setFolder(context, sound, folder)
                    SendWorker.start(context.applicationContext, mission.storage.uri, mission.storage.name, folder, wifiOnly = false)
                    Toast.makeText(context, context.getString(R.string.jellyfin_queued, folder), Toast.LENGTH_SHORT).show()
                }
                .show()
        }
    }

    /** Called by the download service for each download that finishes. */
    @JvmStatic
    fun finished(context: Context, mission: Mission) {
        if (!Jellyfin.signedIn(context) || !Jellyfin.automatic(context)) return
        val folder = Jellyfin.folder(context, mission.kind == SOUND) ?: return
        SendWorker.start(context.applicationContext, mission.storage.uri, mission.storage.name, folder, wifiOnly = true)
    }

    /** "Jellyfin" in the menu of the download screen. */
    @JvmStatic
    fun settings(context: Context) = withFolders(context) { folders ->
        fun picker(sound: Boolean) = Spinner(context).apply {
            adapter = ArrayAdapter(context, android.R.layout.simple_spinner_dropdown_item, folders)
            setSelection(preferred(context, folders, sound))
            contentDescription = context.getString(if (sound) R.string.jellyfin_sound_folder else R.string.jellyfin_video_folder)
        }
        val video = picker(sound = false)
        val sound = picker(sound = true)
        val automatic = SwitchCompat(context).apply {
            setText(R.string.jellyfin_auto)
            isChecked = Jellyfin.automatic(context)
            minHeight = context.dp(48)
        }
        val form = form(
            context,
            text(context, context.getString(R.string.jellyfin_signed_in, Jellyfin.user(context), Jellyfin.address(context))),
            text(context, context.getString(R.string.jellyfin_video_folder)),
            video,
            text(context, context.getString(R.string.jellyfin_sound_folder)),
            sound,
            automatic,
            text(context, context.getString(R.string.jellyfin_auto_note))
        )
        AlertDialog.Builder(context)
            .setTitle(R.string.jellyfin)
            .setView(form)
            .setNegativeButton(R.string.cancel, null)
            .setNeutralButton(R.string.jellyfin_sign_out) { _, _ -> thread { Jellyfin.signOut(context.applicationContext) } }
            .setPositiveButton(R.string.jellyfin_save) { _, _ ->
                Jellyfin.setFolder(context, false, folders[video.selectedItemPosition])
                Jellyfin.setFolder(context, true, folders[sound.selectedItemPosition])
                Jellyfin.setAutomatic(context, automatic.isChecked)
            }
            .show()
    }

    // Videos from the web are not films, so they start in Home Videos, where Jellyfin looks up no film data.
    private fun preferred(context: Context, folders: List<String>, sound: Boolean): Int {
        val wanted = listOf(Jellyfin.folder(context, sound), if (sound) "Music" else "Home Videos")
        return wanted.map { folders.indexOf(it) }.firstOrNull { it >= 0 } ?: 0
    }

    private fun withFolders(context: Context, then: (List<String>) -> Unit) {
        if (!Jellyfin.signedIn(context)) return signIn(context) { withFolders(context, then) }
        inBackground(context, { Jellyfin.folders(context) }) { folders, problem ->
            when {
                folders != null && folders.isNotEmpty() -> then(folders)
                problem == R.string.jellyfin_expired -> signIn(context) { withFolders(context, then) }
                else -> explain(context, problem ?: R.string.jellyfin_no_folder)
            }
        }
    }

    private fun signIn(context: Context, then: () -> Unit) {
        fun field(hint: Int, type: Int, value: String = "") = EditText(context).apply {
            setHint(hint)
            inputType = type
            setText(value)
            minHeight = context.dp(48)
        }
        val address = field(R.string.jellyfin_address, InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI, Jellyfin.address(context))
        val user = field(R.string.jellyfin_user, InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS, Jellyfin.user(context))
        val password = field(R.string.jellyfin_password, InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
        val problemText = text(context, "").apply { visibility = View.GONE }
        val dialog = AlertDialog.Builder(context)
            .setTitle(R.string.jellyfin_sign_in)
            .setView(form(context, address, user, password, text(context, context.getString(R.string.jellyfin_password_note)), problemText))
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.jellyfin_sign_in_button, null)
            .show()
        // Set here so the dialog stays open, with what was typed, when the sign-in fails.
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if (address.text.isBlank() || user.text.isBlank()) return@setOnClickListener
            val typed = Triple(address.text.toString(), user.text.toString().trim(), password.text.toString())
            inBackground(context, { Jellyfin.signIn(context, typed.first, typed.second, typed.third) }) { done, problem ->
                if (done != null) {
                    dialog.dismiss()
                    then()
                } else {
                    problemText.visibility = View.VISIBLE
                    problemText.setText(problem ?: R.string.jellyfin_no_answer)
                }
            }
        }
    }

    private fun <T : Any> inBackground(context: Context, work: () -> T, then: (T?, Int?) -> Unit) {
        val waiting = AlertDialog.Builder(context).setMessage(R.string.jellyfin_connecting).setCancelable(false).show()
        thread {
            var result: T? = null
            var problem: Int? = null
            try {
                result = work()
            } catch (e: Jellyfin.Problem) {
                problem = e.text
            } catch (e: IOException) {
                problem = R.string.jellyfin_no_receiver
            } catch (e: JSONException) {
                problem = R.string.jellyfin_no_receiver
            }
            val activity = context as? Activity
            waiting.window?.decorView?.post {
                if (activity != null && (activity.isFinishing || activity.isDestroyed)) return@post
                waiting.dismiss()
                then(result, problem)
            }
        }
    }

    private fun explain(context: Context, problem: Int) {
        AlertDialog.Builder(context)
            .setTitle(R.string.jellyfin)
            .setMessage(problem)
            .setPositiveButton(R.string.ok, null)
            .setNeutralButton(R.string.jellyfin_sign_out) { _, _ -> thread { Jellyfin.signOut(context.applicationContext) } }
            .show()
    }

    private fun Context.dp(n: Int) = (n * resources.displayMetrics.density).toInt()

    private fun text(context: Context, value: String) = TextView(context).apply {
        text = value
        setPadding(0, context.dp(12), 0, context.dp(4))
    }

    private fun form(context: Context, vararg views: View) = androidx.core.widget.NestedScrollView(context).apply {
        addView(
            LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(context.dp(24), context.dp(8), context.dp(24), 0)
                views.forEach { addView(it, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT) }
            }
        )
    }
}
