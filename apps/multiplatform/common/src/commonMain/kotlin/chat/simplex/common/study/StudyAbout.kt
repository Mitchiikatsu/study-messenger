package chat.simplex.common.study

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import chat.simplex.common.BuildConfigCommon
import chat.simplex.common.model.ChatInfo
import chat.simplex.common.platform.ColumnWithScrollBar
import chat.simplex.common.platform.chatModel
import chat.simplex.common.ui.theme.*
import chat.simplex.common.views.helpers.*
import chat.simplex.res.*
import dev.icerock.moko.resources.compose.painterResource
import dev.icerock.moko.resources.compose.stringResource
import kotlin.math.abs

@Composable
fun AboutAppView() {
  val uriHandler = LocalUriHandler.current
  ColumnWithScrollBar(Modifier.padding(horizontal = 16.dp)) {
    Image(painterResource(MR.images.logo), null, Modifier.padding(top = 24.dp, bottom = 12.dp).size(72.dp), contentScale = ContentScale.Crop)
    Text(stringResource(MR.strings.app_name), style = MaterialTheme.typography.h1, fontSize = StationerySize.title)
    Text(stringResource(MR.strings.about_based_on), Modifier.padding(top = 4.dp), fontWeight = FontWeight.Bold)
    SoftText(stringResource(MR.strings.about_not_affiliated), Modifier.padding(vertical = 12.dp))
    val source = BuildConfigCommon.SOURCE_URL
    LinkRow(stringResource(MR.strings.about_licence)) { uriHandler.openExternalLink("https://www.gnu.org/licenses/agpl-3.0.html") }
    if (source.isNotEmpty()) LinkRow(stringResource(MR.strings.about_source)) { uriHandler.openExternalLink(source) }
    else SoftText(stringResource(MR.strings.about_source_missing), Modifier.padding(vertical = 14.dp))
    LinkRow(stringResource(MR.strings.about_upstream)) { uriHandler.openExternalLink("https://github.com/simplex-chat/simplex-chat") }
    Spacer(Modifier.height(32.dp))
  }
}

@Composable
private fun LinkRow(text: String, open: () -> Unit) {
  Divider(color = stationery.line)
  Box(Modifier.fillMaxWidth().heightIn(min = StationerySize.touch).clickable(onClick = open), contentAlignment = Alignment.CenterStart) {
    Text(text, color = stationery.action)
  }
}

/** A coloured square with the first letter, for chats without a picture. Returns false when it does not apply. */
@Composable
fun LetterAvatar(chatInfo: ChatInfo, size: Dp, modifier: Modifier): Boolean {
  if (chatInfo.image != null || (chatInfo !is ChatInfo.Direct && chatInfo !is ChatInfo.Group)) return false
  val name = chatInfo.displayName.trim()
  if (name.isEmpty()) return false
  val letter = String(Character.toChars(name.codePointAt(0))).uppercase()
  val c = stationery
  val (back, front) = listOf(c.action to c.onAction, c.focus to c.onFocus, c.rest to c.onRest, c.sent to c.onSent)[abs(name.hashCode() % 4)]
  Box(modifier.size(size), contentAlignment = Alignment.Center) {
    Box(Modifier.size(size).clip(androidx.compose.foundation.shape.RoundedCornerShape(StationerySize.avatarPercent.toInt())).background(back), contentAlignment = Alignment.Center) {
      Text(letter, color = front, fontWeight = FontWeight.Bold, fontSize = with(androidx.compose.ui.platform.LocalDensity.current) { (size * 0.42f).toSp() }, maxLines = 1)
    }
  }
  return true
}

/** The running timer, under a chat in the list. */
@Composable
fun StudyChip(chat: chat.simplex.common.model.Chat) {
  if (chat.chatInfo !is ChatInfo.Group) return
  val timer = StudyStore.latest(StudyStore.chatKey(chat.remoteHostId, chat.chatInfo), StudyKind.timer)?.body?.toTimer() ?: return
  val now = studyClock(timer.running)
  if (timer.phase == TimerPhase.idle || (timer.running && timer.remaining(now) == 0L)) return
  Text(
    "${phaseLabel(timer)}. ${String.format(stringResource(MR.strings.study_timer_left), minutesLeft(timer, now))}",
    color = if (timer.phase == TimerPhase.focus) stationery.focus else stationery.rest, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis
  )
}
