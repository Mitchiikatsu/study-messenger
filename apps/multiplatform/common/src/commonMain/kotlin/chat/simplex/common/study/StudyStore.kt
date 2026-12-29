package chat.simplex.common.study

import androidx.compose.runtime.*
import chat.simplex.common.model.*
import chat.simplex.common.platform.*
import kotlinx.coroutines.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import java.io.File
import java.time.LocalDate

@Serializable
data class StoredStudy(val kind: StudyKind, val id: String, val rev: Long, val at: Long, val body: JsonObject)

@Serializable
data class DayLog(val focusMin: Int = 0, val sessions: Int = 0, val reviews: Int = 0, val quizzes: Int = 0)

@Serializable
data class StudyData(
  /** chat -> object -> its latest version. The bot's messages can be further back than the messages the app has loaded. */
  val chats: Map<String, Map<String, StoredStudy>> = emptyMap(),
  /** chat/card -> progress */
  val cards: Map<String, CardState> = emptyMap(),
  val days: Map<Int, DayLog> = emptyMap(),
  /** quiz question -> what I answered */
  val answers: Map<String, Int> = emptyMap(),
  /** deadlines with a reminder on this device */
  val reminders: Set<String> = emptySet(),
  /** profiles that were given the group's servers, with those servers */
  val servers: Set<String> = emptySet(),
)

/**
 * Study state on this device. Nothing here is ever sent.
 * The file holds text from messages, so it is encrypted with a key from the system's key store, as the database passphrase is.
 */
object StudyStore {
  private const val KEY_ALIAS = "studyData"
  private const val MAX_OBJECTS = 80
  private val json = Json { ignoreUnknownKeys = true }
  private val file get() = File(dataDir, "study.bin")
  private val state by lazy { mutableStateOf(read()) }
  private var saving: Job? = null

  val data: StudyData get() = state.value

  private fun read(): StudyData = runCatching {
    if (!file.exists()) return StudyData()
    val bytes = file.readBytes()
    val ivSize = bytes[0].toInt()
    val text = cryptor.decryptData(bytes.copyOfRange(1 + ivSize, bytes.size), bytes.copyOfRange(1, 1 + ivSize), KEY_ALIAS)
    json.decodeFromString<StudyData>(text!!)
  }.getOrElse {
    Log.e(TAG, "StudyStore: starting empty, ${it::class.simpleName}")
    StudyData()
  }

  private fun update(change: (StudyData) -> StudyData) {
    val next = change(state.value)
    if (next == state.value) return
    state.value = next
    saving?.cancel()
    saving = CoroutineScope(Dispatchers.IO).launch {
      delay(300)
      save(next)
    }
  }

  private fun save(data: StudyData) = runCatching {
    val (bytes, iv) = cryptor.encryptText(json.encodeToString(StudyData.serializer(), data), KEY_ALIAS)
    val tmp = File(dataDir, "study.bin.tmp")
    tmp.writeBytes(byteArrayOf(iv.size.toByte()) + iv + bytes)
    if (!tmp.renameTo(file)) {
      file.delete()
      tmp.renameTo(file)
    }
  }.onFailure { Log.e(TAG, "StudyStore: not saved, ${it::class.simpleName}") }

  /** Called when the app's database is deleted, also by the self-destruct passcode. */
  fun wipe() {
    pendingReminders().forEach { (id, item) -> setStudyReminder(id, null, item.title) }
    saving?.cancel()
    state.value = StudyData()
    file.delete()
    File(dataDir, "study.bin.tmp").delete()
    cryptor.deleteKey(KEY_ALIAS)
  }

  fun userKey(rhId: Long?, userId: Long?): String = "${rhId ?: 0}/${userId ?: 0}/"
  fun chatKey(rhId: Long?, chatId: String): String = userKey(rhId, chatModel.currentUser.value?.userId) + chatId
  fun chatKey(rhId: Long?, chatInfo: ChatInfo): String = chatKey(rhId, chatInfo.id)

  /**
   * Everything about a chat, or about all chats of a profile when the key ends with a slash.
   * Without [progress] only what messages said is removed.
   */
  fun forget(key: String, progress: Boolean = true) {
    pendingReminders().forEach { (id, item) -> if (isIn(id, key)) setStudyReminder(id, null, item.title) }
    update { it.without(key, progress) }
  }

  internal fun StudyData.without(key: String, progress: Boolean) = copy(
    chats = chats.filterKeys { !isIn(it, key) },
    reminders = reminders.filter { !isIn(it, key) }.toSet(),
    servers = servers.filter { !isIn(it, key) }.toSet(),
    cards = if (progress) cards.filterKeys { !isIn(it, key) } else cards,
    answers = if (progress) answers.filterKeys { !isIn(it, key) } else answers
  )

  private fun isIn(key: String, parent: String) = key == parent || key.startsWith(if (parent.endsWith("/")) parent else "$parent/")

  /** The study data of a message, if its sender is allowed to send any. */
  fun trusted(chatInfo: ChatInfo, item: ChatItem): Study? {
    val mc = item.content.msgContent as? MsgContent.MCUnknown ?: return null
    if (item.meta.itemDeleted != null) return null
    val dir = item.chatDir
    val allowed = when {
      dir is CIDirection.GroupRcv -> dir.groupMember.memberRole >= GroupMemberRole.Moderator
      dir is CIDirection.DirectRcv && chatInfo is ChatInfo.Direct -> chatInfo.contact.isBot
      else -> false
    }
    return if (allowed) parseStudy(mc.json) else null
  }

  /** Remembers what a message says. Call on the main thread. */
  fun onItems(rhId: Long?, chatInfo: ChatInfo, items: List<ChatItem>) {
    val studies = items.mapNotNull { trusted(chatInfo, it) }
    if (studies.isEmpty()) return
    val key = chatKey(rhId, chatInfo)
    val me = myName(chatInfo)
    update { d -> studies.fold(d) { acc, s -> acc.with(key, s, me, System.currentTimeMillis()) } }
  }

  /** Decks come in parts, so each part is an object of its own. */
  private fun objectKey(s: Study): String =
    if (s.kind == StudyKind.deck) "deck/${s.id}/${s.body.int("part") ?: 1}" else if (s.kind == StudyKind.quiz) "quiz/${s.id}" else s.kind.name

  internal fun StudyData.with(chat: String, s: Study, me: String, now: Long): StudyData {
    val known = chats[chat].orEmpty()
    val old = known[objectKey(s)]
    if (old != null && !s.newerThan(old.study())) return this
    val kept = (known + (objectKey(s) to StoredStudy(s.kind, s.id, s.rev, s.at, s.body))).let { all ->
      if (all.size <= MAX_OBJECTS) all else all.entries.sortedByDescending { it.value.at }.take(MAX_OBJECTS).associate { it.toPair() }
    }
    val next = copy(chats = chats + (chat to kept))
    // A focus round that ended while I was taking part counts for me. Skipped rounds end early and do not.
    if (s.kind != StudyKind.timer || old == null) return next
    val before = old.body.toTimer()
    val finished = before.phase == TimerPhase.focus && before.running && me in before.people && s.id == old.id &&
        s.body.toTimer().phase != TimerPhase.focus && s.at >= before.endsAt - 1000
    return if (finished) next.logged(dayOf(before.endsAt)) { it.copy(focusMin = it.focusMin + before.focusMin, sessions = it.sessions + 1) } else next
  }

  private fun StudyData.logged(day: Int, change: (DayLog) -> DayLog) = copy(days = days + (day to change(days[day] ?: DayLog())))

  private fun StoredStudy.study() = Study(kind, id, rev, at, body)

  fun today(): Int = LocalDate.now().toEpochDay().toInt()
  private fun dayOf(ms: Long): Int = java.time.Instant.ofEpochMilli(ms).atZone(java.time.ZoneId.systemDefault()).toLocalDate().toEpochDay().toInt()

  fun myName(chatInfo: ChatInfo): String =
    if (chatInfo is ChatInfo.Group) chatInfo.groupInfo.membership.memberProfile.displayName else chatModel.currentUser.value?.displayName ?: ""

  // What the screens read

  fun latest(chat: String, kind: StudyKind): Study? = data.chats[chat]?.get(kind.name)?.study()

  fun isLatest(chat: String, s: Study): Boolean = data.chats[chat]?.get(objectKey(s))?.let { it.at == s.at && it.rev == s.rev } == true

  fun hasRoom(chat: String): Boolean = data.chats[chat]?.isNotEmpty() == true

  /** Decks of which every part has arrived. */
  fun decks(chat: String): List<StudyDeck> = data.chats[chat].orEmpty().values.filter { it.kind == StudyKind.deck }
    .groupBy { it.id }
    .mapNotNull { (id, parts) ->
      val rev = parts.maxOf { it.rev }
      val current = parts.filter { it.rev == rev }.sortedBy { it.body.int("part") ?: 1 }
      if (current.size == (current.first().body.int("parts") ?: 1)) StudyDeck(id, current.first().body.text("name"), current.flatMap { it.study().cards() }) else null
    }
    .sortedBy { it.name.lowercase() }

  private fun cardKey(chat: String, card: StudyCard) = "$chat/${card.id}"

  fun cardState(chat: String, card: StudyCard, today: Int = today()): CardState = data.cards[cardKey(chat, card)] ?: newCard(today)

  fun dueCards(chat: String, deck: StudyDeck, today: Int = today()): List<StudyCard> = deck.cards.filter { cardState(chat, it, today).due <= today }

  fun grade(chat: String, card: StudyCard, grade: Grade) = update { d ->
    val today = today()
    d.copy(cards = d.cards + (cardKey(chat, card) to review(cardState(chat, card, today), grade, today))).logged(today) { it.copy(reviews = it.reviews + 1) }
  }

  fun serversSet(done: String) = update { it.copy(servers = it.servers + done) }

  fun answer(chat: String, quizId: String): Int? = data.answers["$chat/$quizId"]

  fun setAnswer(chat: String, quizId: String, option: Int) = update { d ->
    val key = "$chat/$quizId"
    val first = key !in d.answers
    val next = d.copy(answers = d.answers.entries.toList().takeLast(200).associate { it.toPair() } + (key to option))
    if (first) next.logged(today()) { it.copy(quizzes = it.quizzes + 1) } else next
  }

  fun hasReminder(chat: String, item: DueItem): Boolean = "$chat/${item.id}" in data.reminders

  fun setReminder(chat: String, item: DueItem, on: Boolean) = update { d ->
    val key = "$chat/${item.id}"
    d.copy(reminders = if (on) d.reminders + key else d.reminders - key)
  }

  /** Reminders still to come, by the id they were set with. */
  fun pendingReminders(now: Long = System.currentTimeMillis()): Map<String, DueItem> = data.chats.flatMap { (chat, objects) ->
    objects[StudyKind.due.name]?.study()?.dueItems().orEmpty()
      .filter { "$chat/${it.id}" in data.reminders && !it.done && it.at - STUDY_REMINDER_MS > now }
      .map { "$chat/${it.id}" to it }
  }.toMap()

  fun streak(): Int = studyStreak(data.days.keys, today())
}
