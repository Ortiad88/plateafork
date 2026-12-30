package app.platea.ui

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.border
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.material.icons.outlined.Movie
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import app.platea.ui.components.focusRing
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.Alignment
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.size
import androidx.compose.ui.unit.sp
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistPlay
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Theaters
import androidx.compose.material.icons.outlined.Theaters
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.ui.draw.drawBehind
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.automirrored.outlined.PlaylistPlay
import androidx.compose.ui.geometry.Offset
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import app.platea.PlateaApp
import app.platea.R
import app.platea.data.Api
import app.platea.data.Session
import app.platea.data.SessionState
import app.platea.player.PlayerActivity
import app.platea.ui.components.LocalIsTv
import app.platea.ui.components.LocalWidthDp
import app.platea.ui.components.Mark
import app.platea.ui.screens.AboutScreen
import app.platea.ui.screens.AccountScreen
import app.platea.ui.screens.BrowseScreen
import app.platea.ui.screens.ConnectScreen
import app.platea.ui.screens.HomeScreen
import app.platea.ui.screens.ItemScreen
import app.platea.ui.screens.LibrariesScreen
import app.platea.ui.screens.LibraryScreen
import app.platea.ui.screens.LoadingScreen
import app.platea.ui.screens.LoginScreen
import app.platea.ui.screens.PersonScreen
import app.platea.ui.screens.PlaylistScreen
import app.platea.ui.screens.PlaylistsScreen
import app.platea.ui.screens.SearchScreen
import app.platea.ui.screens.UnreachableScreen
import app.platea.ui.theme.PlateaTheme
import app.platea.ui.theme.tokens

/** Navigazione tra le schermate, disponibile ovunque. */
class Nav(private val nav: NavHostController, private val context: Context) {
    fun item(id: String) = nav.navigate("item/$id")
    fun library(id: String) = nav.navigate("library/$id")
    fun person(id: String) = nav.navigate("person/$id")
    fun playlist(id: String) = nav.navigate("playlist/$id")
    fun genre(name: String) = nav.navigate("browse?genre=${Api.enc(name)}")
    fun studio(name: String) = nav.navigate("browse?studio=${Api.enc(name)}")
    fun about() = nav.navigate("about")
    fun tv() = nav.navigate("tv")
    fun streaming(id: Long) = nav.navigate("streaming/$id")
    fun back() { nav.popBackStack() }
    fun tab(route: String) = nav.navigate(route) {
        popUpTo("home") { saveState = true }
        launchSingleTop = true
        restoreState = true
    }

    /** Il player è un'attività a sé: schermo intero, picture-in-picture, orientamento libero. */
    fun play(itemId: String, fileId: String? = null, playlistId: String? = null, index: Int = 0, startOver: Boolean = false) =
        PlayerActivity.start(context, itemId, fileId, playlistId, index, startOver)
}

val LocalNav = staticCompositionLocalOf<Nav> { error("Nav non disponibile") }

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun Root() {
    val context = LocalContext.current
    val state by Session.state.collectAsState()
    val tv = remember { PlateaApp.isTv(context) }
    val theme by Session.theme.collectAsState()
    app.platea.ui.components.TvScale(tv) {
    val width = LocalConfiguration.current.screenWidthDp
    PlateaTheme(theme = theme, forceDark = tv) {
        CompositionLocalProvider(
            LocalIsTv provides tv,
            LocalWidthDp provides width,
            androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides
                if (tv) TvBringIntoView else androidx.compose.foundation.gestures.LocalBringIntoViewSpec.current,
        ) {
            Box(Modifier.fillMaxSize().background(tokens.bg)) {
                when (val s = state) {
                    SessionState.Loading -> LoadingScreen()
                    SessionState.NoServer -> ConnectScreen()
                    is SessionState.Unreachable -> UnreachableScreen(s.server)
                    is SessionState.LoggedOut -> LoginScreen(s.info)
                    is SessionState.LoggedIn -> Main()
                }
            }
        }
    }
    }
}

/**
 * Scorrimento col telecomando. Quello predefinito di Compose sulle TV tiene l'elemento a fuoco su un punto fisso
 * dello schermo e scorre anche quando è già tutto visibile: la parte alta delle schede (sfondo, locandina, titolo)
 * finiva fuori schermo appena il focus andava su Riproduci. Qui si scorre solo quanto serve, con un margine del 10%.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
private val TvBringIntoView = object : androidx.compose.foundation.gestures.BringIntoViewSpec {
    @Suppress("OVERRIDE_DEPRECATION")
    override val scrollAnimationSpec: androidx.compose.animation.core.AnimationSpec<Float> =
        androidx.compose.animation.core.tween(durationMillis = 180, easing = androidx.compose.animation.core.FastOutSlowInEasing)

    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float {
        val margin = containerSize * 0.1f
        return when {
            offset >= 0f && offset + size <= containerSize -> 0f
            size >= containerSize - 2 * margin -> offset - margin
            offset < 0f -> offset - margin
            else -> offset + size - (containerSize - margin)
        }
    }
}

private data class Tab(val route: String, val label: Int, val icon: ImageVector, val outline: ImageVector)

/** Sezioni: icona piena per quella attiva, a contorno per le altre. */
private val TABS = listOf(
    Tab("home", R.string.nav_home, Icons.Filled.Home, Icons.Outlined.Home),
    Tab("search", R.string.nav_search, Icons.Filled.Search, Icons.Outlined.Search),
    Tab("libraries", R.string.nav_libraries, Icons.Filled.VideoLibrary, Icons.Outlined.VideoLibrary),
    Tab("streaming", R.string.nav_streaming, Icons.Filled.Theaters, Icons.Outlined.Theaters),
    Tab("playlists", R.string.nav_playlists, Icons.AutoMirrored.Filled.PlaylistPlay, Icons.AutoMirrored.Outlined.PlaylistPlay),
    Tab("account", R.string.nav_account, Icons.Filled.Person, Icons.Outlined.Person),
)

@Composable
fun Main(start: String = "home") {
    val navController = rememberNavController()
    val context = LocalContext.current
    val nav = remember(navController) { Nav(navController, context) }
    val tv = LocalIsTv.current
    val rail = tv || LocalWidthDp.current >= 600
    val entry by navController.currentBackStackEntryAsState()
    // Nelle pagine interne (scheda, libreria, persona…) resta evidenziata la sezione da cui si è arrivati.
    var current by rememberSaveable { mutableStateOf(start) }
    val route = entry?.destination?.route
    LaunchedEffect(route) {
        if (route != null && TABS.any { it.route == route }) current = route
        // Le librerie sono voci del menu (come sul web): resta evidenziata quella aperta.
        if (route == "library/{id}") entry?.arguments?.getString("id")?.let { current = "library/$it" }
    }

    CompositionLocalProvider(LocalNav provides nav) {
        if (tv) {
            DesktopRail(current, onSelect = { r ->
                if (current == r && route != r) navController.popBackStack(r, false)
                else if (r.startsWith("library/")) nav.library(r.removePrefix("library/")) else nav.tab(r)
                current = r
            }) { Routes(navController, start, Modifier) }
        } else if (rail) {
            Row(Modifier.fillMaxSize()) {
                val railLine = tokens.line
                NavigationRail(
                    containerColor = Color.Transparent,
                    // Il fondo della barra arriva sotto le barre di sistema; solo il contenuto ne rispetta i margini.
                    windowInsets = WindowInsets.systemBars,
                    modifier = Modifier.fillMaxHeight().background(Brush.linearGradient(0f to tokens.side1, 1f to tokens.side2)).drawBehind { drawLine(railLine, Offset(size.width, 0f), Offset(size.width, size.height), 1.dp.toPx()) },
                    header = { Column { Spacer(Modifier.height(12.dp)); Mark(36.dp) } },
                ) {
                    Spacer(Modifier.height(24.dp))
                    TABS.forEach { t ->
                        NavigationRailItem(
                            selected = current == t.route,
                            onClick = { if (current == t.route && route != t.route) navController.popBackStack(t.route, false) else nav.tab(t.route); current = t.route },
                            icon = { Icon(if (current == t.route) t.icon else t.outline, null) },
                            label = { Text(stringResource(t.label), style = androidx.compose.material3.MaterialTheme.typography.labelMedium) },
                            colors = NavigationRailItemDefaults.colors(
                                selectedIconColor = TabActiveIcon, selectedTextColor = Color.White, indicatorColor = tokens.sel2,
                                unselectedIconColor = tokens.inkSubtle, unselectedTextColor = tokens.inkSubtle,
                            ),
                        )
                    }
                }
                Box(Modifier.weight(1f).fillMaxHeight()) {
                    Routes(navController, start, Modifier)
                    StatusBarScrim()
                }
            }
        } else {
            Scaffold(
                containerColor = tokens.bg,
                bottomBar = {
                    TabBar(current) { t -> if (current == t && route != t) navController.popBackStack(t, false) else nav.tab(t); current = t }
                },
            ) { pad ->
                Box(Modifier.fillMaxSize()) {
                    Routes(navController, start, Modifier.padding(bottom = pad.calculateBottomPadding()))
                    StatusBarScrim()
                }
            }
        }
        // Fork: nuova versione dell'app pubblicata sul server.
        UpdatePrompt()
        if (tv) ExitPrompt(atHome = route == "home")
    }
}

/** Larghezza del menu del desktop chiuso (`.rail`: 84 px + 16 di margine). */
private val RailClosed = 84.dp
private val RailOpen = 248.dp

/**
 * Menu laterale della TV, copia del `.rail` del web desktop: colonna in vetro staccata dai bordi, solo icone;
 * quando il telecomando ci entra si allarga a 248 dp e mostra i nomi, col velo scuro sul resto. Sotto le voci
 * principali le librerie del server, ognuna con la sua icona; in fondo l'account.
 */
@Composable
private fun DesktopRail(current: String, onSelect: (String) -> Unit, content: @Composable () -> Unit) {
    val libs = app.platea.ui.components.rememberLoad("libraries") {
        Api.get<app.platea.data.LibraryPage>("/api/v1/libraries").items
    }.data ?: emptyList()
    var open by remember { mutableStateOf(false) }
    val width by androidx.compose.animation.core.animateDpAsState(
        if (open) RailOpen else RailClosed, androidx.compose.animation.core.tween(400), label = "rail",
    )
    val veil by androidx.compose.animation.core.animateFloatAsState(if (open) 1f else 0f, androidx.compose.animation.core.tween(350), label = "veil")
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().padding(start = RailClosed + 16.dp)) { content() }
        if (veil > 0f) Box(Modifier.fillMaxSize().background(Color(0xFF030812).copy(alpha = 0.45f * veil)))
        val shape = androidx.compose.foundation.shape.RoundedCornerShape(30.dp)
        Column(
            Modifier.padding(16.dp).fillMaxHeight().width(width)
                .shadow(if (open) 40.dp else 18.dp, shape)
                .clip(shape)
                .background(Brush.linearGradient(0f to Color(0xFF1B2638), 1f to Color(0xFF111B2B)))
                .border(1.dp, Color.White.copy(alpha = 0.14f), shape)
                .onFocusChanged { open = it.hasFocus }
                .padding(horizontal = 14.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            // Testa: il marchio del server al posto dell'hamburger (sulla TV il menu si apre entrandoci).
            Row(Modifier.height(56.dp).padding(start = 0.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(56.dp), contentAlignment = Alignment.Center) { Mark(40.dp) }
                if (open) Text(
                    (Session.state.collectAsState().value as? SessionState.LoggedIn)?.info?.name ?: "Platea",
                    color = Color.White, maxLines = 1, modifier = Modifier.padding(start = 16.dp),
                    style = androidx.compose.material3.MaterialTheme.typography.titleLarge.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.ExtraBold),
                )
            }
            Spacer(Modifier.height(8.dp))
            Column(
                Modifier.weight(1f).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                RailEntry(Icons.Outlined.Home, stringResource(R.string.nav_home), current == "home", open) { onSelect("home") }
                RailEntry(Icons.Outlined.Search, stringResource(R.string.nav_search), current == "search", open) { onSelect("search") }
                RailEntry(Icons.Outlined.Theaters, stringResource(R.string.nav_streaming), current == "streaming", open) { onSelect("streaming") }
                RailEntry(Icons.AutoMirrored.Outlined.PlaylistPlay, stringResource(R.string.nav_playlists), current == "playlists", open) { onSelect("playlists") }
                if (libs.isNotEmpty()) {
                    // `.rail__heading`: da chiuso una linea sottile, da aperto la scritta LIBRERIE.
                    if (open) Text(
                        stringResource(R.string.nav_libraries).uppercase(), color = Color(0xFF8FA3BD), maxLines = 1,
                        modifier = Modifier.padding(start = 17.dp, top = 10.dp, bottom = 4.dp),
                        style = androidx.compose.material3.MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.9.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
                    ) else Box(Modifier.padding(horizontal = 10.dp, vertical = 6.dp).fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.12f)))
                    libs.forEach { l ->
                        val icon = when (l.kind) {
                            "shows" -> Icons.Outlined.Tv
                            "audiobooks" -> Icons.AutoMirrored.Outlined.MenuBook
                            else -> Icons.Outlined.Movie
                        }
                        RailEntry(icon, l.name, current == "library/${l.id}", open) { onSelect("library/${l.id}") }
                    }
                }
            }
            RailEntry(Icons.Outlined.Person, stringResource(R.string.nav_account), current == "account", open) { onSelect("account") }
        }
    }
}

/** Voce del menu (`.rail__item`): 56 dp, icona 22, attiva con fondo chiaro e trattino colorato a sinistra. */
@Composable
private fun RailEntry(icon: ImageVector, label: String, active: Boolean, open: Boolean, onClick: () -> Unit) {
    val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(18.dp)
    val bar = tokens.progress
    Row(
        Modifier.fillMaxWidth().height(56.dp)
            .drawBehind {
                if (active) drawRoundRect(bar, Offset(-14.dp.toPx(), 16.dp.toPx()), androidx.compose.ui.geometry.Size(4.dp.toPx(), 24.dp.toPx()), androidx.compose.ui.geometry.CornerRadius(4.dp.toPx()))
            }
            .focusRing(interaction, shape, grow = false)
            .clip(shape)
            .background(Color.White.copy(alpha = if (active) 0.16f else if (focused) 0.08f else 0f))
            .clickable(interaction, indication = null, onClick = onClick)
            .padding(start = 17.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = if (active || focused) Color.White else Color(0xFFBFCEDE), modifier = Modifier.size(22.dp))
        if (open) Text(
            label, color = if (active || focused) Color.White else Color(0xFFBFCEDE), maxLines = 1,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = 16.dp, end = 12.dp),
            style = androidx.compose.material3.MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Medium),
        )
    }
}

/**
 * Velo sotto la barra di stato: il contenuto scorre da bordo a bordo, ma ora e icone restano leggibili sopra
 * locandine e testo. Sfuma verso il basso, così sugli sfondi delle schede non si vede uno stacco.
 */
@Composable
private fun StatusBarScrim() {
    val bg = tokens.bg
    Box(
        Modifier.fillMaxWidth().windowInsetsTopHeight(WindowInsets.statusBars).background(
            Brush.verticalGradient(0f to bg.copy(alpha = 0.97f), 0.75f to bg.copy(alpha = 0.85f), 1f to bg.copy(alpha = 0f)),
        ),
    )
}

@Composable
private fun Routes(navController: NavHostController, start: String, modifier: Modifier) {
    NavHost(navController, startDestination = start, modifier = modifier.fillMaxSize()) {
        composable("home") { HomeScreen() }
        composable("search") { SearchScreen() }
        composable("libraries") { LibrariesScreen() }
        composable("tv") { app.platea.ui.screens.LiveTvScreen() }
        composable("playlists") { PlaylistsScreen() }
        composable("streaming") { app.platea.ui.screens.StreamingScreen() }
        composable("streaming/{id}") { app.platea.ui.screens.StreamingServiceScreen(it.arguments?.getString("id")?.toLongOrNull() ?: 0) }
        composable("account") { AccountScreen() }
        composable("about") { AboutScreen() }
        composable("library/{id}") { LibraryScreen(it.arguments?.getString("id") ?: "") }
        composable("item/{id}") { ItemScreen(it.arguments?.getString("id") ?: "") }
        composable("person/{id}") { PersonScreen(it.arguments?.getString("id") ?: "") }
        composable("playlist/{id}") { PlaylistScreen(it.arguments?.getString("id") ?: "") }
        composable(
            "browse?genre={genre}&studio={studio}",
            arguments = listOf(
                navArgument("genre") { type = NavType.StringType; nullable = true; defaultValue = null },
                navArgument("studio") { type = NavType.StringType; nullable = true; defaultValue = null },
            ),
        ) { BrowseScreen(it.arguments?.getString("genre"), it.arguments?.getString("studio")) }
    }
}

/** Icona della sezione attiva nella barra (`.tabbar a.active svg` del web). */
private val TabActiveIcon = Color(0xFF6EC1FF)

/**
 * Barra a schede del telefono (`.tabbar` del web): vetro scuro col filo in alto, sezione attiva con la sfumatura
 * `--platea-selected`, testo bianco e icona azzurra.
 */
@Composable
private fun TabBar(current: String, onSelect: (String) -> Unit) {
    Row(
        Modifier.fillMaxWidth().background(Color(0xFF091426).copy(alpha = 0.92f))
            .drawBehind { drawLine(Color.White.copy(alpha = 0.1f), Offset(0f, 0f), Offset(size.width, 0f), 1.dp.toPx()) }
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        TABS.forEach { t ->
            val on = current == t.route
            Column(
                Modifier.weight(1f).height(60.dp)
                    .then(if (on) Modifier.background(tokens.selected) else Modifier)
                    .clickable { onSelect(t.route) }
                    .padding(top = 8.dp, bottom = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
            ) {
                Icon(if (on) t.icon else t.outline, null, tint = if (on) TabActiveIcon else tokens.inkSubtle, modifier = Modifier.size(22.dp))
                Text(
                    stringResource(t.label), maxLines = 1, color = if (on) Color.White else tokens.inkSubtle,
                    style = androidx.compose.material3.MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp, lineHeight = 14.sp),
                )
            }
        }
    }
}
