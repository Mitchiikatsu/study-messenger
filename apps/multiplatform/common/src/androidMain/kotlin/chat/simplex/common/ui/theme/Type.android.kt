package chat.simplex.common.ui.theme

import androidx.compose.ui.text.font.*
import chat.simplex.res.*

// STUDY: the app's typeface is Atkinson Hyperlegible. The name stays, as it is used all over upstream's code.
actual val Inter: FontFamily = FontFamily(
  Font(MR.fonts.atkinsonhyperlegible_regular.fontResourceId),
  Font(MR.fonts.atkinsonhyperlegible_italic.fontResourceId, style = FontStyle.Italic),
  Font(MR.fonts.atkinsonhyperlegible_bold.fontResourceId, FontWeight.Bold),
  Font(MR.fonts.atkinsonhyperlegible_bold.fontResourceId, FontWeight.SemiBold),
  Font(MR.fonts.atkinsonhyperlegible_regular.fontResourceId, FontWeight.Medium),
  Font(MR.fonts.atkinsonhyperlegible_regular.fontResourceId, FontWeight.Light)
)

actual val EmojiFont: FontFamily = FontFamily.Default
