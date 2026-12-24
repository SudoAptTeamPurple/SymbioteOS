package os.symbiote.stream

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Colors from BRAND_KIT.md. An app belongs to Symbiote OS, so it is purple. Gold stays for the Membrane and is not used here. */
object Brand {
    val Void = Color(0xFF070709)
    val Surface = Color(0xFF101014)
    val Raised = Color(0xFF1A1A21)
    val Line = Color(0xFF2A2A33)
    val Ink = Color(0xFFF3EFF8)
    val Muted = Color(0xFFA9A3B5)
    val Bright = Color(0xFF9D5CFF)
    val Soft = Color(0xFFCDAEFF)
    val Deep = Color(0xFF3F1E73)
    val Black = Color(0xFF130A22)
}

@OptIn(ExperimentalTextApi::class)
private fun weight(res: Int, w: Int) = Font(res, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))

val Syne = FontFamily(weight(R.font.syne, 800))
val Inter = FontFamily(weight(R.font.inter, 400), weight(R.font.inter, 600))
val Mono = FontFamily(weight(R.font.mono, 500))

@Composable
fun BrandTheme(content: @Composable () -> Unit) {
    val base = Typography()
    fun TextStyle.inter(w: Int = 400) = copy(fontFamily = Inter, fontWeight = FontWeight(w), letterSpacing = 0.sp)
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Brand.Bright, onPrimary = Brand.Void, primaryContainer = Brand.Deep, onPrimaryContainer = Brand.Ink,
            secondary = Brand.Soft, onSecondary = Brand.Void, secondaryContainer = Brand.Deep, onSecondaryContainer = Brand.Ink,
            background = Brand.Void, onBackground = Brand.Ink, surface = Brand.Void, onSurface = Brand.Ink, onSurfaceVariant = Brand.Muted,
            surfaceVariant = Brand.Raised, surfaceContainerLowest = Brand.Void, surfaceContainerLow = Brand.Surface, surfaceContainer = Brand.Surface,
            surfaceContainerHigh = Brand.Raised, surfaceContainerHighest = Brand.Raised, outline = Brand.Muted, outlineVariant = Brand.Line,
        ),
        typography = Typography(
            headlineMedium = base.headlineMedium.copy(fontFamily = Syne, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp, lineHeight = 32.sp, letterSpacing = (-0.5).sp),
            titleLarge = base.titleLarge.copy(fontFamily = Syne, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, lineHeight = 26.sp, letterSpacing = (-0.3).sp),
            titleMedium = base.titleMedium.inter(600), titleSmall = base.titleSmall.inter(600),
            bodyLarge = base.bodyLarge.inter(), bodyMedium = base.bodyMedium.inter(), bodySmall = base.bodySmall.inter(),
            labelLarge = base.labelLarge.inter(600), labelMedium = base.labelMedium.inter(600), labelSmall = base.labelSmall.copy(fontFamily = Mono, letterSpacing = 0.sp),
        ),
        content = content,
    )
}

/** Our own line icons, all on a 24 grid with one stroke width. */
object Icons {
    private fun line(path: String, fill: Boolean = false) = ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
        .addPath(addPathNodes(path), fill = if (fill) SolidColor(Color.White) else null, stroke = SolidColor(Color.White), strokeLineWidth = 1.8f,
            strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round).build()

    val Following = line("M4 7h16v12H4zM7 4h10M10.5 10.5v5l4-2.5z")
    val Browse = line("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M15.5 8.5l-2 5l-5 2l2-5z")
    val Library = line("M5 4v16M10 4v16M14.5 4.5l4.5 15")
    val Search = line("M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L20 20")
    val Back = line("M20 12H5M11 5l-7 7l7 7")
    val Down = line("M5 9l7 7l7-7")
    val Close = line("M6 6l12 12M18 6L6 18")
    val Settings = line("M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4")
    val Play = line("M7 4.5v15L19 12z", fill = true)
    val Pause = line("M8 5v14M16 5v14")
    val Next = line("M5 5v14l10-7zM19 5v14", fill = true)
    val Previous = line("M19 5v14L9 12zM5 5v14", fill = true)
    val Again = line("M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5")
    val Full = line("M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5")
    val Small = line("M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5")
    val Tune = line("M12 4a8 8 0 0 0-8 8a8 8 0 0 0 16 0a8 8 0 0 0-8-8M12 12l3.5-3.5")
    val Captions = line("M3 5h18v14H3zM10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3")
    val Sound = line("M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5.5A1.5 1.5 0 0 1 4 18.5zM20 14h-3v6h1.5A1.5 1.5 0 0 0 20 18.5z")
    val Save = line("M4 6h11M4 11h11M4 16h6M17 13v7M13.5 16.5h7")
    val Share = line("M12 15V4M8 7.5L12 3.5l4 4M5 12v8h14v-8")
    val More = line("M12 5.5v.01M12 12v.01M12 18.5v.01")
    val Check = line("M5 12.5l4.5 4.5L19 7.5")
    val History = line("M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5M12 8v4.5l3 2")
    val People = line("M9 4.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M3 20c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5M16 5a3.3 3.3 0 0 1 0 6.200M18 15c2 .8 3 2.5 3 5")
    val List = line("M4 6h16M4 12h16M4 18h10")
    val Refresh = line("M20 12a8 8 0 1 1-2.5-5.8M20 4v4.5h-4.5")
}
