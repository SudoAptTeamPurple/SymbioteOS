package os.symbiote.stream

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext

sealed interface Page {
    data object Following : Page
    data object Browse : Page
    data object Library : Page
    data object Search : Page
    data object Channels : Page
    data object History : Page
    data object Settings : Page
    data object About : Page
    data class OfChannel(val url: String, val name: String = "") : Page
    data class OfPlaylist(val url: String, val name: String = "") : Page
    data class OfList(val id: Long) : Page
}

/** A page on the back stack. It keeps its results and scroll position until it is closed. */
class Place(val page: Page) {
    val scroll = LazyListState()
    val pager = Pager()
    val head = Pager.One<ChannelHead>()
}

/** Loads a list bit by bit and remembers how it went. */
class Pager {
    var items by mutableStateOf<List<Item>>(emptyList()); private set
    var header by mutableStateOf<Any?>(null); private set
    var busy by mutableStateOf(false); private set
    var error by mutableStateOf<String?>(null); private set
    var done by mutableStateOf(false); private set
    var key: Any? = null; private set
    private var more: (suspend () -> Chunk)? = null
    private var again: (() -> Unit)? = null
    private var job: Job? = null

    /** Starts over when [key] is new; does nothing when the list for it is already here. */
    fun load(key: Any, first: suspend () -> Chunk) {
        if (this.key == key && (busy || done || error != null)) return
        this.key = key
        items = emptyList(); header = null; more = null; done = false
        run(first)
    }

    fun more() { if (!busy && error == null) more?.let { run(it) } }
    fun retry() { again?.invoke() }

    private fun run(work: suspend () -> Chunk) {
        job?.cancel()
        busy = true; error = null
        again = { run(work) }
        job = Ui.scope.launch {
            try {
                val chunk = work()
                // Sites repeat items between pages now and then.
                items = (items + chunk.items).distinctBy { it.url }
                chunk.header?.let { header = it }
                more = chunk.more
                done = true
                busy = false
            } catch (e: Throwable) {
                error = Source.explain(e)
                busy = false
            }
        }
    }

    class One<T> {
        var value by mutableStateOf<T?>(null); private set
        var error by mutableStateOf<String?>(null); private set
        private var job: Job? = null
        fun load(work: suspend () -> T) {
            if (value != null || job?.isActive == true) return
            error = null
            job = Ui.scope.launch { try { value = work() } catch (e: Throwable) { error = Source.explain(e) } }
        }
    }
}

/** Where the person is in the app. */
object Ui {
    val scope: CoroutineScope = MainScope()
    val stack = mutableStateListOf(Place(Page.Following))
    val here get() = stack.last()
    var expanded by mutableStateOf(false)
    var full by mutableStateOf(false)
    var floating by mutableStateOf(false)
    var saving by mutableStateOf<Video?>(null)
    var notice by mutableStateOf<String?>(null)

    var query by mutableStateOf("")
    var asked by mutableStateOf("")
    var kind by mutableStateOf<Source.Kind?>(null)
    var site by mutableIntStateOf(0)

    var refreshing by mutableStateOf(false); private set
    var missed by mutableIntStateOf(0); private set

    fun tab(page: Page) {
        if (stack.first().page == page) { while (stack.size > 1) stack.removeAt(stack.lastIndex) } else { stack.clear(); stack.add(Place(page)) }
    }

    fun go(page: Page) { if (here.page != page) stack.add(Place(page)); expanded = false; full = false }

    /** False when there is nothing left to go back to. */
    fun back(): Boolean = when {
        full -> { full = false; true }
        expanded -> { expanded = false; true }
        stack.size > 1 -> { stack.removeAt(stack.lastIndex); true }
        stack.first().page != Page.Following -> { tab(Page.Following); true }
        else -> false
    }

    fun play(list: List<Video>, at: Int = 0) { Playback.play(list, at); expanded = true }
    fun play(video: Video) = play(listOf(video))

    fun search(text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        if (clean.startsWith("https://") || clean.startsWith("http://")) { open(clean); return }
        query = clean; asked = clean
    }

    /** Opens a link that was typed, shared or tapped in another app. */
    fun open(text: String) {
        val url = Regex("https?://\\S+").find(text)?.value?.replaceFirst("http://", "https://")
        if (url == null) { notice = "There is no link in that."; return }
        scope.launch {
            when (Source.kindOf(url)) {
                Source.Kind.VIDEO -> play(Video(url, Site.YOUTUBE.id, ""))
                Source.Kind.CHANNEL -> go(Page.OfChannel(url))
                Source.Kind.PLAYLIST -> go(Page.OfPlaylist(url))
                null -> notice = "Symbiote Stream doesn't know that site."
            }
        }
    }

    /** Asks every followed channel for its newest videos, a few at a time. */
    fun refresh() {
        if (refreshing) return
        refreshing = true
        scope.launch {
            val gate = Semaphore(6)
            val failed = withContext(Dispatchers.IO) {
                App.store.channels().map { c ->
                    async { gate.withPermit { try { App.store.setFresh(c, Source.newest(c)); 0 } catch (e: Exception) { Source.explain(e); 1 } } }
                }.awaitAll().sum()
            }
            missed = failed
            refreshing = false
        }
    }

    fun follow(channel: Channel, on: Boolean) {
        scope.launch(Dispatchers.IO) {
            if (!on) { App.store.unfollow(channel.url); return@launch }
            App.store.follow(listOf(channel))
            try { App.store.setFresh(channel, Source.newest(channel)) } catch (e: Exception) { Source.explain(e) }
        }
    }
}
