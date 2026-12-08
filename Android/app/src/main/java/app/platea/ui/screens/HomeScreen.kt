package app.platea.ui.screens

import android.widget.Toast
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsDraggedAsState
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import app.platea.R
import app.platea.data.Api
import app.platea.data.Home
import app.platea.data.Item
import app.platea.data.ItemDetail
import app.platea.data.Session
import app.platea.data.Trending
import app.platea.ui.LocalNav
import app.platea.ui.components.ButtonShape
import app.platea.ui.components.EmptyBox
import app.platea.ui.components.LocalIsTv
import app.platea.ui.components.LocalWidthDp
import app.platea.ui.components.Mark
import app.platea.ui.components.PosterCard
import app.platea.ui.components.PosterRow
import app.platea.ui.components.PrimaryButton
import app.platea.ui.components.ResContent
import app.platea.ui.components.SecondaryButton
import app.platea.ui.components.SectionHeader
import app.platea.ui.components.pagePadding
import app.platea.ui.components.parseColor
import app.platea.ui.components.rememberLoad
import app.platea.ui.theme.Geist
import app.platea.ui.theme.tokens
import app.platea.util.Fmt
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Telefono: come la web UI sotto i 480 px (hero a metà schermo, barra e ricerca sopra l'immagine). */
@Composable
private fun phone() = !LocalIsTv.current && LocalWidthDp.current < 600

@Composable
fun HomeScreen() {
    val home = rememberLoad("home") { Api.get<Home>("/api/v1/home") }
    // Solo nel fork: un server originale risponde 404 e si ripiega sulle "Novità più votate", come sul web.
    val trending = rememberLoad("trending") { runCatching { Api.get<Trending>("/api/v1/home/trending") }.getOrNull() }.data
    val nav = LocalNav.current
    val me = Session.me
    val tv = LocalIsTv.current
    val phone = phone()
    ResContent(home) { data ->
        val nothing = data.resume.isEmpty() && data.nextUp.isEmpty() && data.recent.all { it.items.isEmpty() }
        if (nothing) {
            Column(Modifier.windowInsetsPadding(WindowInsets.statusBars)) {
                if (phone) TopBar()
                EmptyBox(stringResource(if (me?.isAdmin == true) R.string.home_empty_admin else R.string.home_empty), Modifier.padding(top = 64.dp))
            }
            return@ResContent
        }
        val order = me?.preferences?.homeSections ?: listOf("resume", "next_up", "recent")
        val featured = pickFeatured(if ("resume" in order) data.resume else emptyList(), data.recent.flatMap { it.items }, if (tv) 1 else 5)
        val resumeRow = data.resume.filter { r -> featured.none { it.second && it.first.id == r.id } }
        val trendMovies = trending?.movies?.take(10) ?: emptyList()
        val trendShows = trending?.shows?.take(10) ?: emptyList()
        val tops: List<Pair<Int, List<Item>>> = (if (trendMovies.size + trendShows.size > 0) {
            listOf(R.string.home_trending_movies to trendMovies, R.string.home_trending_shows to trendShows)
        } else {
            val best = topRated(data.recent.flatMap { it.items })
            listOf(R.string.home_top_rated to if (best.size >= 5) best else emptyList())
        }).filter { it.second.isNotEmpty() }
        // Le classifiche seguono "Continua a guardare" (o aprono la pagina se l'utente ha tolto quella sezione).
        val shown = homeOrder(order)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 40.dp)) {
            if (featured.isNotEmpty()) {
                item("hero") { HeroCarousel(featured) }
            } else {
                item("top") {
                    Column(Modifier.windowInsetsPadding(WindowInsets.statusBars)) {
                        if (phone) { TopBar(); QuickSearch() } else Spacer(Modifier.height(8.dp))
                    }
                }
            }
            for (section in shown) {
                when (section) {
                    "resume" -> if (resumeRow.isNotEmpty()) {
                        item("resume") {
                            SectionHeader(stringResource(R.string.home_resume))
                            PosterRow(resumeRow, wide = true, glass = true) { nav.play(it.id) }
                        }
                    }
                    "top" -> tops.forEach { (title, items) ->
                        item("top-$title") {
                            SectionHeader(stringResource(title))
                            TopRow(items) { nav.item(it.id) }
                        }
                    }
                    // Fork: fila dei servizi streaming.
                    "services" -> item("services") { ServicesRow() }
                    "next_up" -> if (data.nextUp.isNotEmpty()) {
                        item("next_up") {
                            SectionHeader(stringResource(R.string.home_next_up))
                            PosterRow(data.nextUp, wide = true, glass = true) { nav.item(it.id) }
                        }
                    }
                    "recent" -> data.recent.filter { it.items.isNotEmpty() }.forEach { r ->
                        item("recent-${r.libraryId}") {
                            SectionHeader(stringResource(R.string.home_recent_in, r.libraryName), stringResource(R.string.all)) { nav.library(r.libraryId) }
                            // Serie: una locandina per serie invece dei singoli episodi; solo il titolo, come sul web.
                            PosterRow(if (r.kind == "shows") seriesCards(r.items) else r.items, radius = 18.dp, meta = "") { nav.item(it.id) }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Sezioni in ordine con "top" (Di tendenza) dopo "Continua a guardare", o dopo la fila dei servizi se la segue
 * (`homeOrder` di WebApp/src/lib/homeOrder.ts).
 */
fun homeOrder(order: List<String>): List<String> {
    val r = order.indexOf("resume")
    val s = order.indexOf("services")
    val after = if (s >= 0 && s == r + 1) s else r
    return if (after >= 0) order.take(after + 1) + "top" + order.drop(after + 1) else listOf("top") + order
}

/**
 * "In scena": prima ciò che si stava guardando, poi titoli appena arrivati con uno sfondo. L'ordine dei nuovi cambia
 * ogni giorno ma resta stabile durante la giornata. Il secondo valore dice se è una ripresa.
 */
fun pickFeatured(resume: List<Item>, recent: List<Item>, max: Int = 5): List<Pair<Item, Boolean>> {
    val out = mutableListOf<Pair<Item, Boolean>>()
    resume.firstOrNull { it.images.backdrop != null }?.let { out += it to true }
    val pool = recent.filter { it.images.backdrop != null && (it.kind == "movie" || it.kind == "series") }.distinctBy { it.id }
    if (pool.isNotEmpty()) {
        val day = (System.currentTimeMillis() / 86_400_000L).toInt()
        val start = day % pool.size
        for (i in pool.indices) {
            if (out.size >= max) break
            val it = pool[(start + i) % pool.size]
            if (out.none { o -> o.first.id == it.id }) out += it to false
        }
    }
    return out.take(max)
}

/** Novità più votate (`topRated` di WebApp/src/lib/featured.ts): film e serie con voto, un titolo una volta sola. */
fun topRated(items: List<Item>, limit: Int = 10): List<Item> =
    items.filter { (it.kind == "movie" || it.kind == "series") && it.communityRating != null }
        .distinctBy { "${it.title.lowercase()}|${it.year}" }
        .sortedByDescending { it.communityRating }
        .take(limit)

/** Episodi aggiunti di recente → una scheda per serie (`seriesCards` del web). */
fun seriesCards(episodes: List<Item>): List<Item> =
    episodes.filter { it.seriesId != null }.distinctBy { it.seriesId }.map { e ->
        e.copy(
            id = e.seriesId!!, kind = "series", title = e.seriesTitle ?: e.title, parentId = null, seriesId = null, seriesTitle = null,
            indexNumber = null, parentIndexNumber = null, overview = null, runtimeMs = null, childCount = null,
            images = e.images.copy(still = null), userData = app.platea.data.UserData(),
        )
    }

/** Barra in alto del telefono (`.topbar` del web): marchio del server a sinistra, avatar a destra. */
@Composable
private fun TopBar() {
    val nav = LocalNav.current
    val me = Session.me
    val info = Session.info
    Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Mark(30.dp)
        if (info?.logo == null) {
            Spacer(Modifier.width(10.dp))
            Text(info?.appName ?: "Platea", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = Color.White)
        }
        Spacer(Modifier.weight(1f))
        Box(
            Modifier.size(32.dp).clip(CircleShape).background(tokens.action).clickable { nav.tab("account") },
            contentAlignment = Alignment.Center,
        ) {
            val avatar = me?.avatar
            if (avatar != null) {
                AsyncImage(Api.url(avatar), null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            } else {
                Text(me?.username?.take(1)?.uppercase() ?: "", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            }
        }
    }
}

/** Ricerca rapida in vetro sopra l'immagine (`.quick-search`): porta alla sezione Cerca. */
@Composable
private fun QuickSearch() {
    val nav = LocalNav.current
    val shape = RoundedCornerShape(16.dp)
    Row(
        Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(48.dp).clip(shape)
            .background(tokens.glass.copy(alpha = 0.42f)).border(1.dp, tokens.glassEdge, shape)
            .clickable { nav.tab("search") }.padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.Search, null, tint = tokens.inkMuted, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(12.dp))
        Text(stringResource(R.string.home_search), style = MaterialTheme.typography.bodyMedium, color = tokens.inkMuted)
    }
}

/** Classifica numerata (`.home-top`): numeri giganti a contorno; sul telefono 3 titoli per schermata. */
@Composable
private fun TopRow(items: List<Item>, onClick: (Item) -> Unit) {
    val phone = phone()
    val big = LocalIsTv.current || LocalWidthDp.current >= 840
    val numSize = if (phone) 72.sp else 96.sp
    val overlap = if (phone) 22.dp else 14.dp
    val posterW = when { phone -> 96.dp; big -> 150.dp; else -> 112.dp }
    val stroke = with(LocalDensity.current) { 2.dp.toPx() }
    val accent = tokens.blueText.copy(alpha = 0.67f)
    LazyRow(contentPadding = PaddingValues(horizontal = pagePadding()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        itemsIndexed(items, key = { _, it -> it.id }) { n, item ->
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    "${n + 1}",
                    style = TextStyle(fontFamily = Geist, fontWeight = FontWeight.ExtraBold, fontSize = numSize, lineHeight = numSize, letterSpacing = (-0.08).em, drawStyle = Stroke(stroke)),
                    color = accent,
                    modifier = Modifier.zIndex(if (phone) 1f else 0f).padding(bottom = if (phone) 40.dp else 32.dp)
                        // Il numero si sovrappone alla locandina: occupa meno spazio di quanto disegna.
                        .layout { m, c ->
                            val p = m.measure(c)
                            val w = (p.width - overlap.roundToPx()).coerceAtLeast(0)
                            layout(w, p.height) { p.place(0, 0) }
                        },
                )
                PosterCard(item, width = posterW, meta = "", radius = 18.dp) { onClick(item) }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun HeroCarousel(items: List<Pair<Item, Boolean>>, bar: Boolean = true, focus: Boolean = true) {
    val tv = LocalIsTv.current
    val wide = LocalWidthDp.current >= 600
    val screenH = LocalConfiguration.current.screenHeightDp
    // Telefono: `--stage-h: clamp(360px, 50vh, 460px)` più barra e ricerca sopra l'immagine.
    val height = when {
        tv -> 440.dp
        wide -> (screenH * 0.62f).dp.coerceIn(420.dp, 620.dp)
        else -> (screenH * 0.5f).dp.coerceIn(360.dp, 460.dp) + if (bar) 104.dp else 0.dp
    }
    val phone = phone() && bar
    Box(Modifier.fillMaxWidth()) {
        if (items.size == 1) {
            Hero(items[0].first, items[0].second, Modifier.fillMaxWidth().height(height), focus, dots = {})
        } else {
            val pager = rememberPagerState { items.size }
            // Avanza da solo, ma mai mentre la si sta scorrendo a mano.
            val dragged by pager.interactionSource.collectIsDraggedAsState()
            LaunchedEffect(pager, dragged) {
                if (dragged) return@LaunchedEffect
                while (true) {
                    delay(8000)
                    pager.animateScrollToPage((pager.currentPage + 1) % items.size, animationSpec = tween(600))
                }
            }
            val dots: @Composable () -> Unit = {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    repeat(items.size) { i ->
                        val active = pager.currentPage == i
                        val w by animateDpAsState(if (active) 28.dp else 8.dp, tween(400), label = "dot")
                        Box(Modifier.width(w).height(8.dp).clip(RoundedCornerShape(8.dp)).background(if (active) Color.White else Color.White.copy(alpha = 0.35f)))
                    }
                }
            }
            val noDots: @Composable () -> Unit = {}
            HorizontalPager(pager, Modifier.fillMaxWidth().height(height), key = { items[it].first.id }) { page ->
                Hero(items[page].first, items[page].second, Modifier.fillMaxSize(), focus, dots = if (phone) dots else noDots)
            }
            if (!phone) Box(Modifier.align(Alignment.BottomEnd).padding(end = pagePadding(), bottom = 22.dp)) { dots() }
        }
        if (phone) {
            // Barra e ricerca restano ferme mentre il carosello scorre sotto.
            Column(
                Modifier.fillMaxWidth().background(Brush.verticalGradient(0f to tokens.bg.copy(alpha = 0.7f), 1f to Color.Transparent))
                    .windowInsetsPadding(WindowInsets.statusBars),
            ) {
                TopBar()
                QuickSearch()
            }
        }
    }
}

@Composable
private fun Hero(item: Item, resume: Boolean, modifier: Modifier, focus: Boolean, dots: @Composable () -> Unit) {
    val nav = LocalNav.current
    val tv = LocalIsTv.current
    val wide = LocalWidthDp.current >= 600
    val phone = phone()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val detailId = if (item.kind == "episode" && item.seriesId != null) item.seriesId else item.id
    val loader = rememberLoad("hero", detailId) { Api.get<ItemDetail>("/api/v1/items/$detailId") }
    val detail = loader.data
    val title = if (item.kind == "episode") item.seriesTitle ?: item.title else item.title
    val left = item.runtimeMs?.let { (it - item.userData.positionMs).coerceAtLeast(0) } ?: 0
    val eyebrow = if (resume) {
        listOfNotNull(stringResource(R.string.hero_resume), if (item.kind == "episode") item.episodeCode else null, if (left > 0) stringResource(R.string.hero_left, Fmt.duration(left)) else null)
    } else listOf(stringResource(R.string.hero_added, Fmt.date(item.addedAt)))
    val meta = listOfNotNull(
        (detail?.year ?: item.year)?.toString(),
        if (item.kind == "movie") item.runtimeMs?.let { Fmt.duration(it) } else null,
        detail?.officialRating ?: item.officialRating,
    ) + (detail?.genres ?: emptyList()).take(3)
    val rating = detail?.communityRating ?: item.communityRating
    val badges = detail?.files?.firstOrNull()?.let { techTags(it).take(3) } ?: emptyList()
    val overview = if (item.kind == "episode") item.overview else detail?.overview ?: item.overview
    val saved = detail?.userData?.favorite ?: false
    var saving by remember { mutableStateOf(false) }
    val playFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (tv && focus) runCatching { playFocus.requestFocus() } }
    val bg = tokens.bg

    Box(modifier.clipToBounds()) {
        Box(Modifier.matchParentSize().background(parseColor(item.images.posterColor)?.copy(alpha = 0.35f) ?: tokens.placeholder))
        AsyncImage(
            model = Api.image(item.images.backdrop, if (wide || tv) 1920 else 1280),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            alignment = if (wide || tv) Alignment.TopEnd else Alignment.TopCenter,
            modifier = Modifier.matchParentSize(),
        )
        // Veli di `.stage__backdrops::after`: sul telefono solo dal basso, su schermi larghi anche da sinistra.
        if (wide || tv) {
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(0f to bg.copy(alpha = 0.7f), 0.18f to Color.Transparent, 0.6f to bg.copy(alpha = 0.25f), 0.86f to bg.copy(alpha = 0.82f), 1f to bg)))
            Box(Modifier.matchParentSize().background(Brush.horizontalGradient(0f to bg, 0.22f to bg.copy(alpha = 0.88f), 0.42f to bg.copy(alpha = 0.54f), 0.66f to Color.Transparent)))
        } else {
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(0f to bg.copy(alpha = 0.25f), 0.45f to bg.copy(alpha = 0.4f), 0.74f to bg.copy(alpha = 0.9f), 1f to bg)))
        }
        Column(
            Modifier.align(Alignment.BottomStart).padding(horizontal = pagePadding()).padding(bottom = if (tv) 24.dp else if (phone) 12.dp else 44.dp).widthIn(max = 560.dp),
        ) {
            // Pillola in vetro con il punto "luce" della palette.
            Row(
                Modifier.clip(RoundedCornerShape(999.dp)).background(Color(0x750C1A32)).border(1.dp, tokens.glassEdge, RoundedCornerShape(999.dp))
                    .padding(start = 9.dp, end = 13.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(8.dp).clip(CircleShape).background(tokens.luce))
                Spacer(Modifier.width(8.dp))
                Text(eyebrow.joinToString(" · "), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = Color(0xFFE9F1FB), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Spacer(Modifier.height(if (phone) 14.dp else 18.dp))
            val logo = detail?.images?.logo
            if (logo != null) {
                AsyncImage(model = Api.image(logo, 600), contentDescription = title, modifier = Modifier.heightIn(max = if (wide || tv) 120.dp else 76.dp).widthIn(max = if (phone) 300.dp else 440.dp), contentScale = ContentScale.Fit, alignment = Alignment.BottomStart)
            } else {
                Text(
                    title, style = if (wide || tv) MaterialTheme.typography.displayMedium else MaterialTheme.typography.displaySmall,
                    fontWeight = FontWeight.ExtraBold, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.height(14.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                if (meta.isNotEmpty()) Text(meta.joinToString("  "), style = MaterialTheme.typography.bodySmall, color = Color(0xFFC9D6E6), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                rating?.let { Text("★ ${Fmt.rating(it)}", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = Color(0xFFFFD166), maxLines = 1) }
                badges.forEach { b ->
                    Text(
                        b, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = Color.White, maxLines = 1,
                        modifier = Modifier.border(1.dp, Color.White.copy(alpha = 0.38f), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }
            if (!phone && !overview.isNullOrBlank()) {
                Spacer(Modifier.height(14.dp))
                Text(overview, style = MaterialTheme.typography.bodyLarge, color = Color(0xFFDAE4F1), maxLines = if (wide || tv) 3 else 2, overflow = TextOverflow.Ellipsis)
            }
            Spacer(Modifier.height(if (phone) 14.dp else 24.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(if (phone) 8.dp else 12.dp)) {
                val fill = if (phone) Modifier.weight(1f) else Modifier
                PrimaryButton(stringResource(if (resume) R.string.hero_resume_action else R.string.play), Icons.Filled.PlayArrow, modifier = fill.focusRequester(playFocus), large = true) {
                    nav.play(item.id)
                }
                SecondaryButton(stringResource(if (saved) R.string.hero_saved else R.string.hero_my_list), if (saved) Icons.Filled.Check else Icons.Filled.Add, enabled = !saving && detail != null, modifier = fill, large = true) {
                    saving = true
                    scope.launch {
                        runCatching {
                            if (saved) Api.delete("/api/v1/items/$detailId/favorite") else Api.postUnit("/api/v1/items/$detailId/favorite")
                        }.onFailure { Toast.makeText(context, Api.message(it, context.getString(R.string.error_network)), Toast.LENGTH_SHORT).show() }
                        saving = false
                        loader.reload()
                        Session.bumpCatalog()
                    }
                }
                // Dettagli: quadrato in vetro con la sola icona (`.stage__info`).
                val interaction = remember { MutableInteractionSource() }
                Box(
                    Modifier.size(48.dp).clip(ButtonShape).background(tokens.glassFill).border(1.dp, tokens.glassEdge, ButtonShape)
                        .clickable(interactionSource = interaction, indication = androidx.compose.material3.ripple()) { nav.item(detailId) },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Outlined.Info, stringResource(R.string.hero_details), tint = Color.White, modifier = Modifier.size(20.dp))
                }
            }
            if (resume && item.runtimeMs != null && item.runtimeMs > 0) {
                Spacer(Modifier.height(16.dp))
                Box(Modifier.widthIn(max = 260.dp).fillMaxWidth().height(5.dp).clip(RoundedCornerShape(5.dp)).background(Color.White.copy(alpha = 0.22f))) {
                    Box(Modifier.fillMaxWidth(item.progress).height(5.dp).clip(RoundedCornerShape(5.dp)).background(tokens.progress))
                }
            }
            if (phone) {
                Spacer(Modifier.height(16.dp))
                dots()
            }
        }
    }
}
