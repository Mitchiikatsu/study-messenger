package chat.simplex.common.study

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Written by study/scripts/rebrand.mjs from design-tokens.json. Change that file, not this one.

class Stationery(
  val background: Color,
  val surface: Color,
  val ink: Color,
  val inkSoft: Color,
  val line: Color,
  val action: Color,
  val onAction: Color,
  val sent: Color,
  val onSent: Color,
  val sentQuote: Color,
  val received: Color,
  val onReceived: Color,
  val receivedQuote: Color,
  val focus: Color,
  val onFocus: Color,
  val rest: Color,
  val onRest: Color,
  val danger: Color,
)

val StationeryLight = Stationery(
  background = Color(0xFFF1F4F3),
  surface = Color(0xFFFFFFFF),
  ink = Color(0xFF14201D),
  inkSoft = Color(0xFF55645F),
  line = Color(0xFFCDD6D2),
  action = Color(0xFF2A46C8),
  onAction = Color(0xFFFFFFFF),
  sent = Color(0xFFFBEA74),
  onSent = Color(0xFF1E1B00),
  sentQuote = Color(0xFFF0DA4C),
  received = Color(0xFFFFFFFF),
  onReceived = Color(0xFF14201D),
  receivedQuote = Color(0xFFE7ECEA),
  focus = Color(0xFFC23A22),
  onFocus = Color(0xFFFFFFFF),
  rest = Color(0xFF1B7553),
  onRest = Color(0xFFFFFFFF),
  danger = Color(0xFFB3261E),
)

val StationeryDark = Stationery(
  background = Color(0xFF0F1514),
  surface = Color(0xFF1A2220),
  ink = Color(0xFFE6ECEA),
  inkSoft = Color(0xFF9DABA6),
  line = Color(0xFF33403C),
  action = Color(0xFFA3B4FF),
  onAction = Color(0xFF0D1A5C),
  sent = Color(0xFF4B4510),
  onSent = Color(0xFFFBF3C0),
  sentQuote = Color(0xFF5E5718),
  received = Color(0xFF212B28),
  onReceived = Color(0xFFE6ECEA),
  receivedQuote = Color(0xFF2D3936),
  focus = Color(0xFFFF8A72),
  onFocus = Color(0xFF3D0A00),
  rest = Color(0xFF6FD3A8),
  onRest = Color(0xFF00301D),
  danger = Color(0xFFFFB4AB),
)

object StationerySize {
  val title = 26.sp
  val card = 10.dp
  val control = 10.dp
  val bubble = 14.dp
  val bubbleTail = 4.dp
  val touch = 48.dp
  const val avatarPercent = 28f
}
