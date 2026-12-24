@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package os.symbiote.stream

import android.text.format.DateUtils
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

/** Runs a database question off the main thread and again after every change. Null until the first answer. */
@Composable
fun <T> stored(vararg keys: Any?, ask: Store.() -> T): T? {
    val version = App.store.version
    return produceState<T?>(null, version, *keys) { value = withContext(Dispatchers.IO) { App.store.ask() } }.value
}

@Composable
fun Screen(place: Place) {
    when (val page = place.page) {
        Page.Following -> Following(place)
        Page.Browse -> Browse(place)
        Page.Library -> Library(place)
        Page.Search -> Search(place)
        Page.Channels -> Channels(place)
        Page.History -> History(place)
        Page.Settings -> Settings()
        Page.About -> About()
        is Page.OfChannel -> OfChannel(place, page)
        is Page.OfPlaylist -> OfPlaylist(place, page)
        is Page.OfList -> OfList(place, page.id)
    }
}

// Shared pieces

@Composable
fun Bar(title: String, back: Boolean = false, actions: @Composable RowScope.() -> Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(start = if (back) 4.dp else 20.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (back) IconButton({ Ui.back() }) { Icon(Icons.Back, "Back") }
        Text(title, Modifier.weight(1f), style = if (back) MaterialTheme.typography.titleLarge else MaterialTheme.typography.headlineMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions()
    }
}

@Composable
fun SearchButton() = IconButton({ Ui.go(Page.Search) }) { Icon(Icons.Search, "Search") }

@Composable
fun Chips(labels: List<String>, chosen: Int, pick: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        labels.forEachIndexed { i, label ->
            FilterChip(i == chosen, { pick(i) }, { Text(label) }, colors = FilterChipDefaults.filterChipColors(labelColor = Brand.Muted, selectedContainerColor = Brand.Deep, selectedLabelColor = Brand.Ink),
                border = FilterChipDefaults.filterChipBorder(true, i == chosen, borderColor = Brand.Line, selectedBorderColor = Brand.Bright, selectedBorderWidth = 1.dp))
        }
    }
}

@Composable
fun Empty(title: String, text: String, action: String? = null, run: () -> Unit = {}) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 48.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, style = MaterialTheme.typography.titleLarge)
        Text(text, color = Brand.Muted, style = MaterialTheme.typography.bodyLarge)
        if (action != null) Button(run, Modifier.padding(top = 8.dp)) { Text(action) }
    }
}

@Composable
fun Picture(url: String, modifier: Modifier) =
    AsyncImage(url.ifEmpty { null }, null, modifier.background(Brand.Raised), contentScale = ContentScale.Crop)

@Composable
fun Face(url: String, size: Int) = Picture(url, Modifier.size(size.dp).clip(CircleShape))

fun clock(seconds: Long): String {
    val h = seconds / 3600; val m = seconds / 60 % 60; val s = seconds % 60
    return if (h > 0) "%d:%02d:%02d".format(Locale.ROOT, h, m, s) else "%d:%02d".format(Locale.ROOT, m, s)
}

fun short(n: Long): String = when {
    n >= 1_000_000_000 -> "${tenth(n, 1_000_000_000)}B"
    n >= 1_000_000 -> "${tenth(n, 1_000_000)}M"
    n >= 1_000 -> "${tenth(n, 1_000)}K"
    else -> "$n"
}

private fun tenth(n: Long, unit: Long): String = (n / unit).let { if (it >= 10 || n % unit < unit / 10) "$it" else "$it.${n % unit * 10 / unit}" }

fun ago(time: Long): String = DateUtils.getRelativeTimeSpanString(time, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS).toString()

fun facts(v: Video): String = listOfNotNull(
    v.channel.takeIf { it.isNotEmpty() },
    v.views.takeIf { it >= 0 }?.let { if (v.live) "${short(it)} watching" else "${short(it)} views" },
    v.published.takeIf { it > 0 && !v.live }?.let(::ago),
).joinToString("  ·  ")

@Composable
fun Still(video: Video, position: Long, modifier: Modifier) {
    Box(modifier.aspectRatio(16f / 9).clip(RoundedCornerShape(8.dp))) {
        Picture(video.thumb, Modifier.fillMaxSize())
        val note = if (video.live) "LIVE" else if (video.duration > 0) clock(video.duration) else null
        if (note != null) Text(note, Modifier.align(Alignment.BottomEnd).padding(6.dp).background(if (video.live) Brand.Deep else Brand.Void.copy(alpha = .85f), RoundedCornerShape(4.dp)).padding(horizontal = 5.dp, vertical = 2.dp),
            style = MaterialTheme.typography.labelSmall)
        if (position > 0 && video.duration > 0) Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(3.dp).background(Brand.Line)) {
            Box(Modifier.fillMaxHeight().fillMaxWidth((position / 1000f / video.duration).coerceIn(0f, 1f)).background(Brand.Bright))
        }
    }
}

@Composable
fun VideoRow(video: Video, position: Long = 0, remove: Pair<String, () -> Unit>? = null, open: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().clickable(onClick = open).padding(start = 16.dp, top = 8.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Still(video, position, Modifier.width(152.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(video.title, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleSmall)
            Text(facts(video), color = Brand.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
        }
        Box {
            IconButton({ menu = true }) { Icon(Icons.More, "More for ${video.title}", tint = Brand.Muted) }
            VideoMenu(video, menu, remove) { menu = false }
        }
    }
}

@Composable
private fun VideoMenu(video: Video, open: Boolean, remove: Pair<String, () -> Unit>?, close: () -> Unit) {
    val context = LocalContext.current
    DropdownMenu(open, close) {
        DropdownMenuItem({ Text("Save to a list") }, { close(); Ui.saving = video })
        if (video.channelUrl.isNotEmpty()) DropdownMenuItem({ Text("Go to ${video.channel}") }, { close(); Ui.go(Page.OfChannel(video.channelUrl, video.channel)) })
        DropdownMenuItem({ Text("Share link") }, { close(); share(context, video.url) })
        if (remove != null) DropdownMenuItem({ Text(remove.first) }, { close(); remove.second() })
    }
}

@Composable
fun ChannelRow(channel: Channel, note: String? = null, action: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().clickable { Ui.go(Page.OfChannel(channel.url, channel.name)) }.padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Face(channel.avatar, 48)
        Column(Modifier.weight(1f)) {
            Text(channel.name, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleSmall)
            Text(note ?: if (channel.followers >= 0) "${short(channel.followers)} followers" else Site.of(channel.site).label, color = Brand.Muted, style = MaterialTheme.typography.bodySmall)
        }
        action()
    }
}

@Composable
fun FollowButton(channel: Channel) {
    val on = stored(channel.url) { follows(channel.url) } ?: return
    if (on) OutlinedButton({ Ui.follow(channel, false) }, border = androidx.compose.foundation.BorderStroke(1.dp, Brand.Line)) { Text("Following", color = Brand.Soft) }
    else Button({ Ui.follow(channel, true) }) { Text("Follow") }
}

@Composable
private fun PlaylistRow(list: Playlist) {
    Row(Modifier.fillMaxWidth().clickable { Ui.go(Page.OfPlaylist(list.url, list.title)) }.padding(16.dp, 8.dp), Arrangement.spacedBy(12.dp)) {
        Box(Modifier.width(152.dp).aspectRatio(16f / 9).clip(RoundedCornerShape(8.dp))) {
            Picture(list.thumb, Modifier.fillMaxSize())
            Row(Modifier.align(Alignment.BottomStart).fillMaxWidth().background(Brand.Void.copy(alpha = .85f)).padding(8.dp, 4.dp), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
                Icon(Icons.List, null, Modifier.size(14.dp))
                Text(if (list.count >= 0) "${list.count}" else "Playlist", style = MaterialTheme.typography.labelSmall)
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(list.title, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleSmall)
            Text(list.by, color = Brand.Muted, maxLines = 1, style = MaterialTheme.typography.bodySmall)
        }
    }
}

/** Mixed results. [queue] makes the videos below the tapped one follow it. */
fun LazyListScope.results(items: List<Item>, positions: Map<String, Long>, queue: Boolean = false) =
    itemsIndexed(items, key = { _, it -> it.url }) { _, item ->
        when (item) {
            is Video -> VideoRow(item, positions[item.url] ?: 0) {
                val videos = items.filterIsInstance<Video>()
                if (queue) Ui.play(videos, videos.indexOf(item)) else Ui.play(item)
            }
            is Channel -> ChannelRow(item) { FollowButton(item) }
            is Playlist -> PlaylistRow(item)
        }
    }

/** The end of a paged list: loads on when it comes into view, or says what went wrong. */
fun LazyListScope.tail(pager: Pager, empty: String) = item("tail") {
    val error = pager.error
    when {
        error != null -> Empty("That didn't load", error, "Try again") { pager.retry() }
        pager.busy -> Box(Modifier.fillMaxWidth().padding(32.dp), Alignment.Center) { CircularProgressIndicator() }
        pager.done && pager.items.isEmpty() -> Empty("Nothing here", empty)
        else -> LaunchedEffect(pager.items.size) { pager.more() }
    }
}

private fun List<Item>.wanted() = if (App.prefs.shorts) this else filterNot { it is Video && it.short }

@Composable
private fun positions(): Map<String, Long> = stored { positions() }.orEmpty()

// The three tabs

@Composable
private fun Following(place: Place) {
    val channels = stored { channels() }
    val videos = stored(App.prefs.shorts) { fresh(App.prefs.shorts) }
    val seen = positions()
    LaunchedEffect(Unit) { if (withContext(Dispatchers.IO) { App.store.channels().isNotEmpty() } && place.pager.key == null) { place.pager.load("once") { Chunk(emptyList()) }; Ui.refresh() } }
    Column {
        Bar("Following") {
            if (!channels.isNullOrEmpty()) IconButton({ Ui.refresh() }, enabled = !Ui.refreshing) { Icon(Icons.Refresh, "Check for new videos") }
            SearchButton()
        }
        if (channels == null || videos == null) return@Column
        if (channels.isEmpty()) {
            Empty("Follow a channel to start", "New videos from the channels you follow show up here. You need no account: the list stays on this phone. You can bring one from YouTube, NewPipe or FreeTube in Settings.", "Find channels") { Ui.go(Page.Search) }
            return@Column
        }
        PullToRefreshBox(Ui.refreshing, { Ui.refresh() }, Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize(), place.scroll) {
                if (Ui.missed > 0 && !Ui.refreshing) item { Text("${Ui.missed} of ${channels.size} channels didn't answer. Pull down to try again.", Modifier.padding(16.dp, 8.dp), color = Brand.Muted) }
                results(videos, seen)
                if (videos.isEmpty() && !Ui.refreshing) item { Empty("No videos yet", "The channels you follow have nothing to show.") }
            }
        }
    }
}

private fun shelfName(id: String) = when (id) {
    "live" -> "Live"
    "trending_gaming" -> "Gaming"
    "trending_music" -> "Music"
    "trending_movies_and_shows" -> "Films and shows"
    "trending_podcasts_episodes" -> "Podcasts"
    else -> id
}

@Composable
private fun Browse(place: Place) {
    var site by remember { mutableIntStateOf(App.prefs.site) }
    val shelves = remember(site) { Source.shelves(site) }
    var shelf by remember(site) { mutableIntStateOf((place.pager.key as? Pair<*, *>)?.takeIf { it.first == site }?.let { shelves.indexOf(it.second) } ?: 0) }
    LaunchedEffect(site, shelf) { place.pager.load(site to shelves[shelf]) { Source.shelf(site, shelves[shelf]) } }
    val seen = positions()
    Column {
        Bar("Browse") { SearchButton() }
        Chips(Site.entries.map { it.label }, Site.entries.indexOfFirst { it.id == site }) { site = Site.entries[it].id; App.prefs.site = site }
        if (shelves.size > 1) Chips(shelves.map(::shelfName), shelf) { shelf = it }
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            results(place.pager.items.wanted(), seen)
            tail(place.pager, "The site has nothing on this list right now.")
        }
    }
}

@Composable
private fun Library(place: Place) {
    val lists = stored { lists() }.orEmpty()
    val count = stored { channels().size }
    var naming by remember { mutableStateOf(false) }
    Column {
        Bar("Library") { IconButton({ Ui.go(Page.Settings) }) { Icon(Icons.Settings, "Settings") } }
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            item { Entry(Icons.History, "History", if (App.prefs.history) "On this phone only" else "Turned off") { Ui.go(Page.History) } }
            item { Entry(Icons.People, "Channels", when (count) { null -> ""; 1 -> "1 followed"; else -> "$count followed" }) { Ui.go(Page.Channels) } }
            item { Text("Lists", Modifier.padding(start = 20.dp, top = 24.dp, bottom = 8.dp), style = MaterialTheme.typography.titleLarge) }
            itemsIndexed(lists) { _, it -> Entry(Icons.List, it.name, if (it.count == 1) "1 video" else "${it.count} videos") { Ui.go(Page.OfList(it.id)) } }
            item { TextButton({ naming = true }, Modifier.padding(8.dp)) { Text("New list") } }
        }
    }
    if (naming) NameDialog("New list", "", { naming = false }) { name -> Ui.scope.launch(Dispatchers.IO) { App.store.newList(name) } }
}

@Composable
private fun Entry(icon: ImageVector, title: String, note: String, open: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = open).heightIn(min = 64.dp).padding(20.dp, 8.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Icon(icon, null, tint = Brand.Soft)
        Column { Text(title, style = MaterialTheme.typography.titleMedium); Text(note, color = Brand.Muted, style = MaterialTheme.typography.bodySmall) }
    }
}

// Search

@Composable
private fun Search(place: Place) {
    var site by remember { mutableIntStateOf(App.prefs.site) }
    var ideas by remember { mutableStateOf<List<String>>(emptyList()) }
    val focus = remember { FocusRequester() }
    val keys = LocalFocusManager.current
    val seen = positions()
    LaunchedEffect(Unit) { if (Ui.asked.isEmpty()) focus.requestFocus() }
    LaunchedEffect(Ui.query, site) {
        ideas = emptyList()
        if (Ui.query.isBlank() || Ui.query == Ui.asked || Ui.query.startsWith("http")) return@LaunchedEffect
        delay(250)
        ideas = try { Source.suggest(site, Ui.query) } catch (e: CancellationException) { throw e } catch (e: Exception) { emptyList() }
    }
    LaunchedEffect(Ui.asked, Ui.kind, site) { if (Ui.asked.isNotEmpty()) place.pager.load(Triple(Ui.asked, Ui.kind, site)) { Source.search(site, Ui.asked, Ui.kind) } }
    fun go(text: String) { keys.clearFocus(); ideas = emptyList(); Ui.search(text) }
    Column {
        Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton({ Ui.back() }) { Icon(Icons.Back, "Back") }
            TextField(Ui.query, { Ui.query = it }, Modifier.weight(1f).focusRequester(focus), placeholder = { Text("Search or paste a link") }, singleLine = true, shape = RoundedCornerShape(12.dp),
                trailingIcon = { if (Ui.query.isNotEmpty()) IconButton({ Ui.query = ""; focus.requestFocus() }) { Icon(Icons.Close, "Clear") } },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { go(Ui.query) }),
                colors = TextFieldDefaults.colors(focusedContainerColor = Brand.Raised, unfocusedContainerColor = Brand.Raised, focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent))
        }
        Chips(Site.entries.map { it.label }, Site.entries.indexOfFirst { it.id == site }) { site = Site.entries[it].id; App.prefs.site = site }
        val kinds = listOf(null, Source.Kind.VIDEO, Source.Kind.CHANNEL, Source.Kind.PLAYLIST)
        Chips(listOf("Everything", "Videos", "Channels", "Playlists"), kinds.indexOf(Ui.kind)) { Ui.kind = kinds[it] }
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            if (ideas.isNotEmpty()) itemsIndexed(ideas) { _, idea ->
                Text(idea, Modifier.fillMaxWidth().clickable { go(idea) }.padding(20.dp, 14.dp))
            } else if (Ui.asked.isNotEmpty()) {
                results(place.pager.items.wanted(), seen)
                tail(place.pager, "No results. Try other words or another site.")
            }
        }
    }
}

// Pages below the tabs

@Composable
private fun OfChannel(place: Place, page: Page.OfChannel) {
    LaunchedEffect(page) { place.head.load { Source.channel(page.url) } }
    val head = place.head.value
    val seen = positions()
    // Channel pages and home shelves name some tabs we have no list for.
    val tabs = head?.tabs.orEmpty().filter { it.name != "shorts" || App.prefs.shorts }
    var tab by remember { mutableIntStateOf(0) }
    LaunchedEffect(head, tab) { tabs.getOrNull(tab)?.let { t -> place.pager.load(t.name, t.load) } }
    Column {
        Bar(head?.channel?.name ?: page.name, back = true) { if (head != null) { val context = LocalContext.current; IconButton({ share(context, head.channel.url) }) { Icon(Icons.Share, "Share link") } } }
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            val error = place.head.error
            if (error != null) item { Empty("That didn't load", error, "Try again") { place.head.load { Source.channel(page.url) } } }
            else if (head == null) item { Box(Modifier.fillMaxWidth().padding(48.dp), Alignment.Center) { CircularProgressIndicator() } }
            else {
                item {
                    Row(Modifier.fillMaxWidth().padding(20.dp, 8.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
                        Face(head.channel.avatar, 72)
                        Column(Modifier.weight(1f)) {
                            Text(Site.of(head.channel.site).label, color = Brand.Muted)
                            if (head.channel.followers >= 0) Text("${short(head.channel.followers)} followers", color = Brand.Muted)
                        }
                        FollowButton(head.channel)
                    }
                }
                if (head.about.isNotBlank()) item { Fold(head.about.trim(), Modifier.padding(20.dp, 8.dp)) }
                if (tabs.size > 1) item { Chips(tabs.map { it.name.replaceFirstChar(Char::uppercase) }, tab) { tab = it } }
                results(place.pager.items, seen)
                if (tabs.isEmpty()) item { Empty("Nothing here", "This channel has no videos.") } else tail(place.pager, "This channel has nothing here.")
            }
        }
    }
}

/** Long text, cut to three lines until it is tapped. */
@Composable
fun Fold(text: String, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    Text(text, modifier.fillMaxWidth().clickable { open = !open }.semantics { stateDescription = if (open) "Expanded" else "Collapsed" }, color = Brand.Muted, maxLines = if (open) Int.MAX_VALUE else 3, overflow = TextOverflow.Ellipsis)
}

@Composable
private fun OfPlaylist(place: Place, page: Page.OfPlaylist) {
    LaunchedEffect(page) { place.pager.load(page.url) { Source.playlist(page.url) } }
    val head = place.pager.header as? ListHead
    val videos = place.pager.items.filterIsInstance<Video>()
    val seen = positions()
    Column {
        Bar(head?.title ?: page.name, back = true)
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            if (videos.isNotEmpty()) item { ListTop(listOfNotNull(head?.by?.takeIf { it.isNotEmpty() }, head?.count?.takeIf { it >= 0 }?.let { "$it videos" }).joinToString("  ·  "), videos) }
            results(place.pager.items, seen, queue = true)
            tail(place.pager, "This playlist is empty.")
        }
    }
}

@Composable
private fun ListTop(note: String, videos: List<Video>) {
    Row(Modifier.fillMaxWidth().padding(20.dp, 8.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        Text(note, Modifier.weight(1f), color = Brand.Muted)
        Button({ Ui.play(videos) }) { Text("Play all") }
    }
}

@Composable
private fun OfList(place: Place, id: Long) {
    val list = stored(id) { lists().firstOrNull { it.id == id } }
    val videos = stored(id) { list(id) } ?: return
    val seen = positions()
    var naming by remember { mutableStateOf(false) }
    var menu by remember { mutableStateOf(false) }
    Column {
        Bar(list?.name.orEmpty(), back = true) {
            if (id != Store.LATER) Box {
                IconButton({ menu = true }) { Icon(Icons.More, "List options") }
                DropdownMenu(menu, { menu = false }) {
                    DropdownMenuItem({ Text("Rename") }, { menu = false; naming = true })
                    DropdownMenuItem({ Text("Delete list") }, { menu = false; Ui.back(); Ui.scope.launch(Dispatchers.IO) { App.store.dropList(id) } })
                }
            }
        }
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            if (videos.isEmpty()) item { Empty("This list is empty", "Use Save under a video to add it here.") }
            else item { ListTop(if (videos.size == 1) "1 video" else "${videos.size} videos", videos) }
            itemsIndexed(videos, key = { _, it -> it.url }) { i, v ->
                VideoRow(v, seen[v.url] ?: 0, "Remove from list" to { Ui.scope.launch(Dispatchers.IO) { App.store.put(id, v, false) } }) { Ui.play(videos, i) }
            }
        }
    }
    if (naming) NameDialog("Rename list", list?.name.orEmpty(), { naming = false }) { name -> Ui.scope.launch(Dispatchers.IO) { App.store.renameList(id, name) } }
}

@Composable
private fun Channels(place: Place) {
    val channels = stored { channels() } ?: return
    Column {
        Bar("Channels", back = true)
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            if (channels.isEmpty()) item { Empty("No channels yet", "Follow a channel and it shows up here.", "Find channels") { Ui.go(Page.Search) } }
            itemsIndexed(channels, key = { _, it -> it.url }) { _, it -> ChannelRow(it) { FollowButton(it) } }
        }
    }
}

@Composable
private fun History(place: Place) {
    val seen = stored { seen() } ?: return
    var asking by remember { mutableStateOf(false) }
    Column {
        Bar("History", back = true) { if (seen.isNotEmpty()) TextButton({ asking = true }) { Text("Clear") } }
        LazyColumn(Modifier.fillMaxSize(), place.scroll) {
            if (seen.isEmpty()) item { Empty("No history", if (App.prefs.history) "Videos you watch show up here. The list never leaves this phone." else "History is turned off in Settings.") }
            itemsIndexed(seen, key = { _, it -> it.video.url }) { _, it ->
                VideoRow(it.video, it.position, "Remove from history" to { Ui.scope.launch(Dispatchers.IO) { App.store.forget(it.video.url) } }) { Ui.play(it.video) }
            }
        }
    }
    if (asking) AlertDialog({ asking = false }, title = { Text("Clear history?") }, text = { Text("This removes all ${seen.size} videos and where you stopped in them.") },
        confirmButton = { TextButton({ asking = false; Ui.scope.launch(Dispatchers.IO) { App.store.forgetAll() } }) { Text("Clear history") } },
        dismissButton = { TextButton({ asking = false }) { Text("Cancel") } })
}

// Settings

@Composable
private fun Settings() {
    val context = LocalContext.current
    var history by remember { mutableStateOf(App.prefs.history) }
    var next by remember { mutableStateOf(App.prefs.next) }
    var shorts by remember { mutableStateOf(App.prefs.shorts) }
    var leave by remember { mutableStateOf(App.prefs.leave) }
    var height by remember { mutableIntStateOf(App.prefs.height) }
    var naming by remember { mutableStateOf(false) }
    var peertube by remember { mutableStateOf(App.prefs.peertube) }
    val take = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) Ui.scope.launch {
            val found = withContext(Dispatchers.IO) {
                try { context.contentResolver.openInputStream(uri)?.use { Subs.read(it.readBytes().decodeToString()) }.orEmpty().also { if (it.isNotEmpty()) App.store.follow(it) } } catch (e: java.io.IOException) { emptyList() }
            }
            Ui.notice = if (found.isEmpty()) "No channels found in that file." else if (found.size == 1) "1 channel added." else "${found.size} channels added."
            if (found.isNotEmpty()) Ui.refresh()
        }
    }
    val give = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri != null) Ui.scope.launch {
            Ui.notice = withContext(Dispatchers.IO) {
                try { context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(Subs.write(App.store.channels()).toByteArray()) }; "Channels saved." } catch (e: java.io.IOException) { "Couldn't write that file." }
            }
        }
    }
    Column {
        Bar("Settings", back = true)
        LazyColumn(Modifier.fillMaxSize()) {
            item { Section("Playing") }
            item { Choice("Quality", "For video. A lower one uses less data.", listOf(0, 2160, 1440, 1080, 720, 480, 360), height, { if (it == 0) "Automatic" else "Up to ${it}p" }) { height = it; App.prefs.height = it } }
            item { Choice("When you leave the app", null, Leave.entries, leave, { it.label }) { leave = it; App.prefs.leave = it } }
            item { Toggle("Play a related video next", "When nothing else is queued.", next) { next = it; App.prefs.next = it } }
            item { Section("Lists") }
            item { Toggle("Keep history", "Also remembers where you stopped. It stays on this phone.", history) { history = it; App.prefs.history = it } }
            item { Toggle("Show Shorts", "In Following, Browse, search and channels.", shorts) { shorts = it; App.prefs.shorts = it } }
            item { Section("Channels") }
            item { Tap("Bring channels in", "From YouTube's subscriptions.csv, NewPipe or FreeTube.") { take.launch(arrayOf("*/*")) } }
            item { Tap("Save channels to a file", "NewPipe and FreeTube can read it.") { give.launch("symbiote-stream-channels.json") } }
            item { Section("Sites") }
            item { Tap("PeerTube server", peertube.ifEmpty { "https://framatube.org" }) { naming = true } }
            item { Tap("Open links in this app", "Choose which sites' links open here.") {
                context.startActivity(android.content.Intent(android.provider.Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS.takeIf { android.os.Build.VERSION.SDK_INT >= 31 } ?: android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:${context.packageName}")))
            } }
            item { Tap("About", "Version ${BuildConfig.VERSION_NAME}, privacy and licenses") { Ui.go(Page.About) } }
        }
    }
    if (naming) NameDialog("PeerTube server", peertube.ifEmpty { "https://framatube.org" }, { naming = false }) {
        val url = it.trimEnd('/')
        if (Regex("https://[A-Za-z0-9.-]+\\.[A-Za-z]{2,}(:\\d+)?").matches(url)) { peertube = url; App.prefs.peertube = url; Source.usePeertube(url) } else Ui.notice = "That needs to be an address like https://framatube.org"
    }
}

@Composable
private fun Section(title: String) = Text(title, Modifier.padding(start = 20.dp, top = 24.dp, bottom = 8.dp), style = MaterialTheme.typography.titleLarge)

@Composable
private fun Tap(title: String, note: String?, trailing: @Composable () -> Unit = {}, run: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = run).heightIn(min = 64.dp).padding(20.dp, 8.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { Text(title, style = MaterialTheme.typography.titleMedium); if (note != null) Text(note, color = Brand.Muted, style = MaterialTheme.typography.bodySmall) }
        trailing()
    }
}

@Composable
private fun Toggle(title: String, note: String, on: Boolean, set: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().toggleable(on, role = Role.Switch, onValueChange = set).heightIn(min = 64.dp).padding(20.dp, 8.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { Text(title, style = MaterialTheme.typography.titleMedium); Text(note, color = Brand.Muted, style = MaterialTheme.typography.bodySmall) }
        Switch(on, null)
    }
}

@Composable
private fun <T> Choice(title: String, note: String?, all: List<T>, now: T, name: (T) -> String, pick: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Tap(title, listOfNotNull(name(now), note).joinToString(". ").removeSuffix("."), { Box { DropdownMenu(open, { open = false }) { all.forEach { DropdownMenuItem({ Text(name(it)) }, { open = false; pick(it) }, trailingIcon = { if (it == now) Icon(Icons.Check, "Chosen") }) } } } }) { open = true }
}

@Composable
private fun NameDialog(title: String, start: String, close: () -> Unit, done: (String) -> Unit) {
    var text by remember { mutableStateOf(start) }
    AlertDialog(close, title = { Text(title) }, text = { OutlinedTextField(text, { text = it }, singleLine = true) },
        confirmButton = { TextButton({ done(text.trim()); close() }, enabled = text.isNotBlank()) { Text("Save") } }, dismissButton = { TextButton(close) { Text("Cancel") } })
}

private val LICENSES = listOf(
    "Symbiote Stream and NewPipe Extractor" to "GPL-3.0",
    "AndroidX, Media3, Kotlin, Compose, OkHttp, Okio, Coil, Guava, nanojson, JSR-305" to "Apache-2.0",
    "Rhino" to "MPL-2.0", "jsoup" to "jsoup", "Protocol Buffers" to "protobuf",
    "Android's desugared Java library" to "desugar",
    "Syne" to "syne.OFL", "Inter" to "inter.OFL", "JetBrains Mono" to "mono.OFL",
)

@Composable
private fun About() {
    val links = LocalUriHandler.current
    val context = LocalContext.current
    Column {
        Bar("About", back = true)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(20.dp, 8.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            item { Text("Symbiote Stream ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.titleMedium) }
            item { Text("The app has no account, no ads and no tracking, and it doesn't use Google Play services. History, lists and channels stay on this phone.", color = Brand.Muted) }
            item { Text("It talks to the sites directly. A site you watch, such as YouTube, sees this phone's internet address and what you play. A VPN hides the address.", color = Brand.Muted) }
            item { Text("Symbiote Stream is free software under the GNU General Public License, version 3 or later. It comes with no warranty. NewPipe Extractor by Team NewPipe reads the streaming sites; NewPipe was the reference for this app.", color = Brand.Muted) }
            item { TextButton({ links.openUri("https://github.com/SudoAptTeamPurple/SymbioteOS/tree/main/SymbioteOS-AD/apps/symbiote-stream") }) { Text("Source code") } }
            item { TextButton({ links.openUri("https://github.com/TeamNewPipe/NewPipeExtractor") }) { Text("NewPipe Extractor") } }
            item { Text("Licenses", style = MaterialTheme.typography.titleLarge) }
            itemsIndexed(LICENSES) { _, (what, file) ->
                Column { Text(what, style = MaterialTheme.typography.titleSmall); Fold(remember { context.assets.open("licenses/$file.txt").bufferedReader().use { it.readText() }.trim() }) }
            }
        }
    }
}

// The sheet behind Save

@Composable
fun SaveSheet(video: Video) {
    val lists = stored { lists() }.orEmpty()
    val on = stored(video.url) { listsWith(video.url) }.orEmpty()
    var naming by remember { mutableStateOf(false) }
    ModalBottomSheet({ Ui.saving = null }, containerColor = Brand.Raised) {
        Text("Save to", Modifier.padding(20.dp, 0.dp, 20.dp, 8.dp), style = MaterialTheme.typography.titleLarge)
        lists.forEach { l ->
            Row(Modifier.fillMaxWidth().clickable(role = Role.Checkbox) { Ui.scope.launch(Dispatchers.IO) { App.store.put(l.id, video, l.id !in on) } }.padding(20.dp, 4.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                Checkbox(l.id in on, null, Modifier.size(48.dp)); Text(l.name)
            }
        }
        TextButton({ naming = true }, Modifier.padding(12.dp, 0.dp, 12.dp, 16.dp)) { Text("New list") }
    }
    if (naming) NameDialog("New list", "", { naming = false }) { name -> Ui.scope.launch(Dispatchers.IO) { App.store.put(App.store.newList(name), video, true) } }
}

fun share(context: android.content.Context, url: String) = context.startActivity(android.content.Intent.createChooser(
    android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, url), null))
