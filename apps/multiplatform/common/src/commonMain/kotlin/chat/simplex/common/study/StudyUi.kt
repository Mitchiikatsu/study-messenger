package chat.simplex.common.study

import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import chat.simplex.common.platform.ColumnWithScrollBar
import chat.simplex.common.ui.theme.*
import chat.simplex.common.views.helpers.generalGetString
import chat.simplex.res.*
import dev.icerock.moko.resources.compose.stringResource
import kotlinx.coroutines.delay
import java.time.*
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

// Small pieces shared by the study screens. Values come from design-tokens.json through StationeryTokens.

val stationery: Stationery @Composable get() = if (MaterialTheme.colors.isLight) StationeryLight else StationeryDark

val studyCardShape = RoundedCornerShape(StationerySize.card)
private val controlShape = RoundedCornerShape(StationerySize.control)

/** The time, updated each second while [active]. */
@Composable
fun studyClock(active: Boolean): Long {
  var now by remember { mutableStateOf(System.currentTimeMillis()) }
  LaunchedEffect(active) {
    now = System.currentTimeMillis()
    while (active) {
      delay(1000 - System.currentTimeMillis() % 1000)
      now = System.currentTimeMillis()
    }
  }
  return now
}

@Composable
fun StudyButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, quiet: Boolean = false, enabled: Boolean = true) {
  val c = stationery
  Box(
    modifier
      .heightIn(min = StationerySize.touch)
      .clip(controlShape)
      .then(if (quiet) Modifier.border(1.5.dp, c.line, controlShape) else Modifier.background(if (enabled) c.action else c.line))
      .clickable(enabled = enabled, role = androidx.compose.ui.semantics.Role.Button, onClick = onClick)
      .padding(horizontal = 16.dp, vertical = 10.dp),
    contentAlignment = Alignment.Center
  ) {
    Text(text, color = if (!enabled) c.inkSoft else if (quiet) c.action else c.onAction, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.body2, maxLines = 1, overflow = TextOverflow.Ellipsis)
  }
}

@Composable
fun SoftText(text: String, modifier: Modifier = Modifier, textAlign: TextAlign? = null, maxLines: Int = Int.MAX_VALUE) {
  Text(text, modifier, color = stationery.inkSoft, style = MaterialTheme.typography.body2, textAlign = textAlign, maxLines = maxLines, overflow = TextOverflow.Ellipsis)
}

@Composable
fun StudyHeading(text: String, modifier: Modifier = Modifier) {
  Text(text, modifier.padding(top = 24.dp, bottom = 8.dp), color = stationery.ink, style = MaterialTheme.typography.h3, fontWeight = FontWeight.Bold)
}

/** Text with a stroke of highlighter behind it. */
@Composable
fun Highlighted(text: String, modifier: Modifier = Modifier, maxLines: Int = 1) {
  val c = stationery
  Text(
    text,
    modifier.drawBehind { drawRoundRect(c.sent, Offset(0f, size.height * 0.12f), Size(size.width, size.height * 0.8f), androidx.compose.ui.geometry.CornerRadius(3.dp.toPx())) }.padding(horizontal = 6.dp),
    color = c.onSent, style = MaterialTheme.typography.body1, maxLines = maxLines, overflow = TextOverflow.Ellipsis
  )
}

/** A ruler with a mark per minute. Minutes that have passed fade. */
@Composable
fun Ruler(timer: StudyTimer, now: Long, tall: Boolean = false) {
  val c = stationery
  val color = if (timer.phase == TimerPhase.focus) c.focus else c.rest
  val total = ((timer.lengthMs + 59_999) / 60_000).toInt().coerceIn(1, 180)
  val left = minutesLeft(timer, now)
  val label = String.format(generalGetString(MR.strings.study_timer_left), left)
  Canvas(Modifier.fillMaxWidth().height(if (tall) 44.dp else 18.dp).semantics { contentDescription = label }) {
    val stroke = (if (tall) 3.dp else 2.dp).toPx().coerceAtMost(size.width / (total + 1) / 1.6f)
    drawRect(color, size = Size(size.width, 2.dp.toPx()))
    for (i in 0..total) {
      val x = i * (size.width - stroke) / total
      val length = size.height * if (i % 5 == 0) 0.88f else 0.44f
      drawRect(if (total - i > left) c.line else color, Offset(x, 0f), Size(stroke, length))
    }
  }
}

fun minutesLeft(timer: StudyTimer, now: Long): Int = ((timer.remaining(now) + 59_999) / 60_000).toInt()

@Composable
fun phaseLabel(timer: StudyTimer): String {
  val phase = when (timer.phase) {
    TimerPhase.idle -> stringResource(MR.strings.study_timer_idle)
    TimerPhase.focus -> String.format(stringResource(MR.strings.study_timer_focus), timer.round)
    TimerPhase.`break` -> stringResource(MR.strings.study_timer_break)
    TimerPhase.long -> stringResource(MR.strings.study_timer_long)
  }
  return if (timer.pausedMs != null) String.format(stringResource(MR.strings.study_timer_paused), phase) else phase
}

fun namesText(names: List<String>, max: Int = 3): String =
  names.take(max).joinToString(", ") + if (names.size > max) " +${names.size - max}" else ""

fun clockText(ms: Long): String = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).format(Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()))
fun dateTimeText(ms: Long): String = DateTimeFormatter.ofPattern("EEE d MMM").format(Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault())) + ", " + clockText(ms)

fun countdownText(ms: Long): String { val s = (ms + 999) / 1000; return "%d:%02d".format(s / 60, s % 60) }

@Composable
fun intervalText(days: Int): String = when (days) {
  0 -> stringResource(MR.strings.study_interval_today)
  1 -> stringResource(MR.strings.study_interval_day)
  else -> String.format(stringResource(MR.strings.study_interval_days), days)
}

/** Text fields that together make one command. */
@Composable
fun StudyForm(title: String, fields: List<String>, close: () -> Unit, optional: Int = 0, send: (List<String>) -> Unit) {
  val values = remember { fields.map { mutableStateOf("") } }
  ColumnWithScrollBar(Modifier.padding(horizontal = 16.dp)) {
    Text(title, Modifier.padding(vertical = 16.dp), style = MaterialTheme.typography.h2, fontWeight = FontWeight.Bold)
    fields.forEachIndexed { i, label ->
      OutlinedTextField(
        values[i].value, { values[i].value = it.take(300) }, Modifier.fillMaxWidth().padding(bottom = 12.dp), label = { Text(label) }, shape = controlShape,
        colors = TextFieldDefaults.outlinedTextFieldColors(focusedBorderColor = stationery.action, focusedLabelColor = stationery.action, unfocusedBorderColor = stationery.line, unfocusedLabelColor = stationery.inkSoft)
      )
    }
    StudyButton(stringResource(MR.strings.study_send), {
      send(values.map { it.value.replace('\n', ' ').trim() })
      close()
    }, Modifier.fillMaxWidth(), enabled = values.take(fields.size - optional).all { it.value.isNotBlank() })
  }
}

/** Seven days, highlighted when something was studied. */
@Composable
fun StudyWeek(data: StudyData) {
  val c = stationery
  val today = StudyStore.today()
  val monday = today - LocalDate.ofEpochDay(today.toLong()).dayOfWeek.value + 1
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    for (day in monday..monday + 6) {
      val did = day in data.days
      val name = LocalDate.ofEpochDay(day.toLong()).dayOfWeek.getDisplayName(java.time.format.TextStyle.NARROW, java.util.Locale.getDefault())
      Box(Modifier.weight(1f).clip(RoundedCornerShape(6.dp)).background(if (did) c.sent else c.surface).padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
        Text(name, color = if (did) c.onSent else c.ink, fontWeight = if (did) FontWeight.Bold else FontWeight.Normal)
      }
    }
  }
  val streak = StudyStore.streak()
  SoftText(when (streak) {
    0 -> stringResource(MR.strings.study_streak_none)
    1 -> stringResource(MR.strings.study_streak_day)
    else -> String.format(stringResource(MR.strings.study_streak), streak)
  }, Modifier.padding(top = 8.dp))
  val week = (monday..monday + 6).mapNotNull { data.days[it] }
  SoftText(String.format(stringResource(MR.strings.study_totals), week.sumOf { it.focusMin }, week.sumOf { it.reviews }))
}
