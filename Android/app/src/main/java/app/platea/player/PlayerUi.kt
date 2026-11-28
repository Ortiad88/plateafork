package app.platea.player

import android.graphics.Bitmap
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.FormatListBulleted
import androidx.compose.material.icons.filled.ClosedCaption
import androidx.compose.material.icons.filled.FastForward
import androidx.compose.material.icons.filled.Forward10
import androidx.compose.material.icons.filled.Forward30
import androidx.compose.material.icons.filled.Forward5
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.FastRewind
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.Replay30
import androidx.compose.material.icons.filled.Replay5
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Info
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.unit.sp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.PlayerView
import app.platea.R
import app.platea.data.Api
import app.platea.data.Trickplay
import app.platea.ui.components.LocalIsTv
import app.platea.ui.components.MethodBadge
import app.platea.ui.theme.tokens
import app.platea.util.Fmt
import coil.imageLoader
import coil.request.ImageRequest
import coil.request.SuccessResult
import kotlinx.coroutines.delay

private val QUALITIES = listOf(0L, 40_000_000L, 20_000_000L, 8_000_000L, 4_000_000L, 2_000_000L, 1_000_000L)
private val Muted = Color(0xFFA2A9B4)
private val Subtle = Color(0xFF808893)

@OptIn(UnstableApi::class)
@Composable
fun PlayerScreen(c: PlayerController, controls: ControlsState, onBack: () -> Unit) {
    val tv = LocalIsTv.current
    val prefs = c.prefs

    // I controlli spariscono dopo qualche secondo di riproduzione senza tocchi.
    LaunchedEffect(controls.visible, controls.lastPoke, c.playing, controls.panel) {
        if (!controls.visible || !c.playing || controls.panel != Panel.None) return@LaunchedEffect
        delay(if (tv) 5000 else 3500)
        if (c.playing && controls.panel == Panel.None) controls.hide()
    }
    LaunchedEffect(controls.seekHint) {
        if (controls.seekHint != null) { delay(700); controls.seekHint = null }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = false
                    layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                    resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                    setShutterBackgroundColor(android.graphics.Color.BLACK)
                    setKeepContentOnPlayerReset(true)
                    isFocusable = false
                    subtitleView?.apply {
                        val bg = if (prefs.subtitleBackground) 0xB3000000.toInt() else android.graphics.Color.TRANSPARENT
                        setStyle(CaptionStyleCompat(android.graphics.Color.WHITE, bg, android.graphics.Color.TRANSPARENT,
                            if (prefs.subtitleBackground) CaptionStyleCompat.EDGE_TYPE_NONE else CaptionStyleCompat.EDGE_TYPE_OUTLINE,
                            android.graphics.Color.BLACK, null))
                        val size = when (prefs.subtitleSize) { "s" -> 0.045f; "l" -> 0.068f; "xl" -> 0.082f; else -> 0.056f }
                        setFractionalTextSize(size)
                        setApplyEmbeddedStyles(false)
                    }
                    player = c.player
                }
            },
            modifier = Modifier.fillMaxSize(),
        )

        // Superficie dei tocchi: un tocco mostra o nasconde, doppio tocco ai lati salta.
        if (!tv) {
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val w = constraints.maxWidth
                Box(
                    Modifier.fillMaxSize().pointerInput(w) {
                        detectTapGestures(
                            onTap = { if (controls.visible) controls.hide() else controls.poke() },
                            onDoubleTap = { o ->
                                when {
                                    o.x < w / 3f -> { c.skip(-prefs.skipBackSeconds); controls.seekHint = "−${prefs.skipBackSeconds} s"; controls.seekHintLeft = true }
                                    o.x > 2 * w / 3f -> { c.skip(prefs.skipForwardSeconds); controls.seekHint = "+${prefs.skipForwardSeconds} s"; controls.seekHintLeft = false }
                                    else -> c.togglePlay()
                                }
                            },
                        )
                    },
                )
            }
        }

        if (c.buffering && c.error == null && !controls.pip) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 3.dp, modifier = Modifier.align(Alignment.Center).size(52.dp))
        }

        controls.seekHint?.let { hint ->
            Box(Modifier.fillMaxSize(), contentAlignment = if (controls.seekHintLeft) Alignment.CenterStart else Alignment.CenterEnd) {
                Text(
                    hint, color = Color.White, style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.padding(horizontal = 64.dp).background(Color(0x99000000), RoundedCornerShape(999.dp)).padding(horizontal = 18.dp, vertical = 10.dp),
                )
            }
        }

        AnimatedVisibility(controls.visible && !controls.pip && c.error == null, enter = fadeIn(), exit = fadeOut()) {
            Controls(c, controls, onBack)
        }

        if (controls.panel != Panel.None && !controls.pip) SidePanel(c, controls)

        c.notice?.let { n ->
            Text(
                n, color = Color.White, style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.align(Alignment.TopCenter).windowInsetsPadding(WindowInsets.safeDrawing).padding(top = 72.dp)
                    .background(Color(0xCC14171B), RoundedCornerShape(12.dp)).padding(horizontal = 18.dp, vertical = 12.dp),
            )
        }

        c.upNext?.let { UpNextCard(c, it, Modifier.align(Alignment.BottomEnd)) }
        c.error?.let { ErrorOverlay(c, it, onBack) }
    }
}

// Colori del player in vetro del web (`.player__*` in WebApp/src/styles/cinema.css): fissi, come lì.
private val PlayGradient = Brush.linearGradient(listOf(Color(0xFF087AE4), Color(0xFF7135B4)))
private val DockGradient = Brush.linearGradient(listOf(Color(0xCE10243B), Color(0xDC091426)))
private val PanelGradient = Brush.linearGradient(listOf(Color(0xED142740), Color(0xED0B1427)))
private val ProgressGradient = Brush.horizontalGradient(0f to Color(0xFF39D4E3), 0.58f to Color(0xFF5B9BFF), 1f to Color(0xFFB373EA))
private val DockEdge = Color(0x29ACCBFF)
private val TopEdge = Color(0x26B1D3FF)
private val TopFill = Color(0x80102037)
private val TimeColor = Color(0xFFDBE6F4)

@Composable
private fun Controls(c: PlayerController, controls: ControlsState, onBack: () -> Unit) {
    val tv = LocalIsTv.current
    val conf = androidx.compose.ui.platform.LocalConfiguration.current
    // Telefono in verticale (`max-width: 720px`): orari su una riga propria e tasti larghi; schermo basso: dock compatto.
    val narrow = !tv && conf.screenWidthDp < 720
    val low = !tv && conf.screenHeightDp < 500
    val item = c.item
    val title = if (item?.kind == "episode") item.seriesTitle ?: item.title else item?.title ?: ""
    val sub = when {
        item == null -> ""
        item.kind == "episode" -> "S${item.parentIndexNumber} · E${item.indexNumber} · ${item.title}"
        else -> item.year?.toString() ?: ""
    }
    val playFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (tv) runCatching { playFocus.requestFocus() } }

    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color(0xB8030914), 0.22f to Color.Transparent, 0.58f to Color.Transparent, 1f to Color(0xB8030914))))
        // In alto: indietro in vetro, titolo, metodo (su schermi larghi).
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(horizontal = if (tv) 48.dp else if (narrow) 16.dp else 28.dp).padding(top = if (tv) 28.dp else if (low) 12.dp else 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (!tv) {
                Box(
                    Modifier.size(44.dp).clip(RoundedCornerShape(17.dp)).background(TopFill).border(1.dp, TopEdge, RoundedCornerShape(17.dp))
                        .clickable(onClick = onBack),
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back), tint = Color.White, modifier = Modifier.size(22.dp)) }
                Spacer(Modifier.width(if (narrow) 10.dp else 14.dp))
            }
            Column(Modifier.weight(1f)) {
                Text(title, color = Color.White, style = MaterialTheme.typography.titleLarge, fontSize = if (narrow) 16.sp else 20.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (sub.isNotEmpty()) Text(sub, color = Muted, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (!narrow) c.info?.let { MethodBadge(it.method) }
        }
        // Al centro: salti in vetro e il Play con la sfumatura.
        Row(Modifier.align(Alignment.Center), horizontalArrangement = Arrangement.spacedBy(if (narrow) 18.dp else 26.dp), verticalAlignment = Alignment.CenterVertically) {
            val big = if (narrow) 48 else 56
            CtrlButton(backIcon(c.prefs.skipBackSeconds), stringResource(R.string.player_back_n, c.prefs.skipBackSeconds), size = big, glass = true) { c.skip(-c.prefs.skipBackSeconds); controls.poke() }
            PlayButton(c.playing, if (narrow) 68 else 86, Modifier.focusRequester(playFocus)) { c.togglePlay(); controls.poke() }
            CtrlButton(forwardIcon(c.prefs.skipForwardSeconds), stringResource(R.string.player_forward_n, c.prefs.skipForwardSeconds), size = big, glass = true) { c.skip(c.prefs.skipForwardSeconds); controls.poke() }
        }
        // In basso: il dock in vetro con la barra del tempo e i comandi.
        val dock = RoundedCornerShape(if (narrow) 20.dp else 25.dp)
        Column(
            Modifier.align(Alignment.BottomCenter).windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(horizontal = if (tv) 48.dp else if (narrow) 12.dp else 24.dp).padding(bottom = if (tv) 28.dp else if (low) 12.dp else 16.dp)
                .fillMaxWidth().clip(dock).background(DockGradient).border(1.dp, DockEdge, dock)
                .padding(start = if (narrow) 12.dp else 22.dp, end = if (narrow) 12.dp else 22.dp, top = if (low) 8.dp else 14.dp, bottom = if (low) 4.dp else 8.dp),
        ) {
            SeekBar(c, controls, thick = narrow || !tv)
            val remaining = "-" + Fmt.clock((c.durationMs - c.positionMs).coerceAtLeast(0))
            val buttons: @Composable () -> Unit = {
                if (c.hasNext) CtrlButton(Icons.Filled.SkipNext, stringResource(R.string.player_next)) { c.next() }
                if (c.chapters.size > 1) CtrlButton(Icons.AutoMirrored.Filled.FormatListBulleted, stringResource(R.string.player_chapters), active = controls.panel == Panel.Chapters) { controls.panel = Panel.Chapters }
                CtrlButton(Icons.Filled.ClosedCaption, stringResource(R.string.player_subtitles_audio), active = controls.panel == Panel.Subtitles) { controls.panel = Panel.Subtitles }
                CtrlButton(Icons.Filled.Tune, stringResource(R.string.player_quality), active = controls.panel == Panel.Quality) { controls.panel = Panel.Quality }
                CtrlButton(Icons.Outlined.Info, stringResource(R.string.player_info), active = controls.panel == Panel.Info) { controls.panel = Panel.Info }
            }
            if (narrow) {
                Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                    Text(Fmt.clock(c.positionMs), color = TimeColor, fontSize = 13.sp, fontFamily = app.platea.ui.theme.GeistMono)
                    Spacer(Modifier.weight(1f))
                    Text(remaining, color = TimeColor, fontSize = 13.sp, fontFamily = app.platea.ui.theme.GeistMono)
                }
                Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    DockPlay(c.playing) { c.togglePlay(); controls.poke() }
                    buttons()
                }
            } else {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    DockPlay(c.playing) { c.togglePlay(); controls.poke() }
                    Text(
                        "${Fmt.clock(c.positionMs)} / ${Fmt.clock(c.durationMs)}", color = Color.White, fontSize = 12.sp,
                        fontFamily = app.platea.ui.theme.GeistMono, modifier = Modifier.padding(horizontal = 8.dp),
                    )
                    Spacer(Modifier.weight(1f))
                    Text(remaining, color = Color(0xFFB8C7DB), fontSize = 12.sp, fontFamily = app.platea.ui.theme.GeistMono, modifier = Modifier.padding(end = 12.dp))
                    buttons()
                }
            }
        }
    }
}

@Composable
private fun CtrlButton(icon: ImageVector, label: String, size: Int = 44, glass: Boolean = false, active: Boolean = false, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = if (glass) CircleShape else RoundedCornerShape(12.dp)
    Box(
        Modifier.size(size.dp).clip(shape)
            .background(
                when {
                    focused -> Color.White
                    active -> Color(0x26658BFF)
                    glass -> Color(0x5511253E)
                    else -> Color.Transparent
                },
            )
            .then(if (glass) Modifier.border(1.dp, Color(0x30B8D4FF), shape) else if (active) Modifier.border(1.dp, Color(0x458CB9FF), shape) else Modifier)
            .clickable(interactionSource = interaction, indication = androidx.compose.material3.ripple(color = Color.White), onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, label, tint = if (focused) Color.Black else if (active) Color(0xFFA4D6FF) else Color.White, modifier = Modifier.size(if (glass) (size * 0.58f).dp else 21.dp))
    }
}

/** Play al centro (`.player__main-play`): sfumatura blu → viola, filo chiaro e un alone. */
@Composable
private fun PlayButton(playing: Boolean, size: Int, modifier: Modifier, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    Box(
        modifier.size(size.dp)
            .shadow(36.dp, CircleShape, ambientColor = Color(0xFF438CEF), spotColor = Color(0xFF438CEF))
            .clip(CircleShape).background(PlayGradient)
            .border(if (focused) 3.dp else 1.dp, if (focused) Color.White else Color(0x80B9CFFF), CircleShape)
            .clickable(interactionSource = interaction, indication = androidx.compose.material3.ripple(color = Color.White), onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow,
            stringResource(if (playing) R.string.player_pause else R.string.play), tint = Color.White, modifier = Modifier.size((size * 0.4f).dp),
        )
    }
}

/** Play nel dock (`.player__dock-play`): tondo da 44 con la stessa sfumatura. */
@Composable
private fun DockPlay(playing: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    Box(
        Modifier.size(44.dp).clip(CircleShape).background(PlayGradient)
            .then(if (focused) Modifier.border(2.dp, Color.White, CircleShape) else Modifier)
            .clickable(interactionSource = interaction, indication = androidx.compose.material3.ripple(color = Color.White), onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, stringResource(if (playing) R.string.player_pause else R.string.play), tint = Color.White, modifier = Modifier.size(22.dp))
    }
}

/**
 * Barra di avanzamento: trascinamento al tocco; col telecomando sinistra/destra spostano un punto d'arrivo che si
 * applica dopo una breve pausa (o con OK). Anteprime dalle miniature se il server le ha.
 */
@Composable
private fun SeekBar(c: PlayerController, controls: ControlsState, thick: Boolean = false) {
    val duration = c.durationMs
    var scrub by remember { mutableStateOf<Long?>(null) }
    var focused by remember { mutableStateOf(false) }
    val shown = scrub ?: c.positionMs
    val step = if (duration > 3_600_000) 15_000L else 10_000L
    val interaction = remember { MutableInteractionSource() }

    LaunchedEffect(scrub, focused) {
        val s = scrub ?: return@LaunchedEffect
        if (!focused) return@LaunchedEffect
        delay(900)
        c.seekTo(s)
        scrub = null
    }

    BoxWithConstraints(Modifier.fillMaxWidth().height(if (focused || scrub != null) 120.dp else 40.dp)) {
        val widthPx = constraints.maxWidth.toFloat()
        val density = LocalDensity.current
        fun posFor(x: Float) = if (duration > 0) ((x / widthPx).coerceIn(0f, 1f) * duration).toLong() else 0L
        // Anteprima sopra la barra.
        val tp = c.info?.trickplay
        if (tp != null && scrub != null && duration > 0) {
            val previewW = with(density) { (if (LocalIsTv.current) 260.dp else 180.dp).toPx() }
            val x = (shown.toFloat() / duration * widthPx - previewW / 2).coerceIn(0f, (widthPx - previewW).coerceAtLeast(0f))
            Box(Modifier.offset { IntOffset(x.toInt(), 0) }) { TrickplayThumb(tp, shown, with(density) { previewW.toDp() }) }
        }
        Box(
            Modifier.align(Alignment.BottomStart).fillMaxWidth().height(40.dp)
                .onFocusChanged { focused = it.isFocused; if (!it.isFocused && scrub != null) { c.seekTo(scrub!!); scrub = null } }
                .onPreviewKeyEvent { e ->
                    if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                    when (e.key) {
                        Key.DirectionLeft -> { scrub = ((scrub ?: c.positionMs) - step).coerceAtLeast(0); controls.poke(); true }
                        Key.DirectionRight -> { scrub = ((scrub ?: c.positionMs) + step).coerceAtMost(duration); controls.poke(); true }
                        Key.DirectionCenter, Key.Enter -> { scrub?.let { c.seekTo(it); scrub = null } ?: c.togglePlay(); controls.poke(); true }
                        else -> false
                    }
                }
                .focusable(interactionSource = interaction)
                .pointerInput(duration) {
                    detectTapGestures { o -> c.seekTo(posFor(o.x)); controls.poke() }
                }
                .pointerInput(duration) {
                    detectHorizontalDragGestures(
                        onDragStart = { o -> scrub = posFor(o.x); controls.poke() },
                        onDragEnd = { scrub?.let { c.seekTo(it) }; scrub = null },
                        onDragCancel = { scrub = null },
                        onHorizontalDrag = { change, _ -> scrub = posFor(change.position.x); controls.poke() },
                    )
                },
            contentAlignment = Alignment.CenterStart,
        ) {
            val chapters = c.chapters
            val buffered = c.bufferedMs
            val ring = tokens.blueText.copy(alpha = 0.33f)
            Canvas(Modifier.fillMaxWidth().height(24.dp)) {
                // Traccia `.player__track` (8 dp sul telefono, 5 altrove) e avanzamento cyan → viola.
                val h = (if (thick || focused || scrub != null) 8.dp else 5.dp).toPx()
                val y = size.height / 2
                val frac = if (duration > 0) (shown.toFloat() / duration).coerceIn(0f, 1f) else 0f
                val buf = if (duration > 0) (buffered.toFloat() / duration).coerceIn(0f, 1f) else 0f
                val cr = androidx.compose.ui.geometry.CornerRadius(h / 2, h / 2)
                drawRoundRect(Color(0x2BC6D2E1), Offset(0f, y - h / 2), Size(size.width, h), cr)
                drawRoundRect(Color(0x26FFFFFF), Offset(0f, y - h / 2), Size(size.width * buf, h), cr)
                drawRoundRect(ProgressGradient, Offset(0f, y - h / 2), Size(size.width * frac, h), cr)
                if (duration > 0 && chapters.size > 1) {
                    chapters.drop(1).forEach { ch ->
                        val cx = ch.startMs.toFloat() / duration * size.width
                        drawRect(Color.Black, Offset(cx - 1.5f, y - h / 2), Size(3f, h))
                    }
                }
                // Pallino bianco: 20 dp con l'anello della palette sul telefono, 12 dp altrove.
                val r = (if (thick || focused || scrub != null) 10.dp else 6.dp).toPx()
                if (thick || focused) drawCircle(ring, r + 5.dp.toPx(), Offset(size.width * frac, y))
                drawCircle(Color.White, r, Offset(size.width * frac, y))
            }
        }
        if (scrub != null && tp == null) {
            Text(
                Fmt.clock(shown), color = Color.White, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold,
                modifier = Modifier.align(Alignment.TopCenter).background(Color(0xAA000000), RoundedCornerShape(8.dp)).padding(horizontal = 12.dp, vertical = 6.dp),
            )
        }
    }
}

/** Miniatura del punto indicato, ritagliata dalla sua griglia, con l'orario sotto. */
@Composable
private fun TrickplayThumb(tp: Trickplay, posMs: Long, width: androidx.compose.ui.unit.Dp) {
    val context = LocalContext.current
    val idx = (posMs / tp.intervalMs).toInt().coerceIn(0, (tp.count - 1).coerceAtLeast(0))
    val perSheet = tp.cols * tp.rows
    val sheet = idx / perSheet
    val cell = idx % perSheet
    val sheets = remember(tp.url) { mutableStateMapOf<Int, ImageBitmap>() }
    LaunchedEffect(tp.url, sheet) {
        if (sheets.containsKey(sheet)) return@LaunchedEffect
        val url = Api.url(tp.url.replace("{n}", sheet.toString())) ?: return@LaunchedEffect
        val r = context.imageLoader.execute(ImageRequest.Builder(context).data(url).allowHardware(false).build())
        val bmp = ((r as? SuccessResult)?.drawable as? android.graphics.drawable.BitmapDrawable)?.bitmap
        if (bmp != null) sheets[sheet] = bmp.copy(Bitmap.Config.ARGB_8888, false).asImageBitmap()
    }
    val height = width * (tp.height.toFloat() / tp.width)
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.width(width).height(height).clip(RoundedCornerShape(8.dp)).background(Color(0xFF14171B)).border(2.dp, Color.White, RoundedCornerShape(8.dp))) {
            sheets[sheet]?.let { img ->
                Canvas(Modifier.fillMaxSize()) {
                    val sx = (cell % tp.cols) * tp.width
                    val sy = (cell / tp.cols) * tp.height
                    drawImage(img, srcOffset = IntOffset(sx, sy), srcSize = IntSize(tp.width.coerceAtMost(img.width - sx), tp.height.coerceAtMost(img.height - sy)), dstSize = IntSize(size.width.toInt(), size.height.toInt()))
                }
            }
        }
        Text(Fmt.clock(posMs), color = Color.White, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 2.dp).background(Color(0xAA000000), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 2.dp))
    }
}

/**
 * Pannello in vetro sopra il dock (`.player__panel`): capitoli, Audio/Sottotitoli (due schede come sul web), qualità,
 * informazioni. Un tocco fuori lo chiude, come la X in alto.
 */
@Composable
private fun SidePanel(c: PlayerController, controls: ControlsState) {
    val tv = LocalIsTv.current
    val conf = androidx.compose.ui.platform.LocalConfiguration.current
    val narrow = !tv && conf.screenWidthDp < 720
    val low = !tv && conf.screenHeightDp < 500
    val first = remember { FocusRequester() }
    var tab by remember { mutableStateOf("audio") }
    LaunchedEffect(controls.panel, tab) { delay(50); runCatching { first.requestFocus() } }
    val shape = RoundedCornerShape(23.dp)
    Box(Modifier.fillMaxSize().clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { controls.panel = Panel.None }) {
        Box(
            Modifier.align(Alignment.BottomEnd).windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(end = if (tv) 48.dp else if (narrow) 12.dp else 24.dp, bottom = if (low) 120.dp else if (narrow) 150.dp else 146.dp, top = 16.dp, start = 12.dp)
                .widthIn(max = 380.dp).fillMaxWidth().heightIn(max = (conf.screenHeightDp - if (low) 155 else 240).coerceAtLeast(160).dp)
                .clip(shape).background(PanelGradient).border(1.dp, Color(0x30ACCBFF), shape)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
        ) {
            val info = c.info
            LazyColumn(Modifier.padding(16.dp)) {
                when (controls.panel) {
                    Panel.Chapters -> {
                        item { PanelTitle(stringResource(R.string.player_chapters)) }
                        val list = c.chapters
                        items(list.size) { i ->
                            val ch = list[i]
                            val next = list.getOrNull(i + 1)?.startMs ?: c.durationMs
                            val current = c.positionMs in ch.startMs until next
                            PanelRow(ch.title ?: stringResource(R.string.player_chapter_n, i + 1), Fmt.clock(ch.startMs), current, if (i == 0) Modifier.focusRequester(first) else Modifier) {
                                c.seekTo(ch.startMs); controls.panel = Panel.None
                            }
                        }
                    }
                    Panel.Subtitles -> if (info != null) {
                        item {
                            // Schede Audio / Sottotitoli (`.player__tabs`).
                            Row(Modifier.padding(end = 38.dp, bottom = 16.dp).clip(RoundedCornerShape(14.dp)).background(Color(0x66010912)).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                listOf("audio" to R.string.player_audio, "subs" to R.string.player_subtitles).forEach { (k, label) ->
                                    val on = tab == k
                                    Box(
                                        Modifier.weight(1f).heightIn(min = 36.dp).clip(RoundedCornerShape(10.dp))
                                            .background(if (on) Brush.linearGradient(listOf(Color(0x663D76BD), Color(0x557159AC))) else Brush.linearGradient(listOf(Color.Transparent, Color.Transparent)))
                                            .clickable { tab = k },
                                        contentAlignment = Alignment.Center,
                                    ) { Text(stringResource(label), color = if (on) Color.White else Muted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                                }
                            }
                        }
                        if (tab == "subs") {
                            item { PanelTitle(stringResource(R.string.subtitles)) }
                            item { PanelRow(stringResource(R.string.off), null, c.subIndex == null, Modifier.focusRequester(first)) { c.selectSubtitle(null); controls.panel = Panel.None } }
                            items(info.subtitles, key = { "s${it.index}" }) { s ->
                                PanelRow(
                                    listOfNotNull(Fmt.language(s.language), s.title).joinToString(" · "),
                                    listOfNotNull(s.codec.replace("hdmv_pgs_subtitle", "pgs").uppercase(), if (s.forced) stringResource(R.string.forced) else null).joinToString(" · "),
                                    c.subIndex == s.index,
                                ) { c.selectSubtitle(s.index); controls.panel = Panel.None }
                            }
                        } else {
                            item { PanelTitle(stringResource(R.string.audio)) }
                            items(info.audioTracks.size, key = { "a${info.audioTracks[it].index}" }) { i ->
                                val a = info.audioTracks[i]
                                PanelRow(Fmt.language(a.language), "${a.codec.uppercase()} ${Fmt.channels(a.channels)}", info.audioIndex == a.index, if (i == 0) Modifier.focusRequester(first) else Modifier) {
                                    c.selectAudio(a.index); controls.panel = Panel.None
                                }
                            }
                        }
                    }
                    Panel.Quality -> {
                        item { PanelTitle(stringResource(R.string.player_quality)) }
                        item {
                            val now = info?.let { if (it.maxBitrate != null) Fmt.bitrate(it.maxBitrate) else stringResource(R.string.quality_original) }
                            PanelRow(stringResource(R.string.quality_auto), if (c.quality == null) now else null, c.quality == null, Modifier.focusRequester(first)) {
                                c.selectQuality(null); controls.panel = Panel.None
                            }
                        }
                        items(QUALITIES) { q ->
                            PanelRow(if (q == 0L) stringResource(R.string.quality_original) else Fmt.bitrate(q), null, c.quality == q) {
                                c.selectQuality(q); controls.panel = Panel.None
                            }
                        }
                    }
                    Panel.Info -> if (info != null) {
                        item { PanelTitle(stringResource(R.string.player_info)) }
                        item {
                            Column(Modifier.padding(horizontal = 9.dp).focusRequester(first).focusable(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                MethodBadge(info.method)
                                Text(info.chain, color = Muted, fontFamily = app.platea.ui.theme.GeistMono, style = MaterialTheme.typography.bodySmall)
                                if (info.reasons.isNotEmpty()) Text(info.reasons.joinToString(", "), color = Subtle, fontFamily = app.platea.ui.theme.GeistMono, style = MaterialTheme.typography.bodySmall)
                                Text(
                                    stringResource(when (info.method) { "direct_play" -> R.string.why_direct; "remux" -> R.string.why_remux; else -> R.string.why_transcode }),
                                    color = Muted, style = MaterialTheme.typography.bodySmall,
                                )
                                val vs = c.player.videoSize
                                if (vs.width > 0) Text("${vs.width}×${vs.height} · ${c.player.videoFormat?.sampleMimeType ?: ""} · ${c.player.audioFormat?.sampleMimeType ?: ""}", color = Subtle, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                    Panel.None -> {}
                }
            }
            // Chiudi (`.player__panel-close`).
            Box(
                Modifier.align(Alignment.TopEnd).padding(12.dp).size(32.dp).clip(RoundedCornerShape(10.dp)).clickable { controls.panel = Panel.None },
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Close, stringResource(R.string.close), tint = Color(0xFFC2D3E9), modifier = Modifier.size(18.dp)) }
        }
    }
}

@Composable
private fun PanelTitle(t: String) {
    Text(t, color = Color(0xFFE0EDFF), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 9.dp, end = 40.dp, top = 7.dp, bottom = 16.dp))
}

@Composable
private fun PanelRow(label: String, detail: String?, active: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier.fillMaxWidth().heightIn(min = 46.dp).clip(shape)
            .then(
                when {
                    focused -> Modifier.background(Color(0x33FFFFFF))
                    active -> Modifier.background(Brush.linearGradient(listOf(Color(0x553066AE), Color(0x2E7056A5)))).border(1.dp, Color(0x3391BFFF), shape)
                    else -> Modifier
                },
            )
            .clickable(interactionSource = interaction, indication = androidx.compose.material3.ripple(), onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = if (active) Color(0xFFE2F2FF) else Color.White, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (detail != null) Text(detail, color = Subtle, style = MaterialTheme.typography.bodySmall, fontFamily = app.platea.ui.theme.GeistMono)
        if (active) {
            Spacer(Modifier.width(8.dp))
            Icon(Icons.Filled.Check, null, tint = Color(0xFF8AD8FF), modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun UpNextCard(c: PlayerController, n: NextUp, modifier: Modifier) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(n) { runCatching { focus.requestFocus() } }
    val shape = RoundedCornerShape(23.dp)
    Column(
        modifier.windowInsetsPadding(WindowInsets.safeDrawing).padding(24.dp).widthIn(max = 380.dp)
            .clip(shape).background(PanelGradient).border(1.dp, Color(0x30ACCBFF), shape).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(stringResource(R.string.player_up_next_in, c.countdown), color = Muted, style = MaterialTheme.typography.bodySmall)
        Text(n.title, color = Color.White, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            app.platea.ui.components.PrimaryButton(stringResource(R.string.player_play_now), Icons.Filled.PlayArrow, modifier = Modifier.focusRequester(focus)) { c.playNext(n) }
            app.platea.ui.components.GhostButton(stringResource(R.string.cancel)) { c.cancelUpNext() }
        }
    }
}

@Composable
private fun ErrorOverlay(c: PlayerController, message: String, onBack: () -> Unit) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(message) { runCatching { focus.requestFocus() } }
    Box(Modifier.fillMaxSize().background(Color(0xCC000000)), contentAlignment = Alignment.Center) {
        Column(Modifier.padding(24.dp).widthIn(max = 520.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.player_cannot_play), color = Color.White, style = MaterialTheme.typography.titleLarge)
            Text(message, color = Muted, style = MaterialTheme.typography.bodyMedium)
            c.errorDetail?.let { Text(it, color = Subtle, fontFamily = app.platea.ui.theme.GeistMono, style = MaterialTheme.typography.bodySmall) }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                app.platea.ui.components.SecondaryButton(stringResource(R.string.back)) { onBack() }
                app.platea.ui.components.PrimaryButton(stringResource(R.string.retry), modifier = Modifier.focusRequester(focus)) { c.retry() }
            }
        }
    }
}

/** Icona di salto con il numero giusto, se Material ce l'ha. */
private fun backIcon(s: Int) = when (s) { 5 -> Icons.Filled.Replay5; 10 -> Icons.Filled.Replay10; 30 -> Icons.Filled.Replay30; else -> Icons.Filled.FastRewind }
private fun forwardIcon(s: Int) = when (s) { 5 -> Icons.Filled.Forward5; 10 -> Icons.Filled.Forward10; 30 -> Icons.Filled.Forward30; else -> Icons.Filled.FastForward }
