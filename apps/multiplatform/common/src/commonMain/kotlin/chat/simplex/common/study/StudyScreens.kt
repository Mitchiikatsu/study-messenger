package chat.simplex.common.study

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.*
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import chat.simplex.common.model.*
import chat.simplex.common.platform.*
import chat.simplex.common.ui.theme.*
import chat.simplex.common.views.chat.item.sendCommandMsg
import chat.simplex.common.views.helpers.*
import chat.simplex.res.*
import dev.icerock.moko.resources.compose.painterResource
import dev.icerock.moko.resources.compose.stringResource

/** A chat with study data in it: what to show, and how to act on it. Every action is an ordinary command message. */
class StudyChat(private val chatsCtx: ChatModel.ChatsContext, val chat: Chat) {
  val key = StudyStore.chatKey(chat.remoteHostId, chat.chatInfo)
  val me = StudyStore.myName(chat.chatInfo)
  val canSend get() = chat.chatInfo.sendMsgEnabled
  fun send(command: String) = sendCommandMsg(chatsCtx, chat, command)
}

private fun openStudy(s: StudyChat) {
  ModalManager.end.showModalCloseable { StudyScreen(s) }
}

private fun openReview(s: StudyChat, deckId: String) = ModalManager.end.showModalCloseable { close -> ReviewScreen(s, deckId, close) }

private fun openForm(title: String, fields: List<String>, optional: Int = 0, send: (List<String>) -> Unit) =
  ModalManager.end.showModalCloseable { close -> StudyForm(title, fields, close, optional, send) }

/** Whether the pinned study bar shows above this chat. */
@Composable
fun hasStudyHeader(chatsCtx: ChatModel.ChatsContext, chatInfo: ChatInfo, rhId: Long?): Boolean =
  chatsCtx.secondaryContextFilter == null && chatInfo is ChatInfo.Group && StudyStore.hasRoom(StudyStore.chatKey(rhId, chatInfo))

val studyHeaderHeight: Dp @Composable get() = 104.dp * fontSizeSqrtMultiplier

/** The pinned bar: topic, goal, and the minutes left. */
@Composable
fun StudyHeader(chatsCtx: ChatModel.ChatsContext, chat: Chat) {
  val s = remember(chat.id, chat.remoteHostId) { StudyChat(chatsCtx, chat) }
  val c = stationery
  val room = StudyStore.latest(s.key, StudyKind.room)?.room()
  val timer = StudyStore.latest(s.key, StudyKind.timer)?.body?.toTimer()
  val now = studyClock(timer?.running == true)
  Column(Modifier.fillMaxWidth().height(studyHeaderHeight).background(c.surface).clickable(onClickLabel = stringResource(MR.strings.study_open)) { openStudy(s) }) {
    Column(Modifier.weight(1f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.Center) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
          Text(room?.topic?.ifEmpty { null } ?: stringResource(MR.strings.study_no_topic), color = c.ink, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
          if (!room?.goal.isNullOrEmpty()) Highlighted(room!!.goal)
        }
        if (timer != null && timer.phase != TimerPhase.idle && s.canSend && s.me !in timer.people)
          StudyButton(stringResource(MR.strings.study_join), { s.send("/timer join") })
      }
      Spacer(Modifier.height(6.dp))
      if (timer != null && timer.phase != TimerPhase.idle) {
        Ruler(timer, now)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          SoftText(phaseLabel(timer), Modifier.weight(1f), maxLines = 1)
          SoftText(String.format(stringResource(MR.strings.study_timer_left), minutesLeft(timer, now)), maxLines = 1)
        }
      } else {
        val names = room?.studying.orEmpty()
        SoftText(if (names.isEmpty()) stringResource(MR.strings.study_nobody) else String.format(stringResource(MR.strings.study_studying_now), namesText(names)), maxLines = 1)
      }
    }
    Divider(color = c.line)
  }
}

/** The whole study room, in one scrolling page. */
@Composable
fun StudyScreen(s: StudyChat) {
  val c = stationery
  val room = StudyStore.latest(s.key, StudyKind.room)?.room()
  val timer = StudyStore.latest(s.key, StudyKind.timer)?.body?.toTimer()
  val topic = stringResource(MR.strings.study_topic)
  val goal = stringResource(MR.strings.study_goal)
  ColumnWithScrollBar(Modifier.padding(horizontal = 16.dp)) {
    Text(room?.topic?.ifEmpty { null } ?: stringResource(MR.strings.study_no_topic), Modifier.padding(top = 8.dp), style = MaterialTheme.typography.h1, fontSize = StationerySize.title)
    if (!room?.goal.isNullOrEmpty()) Highlighted(room!!.goal, Modifier.padding(top = 8.dp), maxLines = 3)
    val studying = room?.studying.orEmpty()
    val active = (studying + timer?.people.orEmpty()).distinct()
    SoftText(if (active.isEmpty()) stringResource(MR.strings.study_nobody) else String.format(stringResource(MR.strings.study_studying_now), namesText(active, 8)), Modifier.padding(vertical = 8.dp))
    if (s.canSend) {
      ButtonRow {
        if (s.me in studying) StudyButton(stringResource(MR.strings.study_i_stopped), { s.send("/out") }, quiet = true)
        else if (s.me !in active) StudyButton(stringResource(MR.strings.study_i_am_studying), { s.send("/in") })
        StudyButton(stringResource(MR.strings.study_set_topic), { openForm(topic, listOf(topic)) { s.send("/topic ${it[0]}") } }, quiet = true)
        StudyButton(stringResource(MR.strings.study_set_goal), { openForm(goal, listOf(goal)) { s.send("/goal ${it[0]}") } }, quiet = true)
      }
    }
    TimerSection(s, timer)
    DeckSection(s)
    DueSection(s)
    NotesSection(s, StudyKind.questions)
    NotesSection(s, StudyKind.notes)
    StudyHeading(stringResource(MR.strings.study_your_week))
    StudyWeek(StudyStore.data)
    Spacer(Modifier.height(48.dp).navigationBarsPadding())
  }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ButtonRow(content: @Composable FlowRowScope.() -> Unit) =
  FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)

@Composable
private fun TimerSection(s: StudyChat, timer: StudyTimer?) {
  StudyHeading(stringResource(MR.strings.study_timer))
  if (timer == null || timer.phase == TimerPhase.idle) {
    SoftText(stringResource(MR.strings.study_timer_idle), Modifier.padding(bottom = 8.dp))
    if (s.canSend) ButtonRow {
      StudyButton(String.format(stringResource(MR.strings.study_timer_start), 25), { s.send("/timer start") })
      StudyButton(String.format(stringResource(MR.strings.study_timer_start), 50), { s.send("/timer start 50 10") }, quiet = true)
      val fields = listOf(stringResource(MR.strings.study_timer_focus_minutes), stringResource(MR.strings.study_timer_break_minutes))
      val title = stringResource(MR.strings.study_timer)
      StudyButton(stringResource(MR.strings.study_timer_other), { openForm(title, fields) { s.send("/timer start ${it[0]} ${it[1]}") } }, quiet = true)
    }
    return
  }
  val now = studyClock(timer.running)
  Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
    SoftText(phaseLabel(timer))
    Text(countdownText(timer.remaining(now)), style = TextStyle(fontFamily = MaterialTheme.typography.body1.fontFamily, fontFeatureSettings = "tnum", fontSize = 72.sp, fontWeight = FontWeight.Bold, color = stationery.ink))
    Spacer(Modifier.height(12.dp))
    Ruler(timer, now, tall = true)
    if (timer.running) SoftText(String.format(stringResource(when (timer.phase) {
      TimerPhase.focus -> MR.strings.study_timer_focus_until
      TimerPhase.`break` -> MR.strings.study_timer_break_until
      else -> MR.strings.study_timer_long_until
    }), clockText(timer.endsAt)), Modifier.padding(top = 8.dp))
    if (timer.people.isNotEmpty()) SoftText(String.format(stringResource(MR.strings.study_timer_with), namesText(timer.people, 8)), Modifier.padding(top = 4.dp), textAlign = TextAlign.Center)
  }
  if (s.canSend) {
    Spacer(Modifier.height(16.dp))
    ButtonRow {
      if (s.me in timer.people) StudyButton(stringResource(MR.strings.study_leave), { s.send("/timer leave") }, quiet = true)
      else StudyButton(stringResource(MR.strings.study_join), { s.send("/timer join") })
      if (timer.pausedMs == null) StudyButton(stringResource(MR.strings.study_pause), { s.send("/timer pause") }, quiet = true)
      else StudyButton(stringResource(MR.strings.study_resume), { s.send("/timer resume") })
      StudyButton(stringResource(MR.strings.study_skip), { s.send("/timer skip") }, quiet = true)
      StudyButton(stringResource(MR.strings.study_stop), { s.send("/timer stop") }, quiet = true)
    }
  }
}

@Composable
private fun DeckSection(s: StudyChat) {
  val deckLabel = stringResource(MR.strings.study_deck)
  val addLabel = stringResource(MR.strings.study_add_card)
  val loadLabel = stringResource(MR.strings.study_load_deck)
  val cardFields = listOf(deckLabel, stringResource(MR.strings.study_front), stringResource(MR.strings.study_back))
  StudyHeading(stringResource(MR.strings.study_decks))
  val decks = StudyStore.decks(s.key)
  if (decks.isEmpty()) SoftText(stringResource(MR.strings.study_no_decks), Modifier.padding(bottom = 8.dp))
  decks.forEach { DeckRow(s, it) }
  if (s.canSend) ButtonRow {
    StudyButton(addLabel, { openForm(addLabel, cardFields) { v -> s.send("/card " + v.joinToString(" | ") { it.replace('|', '/') }) } }, quiet = true)
    StudyButton(loadLabel, { openForm(loadLabel, listOf(deckLabel)) { s.send("/deck ${it[0]}") } }, quiet = true)
  }
}

@Composable
private fun DeckRow(s: StudyChat, deck: StudyDeck) {
  val left = StudyStore.dueCards(s.key, deck).size
  Column(Modifier.fillMaxWidth().padding(bottom = 12.dp).clip(studyCardShape).background(stationery.surface).padding(12.dp)) {
    Text(deck.name, fontWeight = FontWeight.Bold)
    SoftText(String.format(stringResource(MR.strings.study_deck_count), deck.cards.size, left), Modifier.padding(bottom = 8.dp))
    ButtonRow {
      StudyButton(stringResource(MR.strings.study_review), { openReview(s, deck.id) }, enabled = left > 0)
      if (s.canSend) {
        StudyButton(stringResource(MR.strings.study_quiz_group), { s.send("/quiz ${deck.name}") }, quiet = true)
        StudyButton(stringResource(MR.strings.study_refresh), { s.send("/deck ${deck.name}") }, quiet = true)
      }
    }
  }
}

@Composable
private fun DueSection(s: StudyChat) {
  val addLabel = stringResource(MR.strings.study_add_due)
  val fields = listOf(stringResource(MR.strings.study_due_title), stringResource(MR.strings.study_due_date), stringResource(MR.strings.study_due_time))
  StudyHeading(stringResource(MR.strings.study_due))
  val items = StudyStore.latest(s.key, StudyKind.due)?.dueItems().orEmpty()
  if (items.isEmpty()) SoftText(stringResource(MR.strings.study_no_due), Modifier.padding(bottom = 8.dp))
  items.forEach { DueRow(s, it) }
  if (s.canSend) ButtonRow {
    StudyButton(addLabel, { openForm(addLabel, fields, optional = 1) { (title, date, time) -> s.send("/due $date ${if (time.isEmpty()) "" else "$time "}$title") } }, quiet = true)
    StudyButton(stringResource(MR.strings.study_refresh), { s.send("/due") }, quiet = true)
  }
}

@Composable
private fun DueRow(s: StudyChat, item: DueItem) {
  val c = stationery
  Divider(color = c.line)
  Row(Modifier.fillMaxWidth().heightIn(min = StationerySize.touch), verticalAlignment = Alignment.CenterVertically) {
    Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
      Text(item.title, fontWeight = FontWeight.Bold)
      SoftText(dateTimeText(item.at))
    }
    val soon = item.at - STUDY_REMINDER_MS > System.currentTimeMillis()
    if (soon && !item.done) {
      val on = StudyStore.hasReminder(s.key, item)
      IconButton({
        StudyStore.setReminder(s.key, item, !on)
        setStudyReminder("${s.key}/${item.id}", if (on) null else item.at - STUDY_REMINDER_MS, item.title)
      }, Modifier.semantics { toggleableState = ToggleableState(on) }) {
        Icon(painterResource(if (on) MR.images.ic_notifications else MR.images.ic_notifications_off), String.format(stringResource(MR.strings.study_remind_me), item.title), tint = if (on) c.action else c.inkSoft)
      }
    }
    if (item.done) Icon(painterResource(MR.images.ic_check_circle_filled), stringResource(MR.strings.study_done), Modifier.padding(12.dp), tint = c.rest)
    else if (s.canSend) IconButton({ s.send("/done ${item.id}") }) {
      Icon(painterResource(MR.images.ic_check_circle), String.format(stringResource(MR.strings.study_mark_done), item.title), tint = c.inkSoft)
    }
  }
}

@Composable
private fun NotesSection(s: StudyChat, kind: StudyKind) {
  val questions = kind == StudyKind.questions
  val addLabel = stringResource(if (questions) MR.strings.study_add_question else MR.strings.study_add_note)
  StudyHeading(stringResource(if (questions) MR.strings.study_questions else MR.strings.study_notes))
  StudyStore.latest(s.key, kind)?.notes().orEmpty().filter { !questions || it.open }.forEach { note ->
    Row(Modifier.fillMaxWidth().padding(bottom = 8.dp).clip(studyCardShape).background(stationery.surface).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
      Column(Modifier.weight(1f)) {
        androidx.compose.foundation.text.selection.SelectionContainer { Text(note.text) }
        SoftText(String.format(stringResource(MR.strings.study_by), note.by))
      }
      if (questions && s.canSend) StudyButton(stringResource(MR.strings.study_solved), { s.send("/solved ${note.id}") }, quiet = true)
    }
  }
  if (s.canSend) ButtonRow {
    StudyButton(addLabel, { openForm(addLabel, listOf(addLabel)) { s.send((if (questions) "/ask " else "/note ") + it[0]) } }, quiet = true)
    StudyButton(stringResource(MR.strings.study_refresh), { s.send(if (questions) "/questions" else "/notes") }, quiet = true)
  }
}

/** Flashcards. The grades stay on this device. */
@Composable
fun ReviewScreen(s: StudyChat, deckId: String, close: () -> Unit) {
  val deck = StudyStore.decks(s.key).find { it.id == deckId }
  // The order is fixed when the screen opens. "Again" puts a card at the end.
  val queue = remember { mutableStateListOf<StudyCard>().apply { if (deck != null) addAll(StudyStore.dueCards(s.key, deck).shuffled()) } }
  var shown by remember { mutableStateOf(false) }
  val c = stationery
  val card = queue.firstOrNull()
  ColumnWithScrollBar(Modifier.padding(horizontal = 16.dp)) {
    if (card == null) {
      Text(stringResource(MR.strings.study_review_done), Modifier.padding(top = 24.dp), style = MaterialTheme.typography.h1, fontSize = StationerySize.title)
      SoftText(stringResource(MR.strings.study_review_next), Modifier.padding(vertical = 12.dp))
      StudyHeading(stringResource(MR.strings.study_your_week))
      StudyWeek(StudyStore.data)
      Spacer(Modifier.height(24.dp))
      StudyButton(stringResource(MR.strings.study_done), close, Modifier.fillMaxWidth())
      return@ColumnWithScrollBar
    }
    Text(deck?.name ?: "", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.h1, fontSize = StationerySize.title)
    SoftText(String.format(stringResource(MR.strings.study_cards_left), queue.size))
    Column(Modifier.fillMaxWidth().padding(vertical = 20.dp).heightIn(min = 236.dp).clip(studyCardShape).background(c.surface).clickable(enabled = !shown) { shown = true }) {
      Text(card.front, Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 14.dp), style = MaterialTheme.typography.h3, fontWeight = FontWeight.Bold)
      Divider(color = c.focus, thickness = 2.dp)
      AnimatedVisibility(shown, enter = fadeIn(tween(200)), exit = ExitTransition.None) {
        Text(card.back, Modifier.fillMaxWidth().padding(16.dp).semantics { liveRegion = LiveRegionMode.Polite }, fontSize = 18.sp)
      }
    }
    if (!shown) {
      StudyButton(stringResource(MR.strings.study_show_answer), { shown = true }, Modifier.fillMaxWidth())
      return@ColumnWithScrollBar
    }
    SoftText(stringResource(MR.strings.study_how_well), Modifier.fillMaxWidth().padding(bottom = 10.dp), textAlign = TextAlign.Center)
    val today = StudyStore.today()
    val state = StudyStore.cardState(s.key, card, today)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      listOf(Grade.again to MR.strings.study_again, Grade.hard to MR.strings.study_hard, Grade.good to MR.strings.study_good, Grade.easy to MR.strings.study_easy).forEach { (grade, label) ->
        val pick = grade == Grade.good
        Column(
          Modifier.weight(1f).clip(RoundedCornerShape(StationerySize.control)).background(if (pick) c.action else c.surface)
            .clickable(role = Role.Button) {
              StudyStore.grade(s.key, card, grade)
              queue.removeAt(0)
              if (grade == Grade.again) queue.add(card)
              shown = false
            }.padding(vertical = 9.dp),
          horizontalAlignment = Alignment.CenterHorizontally
        ) {
          Text(stringResource(label), color = if (pick) c.onAction else c.ink, fontWeight = FontWeight.Bold, maxLines = 1)
          Text(intervalText(review(state, grade, today).interval), color = if (pick) c.onAction else c.inkSoft, fontSize = 12.sp, maxLines = 1)
        }
      }
    }
    Spacer(Modifier.height(32.dp).navigationBarsPadding())
  }
}

/**
 * Draws a study message inside its bubble. Returns false when the message has to be shown as text:
 * it is not from a trusted sender, not valid, or has been replaced by a newer one.
 */
@Composable
fun StudyMessage(chatsCtx: ChatModel.ChatsContext, chat: Chat, item: ChatItem): Boolean {
  val study = remember(item.id, item.content) { StudyStore.trusted(chat.chatInfo, item) } ?: return false
  val s = remember(chat.id, chat.remoteHostId) { StudyChat(chatsCtx, chat) }
  if (!StudyStore.isLatest(s.key, study)) return false
  when (study.kind) {
    StudyKind.quiz -> QuizCard(s, study)
    StudyKind.timer -> {
      val timer = study.body.toTimer()
      if (timer.phase == TimerPhase.idle) return false
      TimerCard(s, timer)
    }
    StudyKind.deck -> {
      val deck = StudyStore.decks(s.key).find { it.id == study.id } ?: return false
      Column(Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 20.dp)) {
        Text(deck.name, fontWeight = FontWeight.Bold)
        val left = StudyStore.dueCards(s.key, deck).size
        SoftText(String.format(stringResource(MR.strings.study_deck_count), deck.cards.size, left), Modifier.padding(bottom = 8.dp))
        StudyButton(stringResource(MR.strings.study_review), { openReview(s, deck.id) }, enabled = left > 0)
      }
    }
    StudyKind.due -> {
      if (study.body.string("remind") != null) return false
      val items = study.dueItems()
      if (items.isEmpty()) return false
      Column(Modifier.widthIn(max = 420.dp).padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 20.dp)) {
        Text(stringResource(MR.strings.study_due), Modifier.padding(bottom = 6.dp), fontWeight = FontWeight.Bold)
        items.take(5).forEach { DueRow(s, it) }
      }
    }
    else -> return false
  }
  return true
}

@Composable
private fun TimerCard(s: StudyChat, timer: StudyTimer) {
  val now = studyClock(timer.running)
  Column(Modifier.widthIn(max = 420.dp).padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 20.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
      Text(phaseLabel(timer), Modifier.weight(1f), fontWeight = FontWeight.Bold)
      SoftText(String.format(stringResource(MR.strings.study_timer_left), minutesLeft(timer, now)))
    }
    Spacer(Modifier.height(8.dp))
    Ruler(timer, now)
    if (timer.people.isNotEmpty()) SoftText(String.format(stringResource(MR.strings.study_timer_with), namesText(timer.people)))
    if (s.canSend && s.me !in timer.people) StudyButton(stringResource(MR.strings.study_join), { s.send("/timer join") }, Modifier.padding(top = 8.dp))
  }
}

@Composable
private fun QuizCard(s: StudyChat, study: Study) {
  val quiz = study.quiz()
  val c = stationery
  val now = studyClock(!quiz.closed && quiz.closesAt > System.currentTimeMillis())
  val seconds = ((quiz.closesAt - now + 999) / 1000).coerceAtLeast(0).toInt()
  val open = !quiz.closed && seconds > 0
  val mine = StudyStore.answer(s.key, study.id)
  Column(Modifier.widthIn(max = 420.dp).padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 20.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
    SoftText(
      if (open) String.format(stringResource(MR.strings.study_quiz_seconds), seconds)
      else if (quiz.closed) String.format(stringResource(MR.strings.study_quiz_answered), quiz.answered)
      else stringResource(MR.strings.study_quiz_closed)
    )
    Text(quiz.question, fontWeight = FontWeight.Bold)
    quiz.options.forEachIndexed { i, option ->
      val right = quiz.closed && quiz.correct == i
      val edge = if (right) c.rest else if (mine == i) c.action else c.line
      Row(
        Modifier.fillMaxWidth().heightIn(min = StationerySize.touch).clip(RoundedCornerShape(8.dp)).border(if (right || mine == i) 2.dp else 1.5.dp, edge, RoundedCornerShape(8.dp))
          .selectable(mine == i, enabled = open && s.canSend, role = Role.RadioButton) {
            StudyStore.setAnswer(s.key, study.id, i)
            s.send("/a ${'A' + i}")
          }.padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)
      ) {
        Text("${'A' + i}", color = if (right) c.rest else c.action, fontWeight = FontWeight.Bold)
        Text(option, Modifier.weight(1f))
        if (right) Icon(painterResource(MR.images.ic_check_filled), null, tint = c.rest)
      }
    }
    if (quiz.closed) quiz.scores.take(10).forEach { SoftText(String.format(stringResource(MR.strings.study_quiz_points), it.name, it.points)) }
  }
}

/** In Settings: how to start, and this device's own numbers. */
@Composable
fun StudyGroupsView() {
  ColumnWithScrollBar(Modifier.padding(horizontal = 16.dp)) {
    Text(stringResource(MR.strings.study_groups), Modifier.padding(top = 8.dp), style = MaterialTheme.typography.h1, fontSize = StationerySize.title)
    StudyHeading(stringResource(MR.strings.study_your_week))
    StudyWeek(StudyStore.data)
    StudyHeading(stringResource(MR.strings.study_setup_title))
    listOf(MR.strings.study_setup_1, MR.strings.study_setup_2, MR.strings.study_setup_3).forEachIndexed { i, step ->
      Row(Modifier.padding(vertical = 6.dp)) {
        Text("${i + 1}", Modifier.width(24.dp), color = stationery.action, fontWeight = FontWeight.Bold)
        Text(stringResource(step), Modifier.weight(1f))
      }
    }
    SoftText(stringResource(MR.strings.study_setup_note), Modifier.padding(top = 12.dp, bottom = 48.dp))
  }
}
