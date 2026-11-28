package app.platea.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.platea.R
import app.platea.data.Api
import app.platea.data.Item
import app.platea.data.ItemPage
import app.platea.data.LibraryPage
import app.platea.data.Trending
import app.platea.ui.LocalNav
import app.platea.ui.components.EmptyBox
import app.platea.ui.components.GlassPill
import app.platea.ui.components.LocalIsTv
import app.platea.ui.components.LocalWidthDp
import app.platea.ui.components.PosterCard
import app.platea.ui.components.PrimaryButton
import app.platea.ui.components.SecondaryButton
import app.platea.ui.components.focusRing
import app.platea.ui.components.pagePadding
import app.platea.ui.components.parseColor
import app.platea.ui.components.pluralRes
import app.platea.ui.components.rememberLoad
import app.platea.ui.theme.tokens
import app.platea.util.Fmt
import coil.compose.AsyncImage
import kotlinx.coroutines.delay

/**
 * Ricerca come la pagina del web (`pages/Search.tsx`): filtri per tipo con il numero, miglior risultato in evidenza,
 * un gruppo per libreria (sul telefono 6 titoli e «Vedi tutti»), e senza testo i titoli di tendenza.
 */
@Composable
fun SearchScreen() {
    var text by rememberSaveable { mutableStateOf("") }
    var query by rememberSaveable { mutableStateOf("") }
    var kind by rememberSaveable { mutableStateOf("all") }
    val open = remember { mutableStateListOf<String>() }
    LaunchedEffect(text) { delay(250); query = text.trim() }
    LaunchedEffect(query) { kind = "all"; open.clear() }
    val libs = rememberLoad("libraries") { Api.get<LibraryPage>("/api/v1/libraries").items }.data ?: emptyList()
    val results = rememberLoad("search", query) { if (query.isEmpty()) emptyList() else Api.get<ItemPage>("/api/v1/search?q=${Api.enc(query)}&limit=100").items }
    val trending = rememberLoad("trending") { runCatching { Api.get<Trending>("/api/v1/home/trending") }.getOrNull() }.data
    val nav = LocalNav.current
    val focus = remember { FocusRequester() }
    val tv = LocalIsTv.current
    val phone = !tv && LocalWidthDp.current < 700
    val limit = if (phone) 6 else Int.MAX_VALUE
    LaunchedEffect(Unit) { if (!tv) runCatching { focus.requestFocus() } }

    val all = if (query.isEmpty()) emptyList() else results.data ?: emptyList()
    val counts = mapOf(
        "all" to all.size, "movie" to all.count { it.kind == "movie" }, "series" to all.count { it.kind == "series" }, "episode" to all.count { it.kind == "episode" },
    )
    val shown = if (kind == "all") all else all.filter { it.kind == kind }
    val best = shown.firstOrNull { it.kind != "episode" && it.images.backdrop != null } ?: shown.firstOrNull()
    val order = libs.withIndex().associate { it.value.id to it.index }
    val groups = shown.filter { it !== best }.groupBy { it.libraryId }.toList().sortedBy { order[it.first] ?: 999 }

    LazyVerticalGrid(
        columns = gridCells(),
        contentPadding = PaddingValues(start = pagePadding(), end = pagePadding(), bottom = 32.dp),
        horizontalArrangement = Arrangement.spacedBy(gridSpacing()),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        fullLine("title") { PageTitle(stringResource(R.string.search_hero), stringResource(R.string.search_subtitle), inset = false) }
        fullLine("field") { SearchField(text, { text = it }, stringResource(R.string.search_placeholder), focus) }
        if (query.isEmpty()) {
            // Di tendenza: film e serie alternati nell'ordine della classifica, solo titoli in libreria.
            val tm = trending?.movies ?: emptyList()
            val ts = trending?.shows ?: emptyList()
            val mix = buildList {
                for (i in 0 until maxOf(tm.size, ts.size)) {
                    tm.getOrNull(i)?.let { if (size < 10) add(it) }
                    ts.getOrNull(i)?.let { if (size < 10) add(it) }
                }
            }
            if (mix.isEmpty()) {
                fullLine("hint") { EmptyBox(stringResource(R.string.search_hint)) }
            } else {
                fullLine("trend") {
                    Column {
                        GroupTitle(stringResource(R.string.search_trending), null)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 12.dp)) {
                            items(mix, key = { it.id }) { i ->
                                Column {
                                    Text(
                                        stringResource(if (i.kind == "movie") R.string.kind_movie_short else R.string.kind_series_short).uppercase(),
                                        style = MaterialTheme.typography.labelSmall, color = tokens.luce, modifier = Modifier.padding(bottom = 6.dp),
                                    )
                                    PosterCard(i, meta = "", radius = 18.dp) { nav.item(i.id) }
                                }
                            }
                        }
                    }
                }
            }
        } else if (results.data != null && all.isEmpty()) {
            fullLine("none") { EmptyBox(stringResource(R.string.search_none, query)) }
        }
        if (all.isNotEmpty()) {
            fullLine("kinds") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(listOf("all", "movie", "series", "episode").filter { it == "all" || (counts[it] ?: 0) > 0 }) { k ->
                        KindChip(
                            stringResource(when (k) { "all" -> R.string.search_all; "movie" -> R.string.search_movies; "series" -> R.string.search_shows; else -> R.string.search_episodes }),
                            counts[k] ?: 0, kind == k,
                        ) { kind = k }
                    }
                }
            }
            best?.let { b -> fullLine("best") { BestResult(b, libs.firstOrNull { it.id == b.libraryId }?.name ?: "") } }
            for ((libId, items) in groups) {
                fullLine("h-$libId") { GroupTitle(libs.firstOrNull { it.id == libId }?.name ?: "", pluralRes(R.plurals.titles, items.size)) }
                val visible = if (libId in open) items else items.take(limit)
                items(visible, key = { "$libId-${it.id}" }) { item ->
                    PosterCard(item, width = null, meta = if (item.kind == "episode") null else "", modifier = Modifier.fillMaxWidth()) { nav.item(item.id) }
                }
                if (libId !in open && items.size > limit) {
                    fullLine("all-$libId") { SeeAll(stringResource(R.string.search_see_all, items.size)) { open.add(libId) } }
                }
            }
        }
    }
}

@Composable
private fun GroupTitle(title: String, sub: String?) {
    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.Bottom) {
        Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = Color.White)
        if (sub != null) {
            Spacer(Modifier.width(12.dp))
            Text(sub, style = MaterialTheme.typography.bodyMedium, color = tokens.inkMuted)
        }
    }
}

/** Filtro per tipo (`.search-page__types`): quello scelto con la sfumatura, il numero in una pillola. */
@Composable
private fun KindChip(label: String, count: Int, active: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.focusRing(interaction, shape, grow = false).clip(shape)
            .then(if (active) Modifier.background(tokens.selected) else Modifier.background(tokens.glassFill))
            .clickable(interactionSource = interaction, indication = androidx.compose.material3.ripple(), onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = if (active) Color.White else tokens.inkMuted)
        Spacer(Modifier.width(6.dp))
        Text(
            "$count", style = MaterialTheme.typography.labelMedium, color = if (active) Color.White else tokens.inkMuted,
            modifier = Modifier.clip(RoundedCornerShape(7.dp)).background(Color.White.copy(alpha = 0.12f)).padding(horizontal = 6.dp),
        )
    }
}

/** Miglior risultato compatto (`.search-best` sotto i 600 px): locandina piccola, titolo e pulsanti. */
@Composable
private fun BestResult(item: Item, libraryName: String) {
    val nav = LocalNav.current
    val shape = RoundedCornerShape(20.dp)
    val title = if (item.kind == "episode") item.seriesTitle ?: item.title else item.title
    val meta = listOfNotNull(
        item.communityRating?.let { "★ ${Fmt.rating(it)}" },
        item.year?.toString(),
        if (item.kind == "movie") item.runtimeMs?.let { Fmt.duration(it) } else null,
        stringResource(when (item.kind) { "movie" -> R.string.kind_movie_short; "series" -> R.string.kind_series_short; else -> R.string.search_episodes }),
    )
    Row(
        Modifier.fillMaxWidth().clip(shape).background(tokens.glassFill).border(1.dp, tokens.glassEdge, shape).padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.width(84.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(12.dp))
                .background(parseColor(item.images.posterColor) ?: tokens.placeholder).clickable { nav.item(item.id) },
        ) {
            item.images.poster?.let { AsyncImage(Api.image(it, 240), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            GlassPill(stringResource(R.string.search_best) + if (libraryName.isNotEmpty()) " · $libraryName" else "")
            Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(meta.joinToString("  "), style = MaterialTheme.typography.bodySmall, color = tokens.inkMuted, maxLines = 1)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (item.isPlayable && item.available) PrimaryButton(stringResource(R.string.search_watch), Icons.Filled.PlayArrow) { nav.play(item.id) }
                SecondaryButton(stringResource(R.string.hero_details), Icons.Outlined.Info) { nav.item(item.id) }
            }
        }
    }
}

@Composable
private fun SeeAll(label: String, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val shape = RoundedCornerShape(14.dp)
    Box(
        Modifier.fillMaxWidth().height(44.dp).focusRing(interaction, shape, grow = false).clip(shape)
            .background(tokens.glassFill).border(1.dp, tokens.glassEdge, shape)
            .clickable(interactionSource = interaction, indication = androidx.compose.material3.ripple(), onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = Color.White)
    }
}
