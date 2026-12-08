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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.platea.R
import app.platea.data.Api
import app.platea.data.GenreList
import app.platea.data.ItemPage
import app.platea.data.StreamingDetail
import app.platea.data.StreamingList
import app.platea.data.StreamingService
import app.platea.data.StreamingTile
import app.platea.ui.LocalNav
import app.platea.ui.components.EmptyBox
import app.platea.ui.components.LocalIsTv
import app.platea.ui.components.LocalWidthDp
import app.platea.ui.components.PosterRow
import app.platea.ui.components.ResContent
import app.platea.ui.components.SectionHeader
import app.platea.ui.components.bleed
import app.platea.ui.components.focusRing
import app.platea.ui.components.pagePadding
import app.platea.ui.components.parseColor
import app.platea.ui.components.rememberLoad
import app.platea.ui.theme.tokens
import coil.compose.AsyncImage

/*
 * Fork: servizi streaming, copia di WebApp/src/pages/Streaming.tsx (e streaming.css). Vetrina dei servizi, fila
 * "I tuoi servizi" in Home, pagina del servizio con titoli in evidenza e schede Tutto / Film / Serie TV.
 */

/** Telefono: come il web sotto i 700 px (riquadri a due colonne, più piccoli). */
@Composable
private fun small() = !LocalIsTv.current && LocalWidthDp.current < 600

/** `linear-gradient(135deg, --svc, --svc-dark 75%)`. */
private fun svcBrush(s: StreamingService) = Brush.linearGradient(
    0f to (parseColor(s.color) ?: Color(0xFF334155)),
    0.75f to (parseColor(s.colorDark) ?: Color(0xFF0F172A)),
)

@Composable
private fun SvcLogo(s: StreamingService, size: Dp, radius: Dp = 12.dp) {
    val shape = RoundedCornerShape(radius)
    val url = s.logoUrl
    if (url != null) {
        AsyncImage(Api.url(url), null, contentScale = ContentScale.Crop, modifier = Modifier.size(size).shadow(6.dp, shape).clip(shape))
    } else {
        Box(Modifier.size(size).clip(shape).background(Color(0x66000000)), contentAlignment = Alignment.Center) {
            Text(s.name.take(1), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = (size.value * 0.42f).sp)
        }
    }
}

/** Riquadro del servizio (`.svc-tile`): colore del servizio, logo e nome, conteggio, ventaglio di locandine. */
@Composable
private fun Tile(t: StreamingTile, onClick: () -> Unit) {
    val small = small()
    val s = t.service
    val shape = RoundedCornerShape(18.dp)
    val interaction = remember { MutableInteractionSource() }
    Box(
        Modifier.fillMaxWidth().heightIn(min = if (small) 110.dp else 128.dp)
            .focusRing(interaction, shape)
            .clip(shape).background(svcBrush(s)).border(1.dp, Color.White.copy(alpha = 0.12f), shape)
            .clickable(interaction, indication = null, onClick = onClick),
    ) {
        // Ventaglio: in basso a destra, inclinato e tenue (più tenue sul telefono, così il conteggio resta leggibile).
        Row(Modifier.align(Alignment.BottomEnd).offset(x = 8.dp, y = if (small) 26.dp else 14.dp).alpha(if (small) 0.3f else 0.5f)) {
            val (w, h, overlap) = if (small) Triple(36.dp, 54.dp, 14.dp) else Triple(46.dp, 69.dp, 16.dp)
            val posters = t.posters.mapNotNull { it.images.poster }.take(5)
            // Sovrapposte (`margin-left: -16px`): l'offset non cambia l'ingombro, quindi si spostano verso l'ultima.
            posters.forEachIndexed { i, poster ->
                AsyncImage(
                    Api.image(poster, 120), null, contentScale = ContentScale.Crop,
                    modifier = Modifier.offset(x = overlap * (posters.size - 1 - i)).width(w).height(h).rotate(8f).clip(RoundedCornerShape(7.dp)),
                )
            }
        }
        Column(Modifier.padding(if (small) 14.dp else 18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SvcLogo(s, if (small) 38.dp else 46.dp)
                Spacer(Modifier.width(12.dp))
                Text(s.name, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = if (small) 15.sp else 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Spacer(Modifier.height(14.dp))
            Text(
                stringResource(R.string.streaming_count, t.movies, t.shows),
                color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp,
                style = MaterialTheme.typography.bodySmall.copy(shadow = Shadow(Color(0xCC000000), blurRadius = 6f)),
            )
        }
    }
}

@Composable
private fun Credit() {
    Text(
        stringResource(R.string.streaming_credit), style = MaterialTheme.typography.bodySmall, color = tokens.inkSubtle,
        modifier = Modifier.padding(horizontal = pagePadding(), vertical = 24.dp),
    )
}

/** `/streaming`: i servizi con titoli nelle librerie dell'utente. */
@Composable
fun StreamingScreen() {
    val nav = LocalNav.current
    val data = rememberLoad("streaming") { Api.get<StreamingList>("/api/v1/streaming") }
    val small = small()
    ResContent(data) { list ->
        LazyVerticalGrid(
            columns = if (small) GridCells.Fixed(2) else GridCells.Adaptive(if (LocalIsTv.current) 260.dp else 230.dp),
            contentPadding = PaddingValues(start = pagePadding(), end = pagePadding(), bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(if (small) 12.dp else 16.dp),
            verticalArrangement = Arrangement.spacedBy(if (small) 12.dp else 16.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            fullLine("title") { PageTitle(stringResource(R.string.nav_streaming), stringResource(R.string.streaming_subtitle), inset = false) }
            if (list.services.isEmpty()) fullLine("empty") { EmptyBox(stringResource(R.string.streaming_empty)) }
            items(list.services, key = { it.id }) { t -> Tile(t) { nav.streaming(t.id) } }
            fullLine("credit") { Box(Modifier.bleed(pagePadding())) { Credit() } }
        }
    }
}

/** Fila della Home (`ServicesRow`): loghi dei servizi sul loro colore. Niente se l'amministratore l'ha spenta. */
@Composable
fun ServicesRow() {
    val nav = LocalNav.current
    val list = rememberLoad("streaming") { runCatching { Api.get<StreamingList>("/api/v1/streaming") }.getOrNull() }.data ?: return
    if (!list.showHome || list.services.isEmpty()) return
    val small = small()
    SectionHeader(stringResource(R.string.streaming_your_services), stringResource(R.string.all)) { nav.tab("streaming") }
    LazyRow(
        contentPadding = PaddingValues(horizontal = pagePadding(), vertical = if (LocalIsTv.current) 10.dp else 0.dp),
        horizontalArrangement = Arrangement.spacedBy(if (LocalIsTv.current) 24.dp else 12.dp),
    ) {
        items(list.services, key = { it.id }) { t ->
            val shape = RoundedCornerShape(18.dp)
            val interaction = remember { MutableInteractionSource() }
            Column(
                Modifier.width(if (small) 130.dp else 170.dp).heightIn(min = if (small) 84.dp else 96.dp)
                    .focusRing(interaction, shape)
                    .clip(shape).background(svcBrush(t.service)).border(1.dp, Color.White.copy(alpha = 0.12f), shape)
                    .clickable(interaction, indication = null) { nav.streaming(t.id) }
                    .padding(14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                SvcLogo(t.service, if (small) 46.dp else 54.dp)
                Spacer(Modifier.height(8.dp))
                Text(t.name, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, textAlign = TextAlign.Center, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** Fila del servizio (`ServiceRow` del web): 20 titoli e "Vedi tutti" che apre la scheda corrispondente. */
@Composable
private fun ServiceRow(id: Long, title: String, kind: String?, sort: String, onSeeAll: () -> Unit) {
    val nav = LocalNav.current
    val q = "service=$id&sort=$sort&order=desc&limit=20" + (kind?.let { "&kind=$it" } ?: "")
    val items = rememberLoad("service-row", q) { Api.get<ItemPage>("/api/v1/items?$q").items }.data ?: return
    if (items.isEmpty()) return
    SectionHeader(title, stringResource(R.string.streaming_see_all), onSeeAll)
    PosterRow(items, meta = "") { nav.item(it.id) }
}

/** Testa della pagina del servizio: "Tutti i servizi", titoli in evidenza col chip del servizio (o il nome). */
@Composable
private fun ServiceHead(d: StreamingDetail, focus: Boolean) {
    val nav = LocalNav.current
    val s = d.service
    if (d.featured.isNotEmpty()) {
        Box {
            // Sulla TV il focus va su Riproduci solo all'arrivo (scheda Tutto), non quando si cambia scheda.
            // Sulla TV un titolo solo, come in Home: il carosello che scorre da solo toglierebbe il focus.
            HeroCarousel(d.featured.take(if (LocalIsTv.current) 1 else 5).map { it to false }, bar = false, focus = focus)
            Row(
                Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(start = pagePadding(), top = 12.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                BackPill { nav.back() }
                Row(
                    Modifier.clip(RoundedCornerShape(999.dp)).background(Color(0xA0000000)).border(1.dp, Color.White.copy(alpha = 0.15f), RoundedCornerShape(999.dp))
                        .padding(start = 6.dp, end = 12.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SvcLogo(s, 30.dp, 8.dp)
                    Spacer(Modifier.width(10.dp))
                    Text(stringResource(R.string.streaming_on, s.name), color = Color.White, fontSize = if (small()) 13.sp else 14.sp, maxLines = 1)
                }
            }
        }
    } else {
        Column(Modifier.windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = pagePadding()).padding(top = 12.dp)) {
            BackPill { nav.back() }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                SvcLogo(s, 36.dp, 10.dp)
                Spacer(Modifier.width(12.dp))
                Text(s.name, style = MaterialTheme.typography.headlineMedium, color = tokens.ink)
            }
        }
    }
}

/** `.svc-back`: freccia e "Tutti i servizi", in vetro scuro perché sta sopra l'immagine. */
@Composable
private fun BackPill(onClick: () -> Unit) {
    val shape = RoundedCornerShape(999.dp)
    val interaction = remember { MutableInteractionSource() }
    Row(
        Modifier.focusRing(interaction, shape).clip(shape).background(Color(0xA0000000)).border(1.dp, Color.White.copy(alpha = 0.15f), shape)
            .clickable(interaction, indication = null, onClick = onClick).padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = Color.White, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(stringResource(R.string.streaming_back), color = Color.White, fontSize = 14.sp)
    }
}

/** Schede Tutto / Film / Serie TV (`.svc-tabs`). */
@Composable
private fun Tabs(tab: String, keepFocus: Boolean, onTab: (String) -> Unit) {
    // Cambiando scheda la pagina si ricostruisce: sulla TV il focus resta sulla scheda scelta (non torna al menu).
    val selected = remember { androidx.compose.ui.focus.FocusRequester() }
    val tv = LocalIsTv.current
    androidx.compose.runtime.LaunchedEffect(Unit) { if (tv && keepFocus) runCatching { selected.requestFocus() } }
    val tabs = listOf("" to R.string.streaming_all, "movie" to R.string.streaming_movies, "series" to R.string.streaming_shows)
    Row(Modifier.padding(horizontal = pagePadding()).padding(top = 20.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        tabs.forEach { (k, label) ->
            val on = tab == k
            val shape = RoundedCornerShape(999.dp)
            val interaction = remember { MutableInteractionSource() }
            Box(
                Modifier.heightIn(min = 40.dp).then(if (on) Modifier.focusRequester(selected) else Modifier).focusRing(interaction, shape).clip(shape)
                    .then(if (on) Modifier.background(tokens.selected) else Modifier.background(tokens.glassFill))
                    .border(1.dp, if (on) Color.Transparent else tokens.line, shape)
                    .clickable(interaction, indication = null) { onTab(k) }
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(stringResource(label), color = if (on) Color.White else tokens.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

/** `/streaming/:id`: titoli in evidenza, schede Tutto / Film / Serie TV. */
@Composable
fun StreamingServiceScreen(id: Long) {
    val detail = rememberLoad("streaming", id) { Api.get<StreamingDetail>("/api/v1/streaming/$id") }
    var tab by rememberSaveable(id) { mutableStateOf("") }
    var genre by rememberSaveable(id) { mutableStateOf("") }
    var switched by rememberSaveable(id) { mutableStateOf(false) }
    ResContent(detail) { d ->
        val s = d.service
        if (tab == "") {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 40.dp)) {
                item("head") { ServiceHead(d, focus = !switched) }
                item("tabs") { Tabs(tab, keepFocus = switched) { tab = it; genre = ""; switched = true } }
                item("movies") { ServiceRow(id, stringResource(R.string.streaming_movies_on, s.name), "movie", "rating") { tab = "movie"; switched = true } }
                item("shows") { ServiceRow(id, stringResource(R.string.streaming_shows_on, s.name), "series", "rating") { tab = "series"; switched = true } }
                item("recent") { ServiceRow(id, stringResource(R.string.streaming_recent), null, "added") { tab = "added"; switched = true } }
                item("credit") { Credit() }
            }
        } else {
            val genres = rememberLoad("genres", "all") { Api.get<GenreList>("/api/v1/genres").items }.data ?: emptyList()
            val all = stringResource(R.string.filter_all)
            val q = buildList {
                // "added" = Vedi tutti degli aggiunti di recente: film e serie insieme, dal più nuovo.
                add("service=$id"); if (tab == "added") add("sort=added") else { add("kind=$tab"); add("sort=rating") }
                add("order=desc"); add("limit=60")
                if (genre.isNotEmpty()) add("genre=${Api.enc(genre)}")
            }.joinToString("&")
            PagedGrid(
                url = "/api/v1/items?$q",
                empty = stringResource(R.string.library_empty),
                header = {
                    fullLine("head") { Box(Modifier.bleed(pagePadding())) { ServiceHead(d, focus = false) } }
                    fullLine("tabs") { Box(Modifier.bleed(pagePadding())) { Tabs(tab, keepFocus = switched) { tab = it; genre = ""; switched = true } } }
                    if (genres.isNotEmpty()) fullLine("genre") {
                        Box(Modifier.padding(bottom = 8.dp)) {
                            Dropdown(stringResource(R.string.genre), genre, listOf("" to all) + genres.map { it.name to it.name }, highlight = genre.isNotEmpty()) { genre = it }
                        }
                    }
                },
            )
        }
    }
}
