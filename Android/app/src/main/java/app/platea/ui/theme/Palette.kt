package app.platea.ui.theme

import androidx.compose.ui.graphics.Color
import kotlinx.serialization.Serializable

/**
 * Palette dei colori scelta in Amministrazione › Impostazioni › Aspetto (web): gli stessi 5 colori e le stesse formule
 * di `WebApp/src/lib/palette.ts`. Il server la serve a tutti dentro il CSS personalizzato, in un blocco
 * `/* platea:palette {json} */`: l'app lo legge da `/api/v1/system/custom.css`, senza impostazioni nuove sul server.
 */
data class Palette(val name: String, val luce: Color, val p1: Color, val p2: Color, val p3: Color, val bg: Color) {
    /** Per lo Store: "#luce,#p1,#p2,#p3,#bg". */
    fun encode(): String = listOf(luce, p1, p2, p3, bg).joinToString(",") { hex(it) }

    companion object {
        val PRESETS: List<Palette> = listOf(
            listOf("Platea", "#0ed4ee", "#005bb7", "#3b43b7", "#7029b4", "#071325"),
            listOf("Oceano", "#5eead4", "#0369a1", "#0e7490", "#0f766e", "#04161c"),
            listOf("Tramonto", "#ffd166", "#e85d04", "#d00060", "#7b2cbf", "#170a12"),
            listOf("Smeraldo", "#a3e635", "#047857", "#059669", "#0d9488", "#04140e"),
            listOf("Rubino", "#ff8fa3", "#8c0a1e", "#c81d38", "#6d0a3a", "#12060a"),
            listOf("Aurora", "#7cffcb", "#0ea5e9", "#8b5cf6", "#ec4899", "#0a0f24"),
            listOf("Oro", "#ffe08a", "#9a6b00", "#c8950f", "#7a5a14", "#0d0b07"),
            listOf("Ghiaccio", "#e0f2fe", "#0284c7", "#3b82f6", "#6366f1", "#0a1220"),
            listOf("Neon", "#39ff14", "#c026d3", "#7c3aed", "#2563eb", "#07040e"),
            listOf("Grafite", "#e5e7eb", "#374151", "#4b5563", "#6b7280", "#0b0c0f"),
        ).map { of(it[0], it[1], it[2], it[3], it[4], it[5]) ?: error("palette") }

        val DEFAULT = PRESETS[0]

        fun of(name: String, luce: String, p1: String, p2: String, p3: String, bg: String): Palette? {
            val c = listOf(luce, p1, p2, p3, bg).map { parseHex(it) ?: return null }
            return Palette(name, c[0], c[1], c[2], c[3], c[4])
        }

        fun decode(s: String): Palette? {
            val p = s.split(',')
            return if (p.size == 5) of("", p[0], p[1], p[2], p[3], p[4]) else null
        }

        private val BLOCK = Regex("""/\* platea:palette (\{.*?\}) \*/""")

        /** Palette attiva nel CSS personalizzato del server; senza blocco (o rovinato) è "Platea", come sul web. */
        fun fromCss(css: String): Palette {
            val json = BLOCK.find(css)?.groupValues?.get(1) ?: return DEFAULT
            val st = runCatching { app.platea.data.Api.json.decodeFromString(State.serializer(), json) }.getOrNull() ?: return DEFAULT
            val c = st.custom.firstOrNull { it.name == st.active }
            return c?.let { of(it.name, it.luce, it.p1, it.p2, it.p3, it.bg) } ?: PRESETS.firstOrNull { it.name == st.active } ?: DEFAULT
        }
    }

    @Serializable
    private data class State(val active: String = "Platea", val custom: List<Custom> = emptyList())

    @Serializable
    private data class Custom(val name: String = "", val luce: String = "", val p1: String = "", val p2: String = "", val p3: String = "", val bg: String = "")
}

private val W = Color.White
private val K = Color.Black

/** a mescolato con b, t = quota di b: in sRGB come `mix()` del web (non in Oklab come `lerp` di Compose). */
fun mix(a: Color, b: Color, t: Float) = Color(a.red + (b.red - a.red) * t, a.green + (b.green - a.green) * t, a.blue + (b.blue - a.blue) * t)

private fun parseHex(s: String): Color? {
    val h = s.trim().removePrefix("#")
    if (h.length != 6) return null
    return h.toLongOrNull(16)?.let { Color(0xFF000000 or it) }
}

private fun hex(c: Color) = "#%02x%02x%02x".format((c.red * 255).toInt(), (c.green * 255).toInt(), (c.blue * 255).toInt())

/**
 * Token scuri ricavati dalla palette (`derive()` del web). "Platea" usa i valori esatti di cinema.css, come il web.
 */
fun darkTokens(p: Palette): PlateaColors {
    if (p.luce == Palette.DEFAULT.luce && p.p1 == Palette.DEFAULT.p1 && p.p2 == Palette.DEFAULT.p2 && p.p3 == Palette.DEFAULT.p3 && p.bg == Palette.DEFAULT.bg) return DarkTokens
    val accent = mix(p.p2, W, 0.45f)
    fun tint(t: Float) = mix(p.bg, accent, t)
    val mid = mix(mix(p.p1, p.p2, 0.5f), W, 0.25f)
    return DarkTokens.copy(
        bg = p.bg, surface1 = tint(0.04f), surface2 = tint(0.12f), surface3 = tint(0.2f), line = tint(0.23f), lineStrong = tint(0.38f),
        blue = mid, blueHover = mix(mid, K, 0.12f), blueText = accent, blueSoft = mix(p.p1, K, 0.45f), focus = mix(accent, p.luce, 0.4f),
        placeholder = tint(0.11f),
        luce = p.luce, p1 = p.p1, p2 = p.p2, p3 = p.p3, p3l = mix(p.p3, W, 0.3f), mid = mid,
        sel1 = mix(p.p1, K, 0.45f), sel2 = mix(p.p3, K, 0.45f), glass = tint(0.07f), glow = tint(0.15f),
    )
}

/** Tema chiaro: i fondi restano chiari, le sfumature (pulsanti, selezione, avanzamento) seguono la palette. */
fun lightTokens(p: Palette): PlateaColors = LightTokens.copy(
    luce = p.luce, p1 = p.p1, p2 = p.p2, p3 = p.p3, p3l = mix(p.p3, W, 0.3f), mid = mix(mix(p.p1, p.p2, 0.5f), W, 0.25f),
    sel1 = mix(p.p1, K, 0.45f), sel2 = mix(p.p3, K, 0.45f),
)
