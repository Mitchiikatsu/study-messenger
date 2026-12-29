package chat.simplex.common.ui.theme

import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.platform.Font
import chat.simplex.common.platform.desktopPlatform
import chat.simplex.res.*

// STUDY: the app's typeface is Atkinson Hyperlegible. The name stays, as it is used all over upstream's code.
actual val Inter: FontFamily = FontFamily(
  Font(MR.fonts.atkinsonhyperlegible_regular.file),
  Font(MR.fonts.atkinsonhyperlegible_italic.file, style = FontStyle.Italic),
  Font(MR.fonts.atkinsonhyperlegible_bold.file, FontWeight.Bold),
  Font(MR.fonts.atkinsonhyperlegible_bold.file, FontWeight.SemiBold),
  Font(MR.fonts.atkinsonhyperlegible_regular.file, FontWeight.Medium),
  Font(MR.fonts.atkinsonhyperlegible_regular.file, FontWeight.Light)
)

actual val EmojiFont: FontFamily = if (desktopPlatform.isMac()) {
  FontFamily.Default
} else {
  FontFamily(
    Font(MRdesktopMain.fonts.notocoloremoji_regular.file),
    Font(MRdesktopMain.fonts.notocoloremoji_regular.file, style = FontStyle.Italic),
    Font(MRdesktopMain.fonts.notocoloremoji_regular.file, FontWeight.Bold),
    Font(MRdesktopMain.fonts.notocoloremoji_regular.file, FontWeight.SemiBold),
    Font(MRdesktopMain.fonts.notocoloremoji_regular.file, FontWeight.Medium),
    Font(MRdesktopMain.fonts.notocoloremoji_regular.file, FontWeight.Light)
  )
}
