package chat.simplex.common.study

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import kotlin.math.max
import kotlin.math.min

// The study protocol, version 1: see STUDY_PROTOCOL.md. The rules here are checked against study/spec/vectors.json,
// as they are in the bot and the iOS app. Integer arithmetic only.

const val STUDY_VERSION = 1
const val STUDY_TYPE = "x.study"
private const val STUDY_MAX_BYTES = 12000
private const val STUDY_MAX_ITEMS = 500

enum class StudyKind { room, timer, deck, due, quiz, notes, questions, stats }

data class Study(val kind: StudyKind, val id: String, val rev: Long, val at: Long, val body: JsonObject) {
  fun newerThan(other: Study): Boolean = at > other.at || (at == other.at && rev > other.rev)
}

/** The study data of a message, or null when its plain text has to be shown. */
fun parseStudy(content: JsonElement): Study? {
  val c = content as? JsonObject ?: return null
  if (c.string("type") != STUDY_TYPE || c.string("text").isNullOrEmpty()) return null
  val s = c["study"] as? JsonObject ?: return null
  if (s.long("v") != STUDY_VERSION.toLong()) return null
  val kind = StudyKind.entries.find { it.name == s.string("kind") } ?: return null
  val id = s.string("id")?.takeIf { it.isNotEmpty() } ?: return null
  val rev = s.long("rev")?.takeIf { it >= 0 } ?: return null
  val at = s.long("at")?.takeIf { it >= 0 } ?: return null
  val body = s["body"] as? JsonObject ?: return null
  if (c.toString().toByteArray().size > STUDY_MAX_BYTES) return null
  return Study(kind, id, rev, at, body)
}

fun JsonObject.string(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content
fun JsonObject.long(key: String): Long? = (this[key] as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull
fun JsonObject.int(key: String): Int? = (this[key] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
fun JsonObject.bool(key: String): Boolean = (this[key] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull ?: false
fun JsonObject.text(key: String): String = (string(key) ?: "").take(500)
fun JsonObject.texts(key: String): List<String> = (this[key] as? JsonArray).orEmpty().take(STUDY_MAX_ITEMS).mapNotNull { (it as? JsonPrimitive)?.takeIf { it.isString }?.content?.take(500) }
fun JsonObject.objects(key: String): List<JsonObject> = (this[key] as? JsonArray).orEmpty().take(STUDY_MAX_ITEMS).filterIsInstance<JsonObject>()

// What each kind of message holds

data class StudyRoom(val topic: String, val goal: String, val studying: List<String>)
fun Study.room() = StudyRoom(body.text("topic"), body.text("goal"), body.texts("studying"))

enum class TimerPhase { idle, focus, `break`, long }

data class StudyTimer(
  val phase: TimerPhase, val round: Int, val startedAt: Long, val endsAt: Long, val pausedMs: Long?,
  val focusMin: Int, val breakMin: Int, val people: List<String>
) {
  val running: Boolean get() = phase != TimerPhase.idle && pausedMs == null
  val lengthMs: Long get() = max(endsAt - startedAt, 0)

  fun remaining(now: Long): Long = when {
    phase == TimerPhase.idle -> 0
    pausedMs != null -> pausedMs
    else -> min(max(endsAt - now, 0), lengthMs)
  }
}

fun JsonObject.toTimer() = StudyTimer(
  phase = TimerPhase.entries.find { it.name == string("phase") } ?: TimerPhase.idle,
  round = int("round") ?: 0, startedAt = long("startedAt") ?: 0, endsAt = long("endsAt") ?: 0, pausedMs = long("pausedMs")?.let { max(it, 0) },
  focusMin = int("focusMin") ?: 25, breakMin = int("breakMin") ?: 5, people = texts("people")
)

data class StudyCard(val id: String, val front: String, val back: String)
data class StudyDeck(val id: String, val name: String, val cards: List<StudyCard>)
data class DueItem(val id: String, val title: String, val at: Long, val done: Boolean)
data class StudyNote(val id: String, val text: String, val by: String, val open: Boolean)
data class QuizScore(val name: String, val points: Int)
data class StudyQuiz(
  val question: String, val options: List<String>, val closesAt: Long, val answered: Int, val closed: Boolean, val correct: Int?, val scores: List<QuizScore>
)

fun Study.cards(): List<StudyCard> = body.objects("cards").mapNotNull { c -> c.string("id")?.let { StudyCard(it.take(40), c.text("front"), c.text("back")) } }
fun Study.dueItems(): List<DueItem> = body.objects("items").mapNotNull { i -> i.string("id")?.let { DueItem(it.take(40), i.text("title"), i.long("at") ?: 0, i.bool("done")) } }
fun Study.notes(): List<StudyNote> = body.objects("items").mapNotNull { i -> i.string("id")?.let { StudyNote(it.take(40), i.text("text"), i.text("by"), i.bool("open")) } }
fun Study.quiz() = StudyQuiz(
  body.text("question"), body.texts("options").take(6), body.long("closesAt") ?: 0, body.int("answered") ?: 0, body.bool("closed"), body.int("correct"),
  body.objects("scores").map { QuizScore(it.text("name"), it.int("points") ?: 0) }
)

// Spaced repetition

enum class Grade { again, hard, good, easy }

@Serializable
data class CardState(val reps: Int, val interval: Int, val ease: Int, val due: Int)

fun newCard(today: Int) = CardState(0, 0, 2500, today)

fun review(c: CardState, grade: Grade, today: Int): CardState {
  val (reps, interval, ease) = c
  val next = when (grade) {
    Grade.again -> Triple(0, 0, max(1300, ease - 200))
    Grade.hard -> Triple(reps + 1, max(1, interval * 12 / 10), max(1300, ease - 150))
    Grade.good -> Triple(reps + 1, if (reps == 0) 1 else if (reps == 1) 3 else max(interval + 1, interval * ease / 1000), ease)
    Grade.easy -> Triple(reps + 1, if (reps == 0) 4 else max(interval + 2, interval * ease * 13 / 10000), min(3000, ease + 150))
  }
  val days = min(365, next.second)
  return CardState(next.first, days, next.third, today + days)
}

/** [answers]: each person's last answer to each question, null when they gave none */
fun quizScores(correct: List<Int>, answers: List<Pair<String, List<Int?>>>): List<QuizScore> = answers
  .map { (name, given) -> QuizScore(name, correct.withIndex().count { (i, c) -> given.getOrNull(i) == c }) }
  .sortedWith(compareByDescending<QuizScore> { it.points }.thenBy { it.name })

fun studyStreak(days: Collection<Int>, today: Int): Int {
  val active = days.toSet()
  var day = if (today in active) today else today - 1
  var n = 0
  while (day in active) { n++; day-- }
  return n
}
