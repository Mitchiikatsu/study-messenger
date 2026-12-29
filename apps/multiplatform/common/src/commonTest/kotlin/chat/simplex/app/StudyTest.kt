package chat.simplex.app

import chat.simplex.common.model.*
import chat.simplex.common.study.*
import kotlinx.serialization.json.*
import java.io.File
import kotlin.test.*

// The vectors are shared with the study bot and the iOS app
class StudyTest {
  private val vectors = Json.parseToJsonElement(File("../../../study/spec/vectors.json").readText()).jsonObject
  private fun each(name: String, check: (JsonObject) -> Unit) = vectors[name]!!.jsonArray.also { assertTrue(it.isNotEmpty()) }.forEach { check(it.jsonObject) }
  private fun JsonElement.card() = jsonArray.map { it.jsonPrimitive.int }.let { (reps, interval, ease, due) -> CardState(reps, interval, ease, due) }

  @Test
  fun testSpacedRepetition() = each("review") {
    assertEquals(it["want"]!!.card(), review(it["card"]!!.card(), Grade.valueOf(it.string("grade")!!), it.int("today")!!), "$it")
  }

  @Test
  fun testTimer() = each("remaining") {
    assertEquals(it.long("want"), it["timer"]!!.jsonObject.toTimer().remaining(it.long("now")!!), "$it")
  }

  @Test
  fun testQuizScoring() = each("score") { v ->
    val answers = v.objects("answers").map { a -> a.string("name")!! to a["answers"]!!.jsonArray.map { it.jsonPrimitive.intOrNull } }
    val want = v.objects("want").map { QuizScore(it.string("name")!!, it.int("points")!!) }
    assertEquals(want, quizScores(v["correct"]!!.jsonArray.map { it.jsonPrimitive.int }, answers), "$v")
  }

  @Test
  fun testStreak() = each("streak") { v ->
    assertEquals(v.int("want"), studyStreak(v["days"]!!.jsonArray.map { it.jsonPrimitive.int }, v.int("today")!!), "$v")
  }

  @Test
  fun testParsing() = each("parse") {
    assertEquals(it.bool("valid"), parseStudy(it["content"]!!) != null, it.string("name"))
  }

  @Test
  fun testHostileInput() {
    val timer = Json.parseToJsonElement("""{"phase":"party","round":"x","startedAt":9,"endsAt":1,"pausedMs":-5,"people":[1,null,"Mia"]}""").jsonObject.toTimer()
    assertEquals(TimerPhase.idle, timer.phase)
    assertEquals(0, timer.lengthMs)
    assertEquals(listOf("Mia"), timer.people)
    val big = buildJsonObject {
      put("type", STUDY_TYPE); put("text", "x".repeat(13_000))
      putJsonObject("study") { put("v", 1); put("kind", "room"); put("id", "room"); put("rev", 1); put("at", 1); putJsonObject("body") {} }
    }
    assertNull(parseStudy(big))
  }

  private fun study(kind: StudyKind, rev: Long, at: Long, body: String, id: String = "t") = Study(kind, id, rev, at, Json.parseToJsonElement(body).jsonObject)
  private fun timer(phase: String, start: Long, end: Long) = """{"phase":"$phase","round":1,"startedAt":$start,"endsAt":$end,"pausedMs":null,"focusMin":25,"breakMin":5,"people":["Mia"]}"""

  @Test
  fun testStoreKeepsNewestAndCountsFinishedFocus() = with(StudyStore) {
    val end = 1_500_000L
    val focus = study(StudyKind.timer, 1, 0, timer("focus", 0, end))
    val started = StudyData().with("g", focus, "Mia", 0)
    assertEquals(started, started.with("g", study(StudyKind.timer, 0, 0, timer("idle", 0, 0)), "Mia", 0))
    val onTime = started.with("g", study(StudyKind.timer, 2, end, timer("break", end, end + 300_000)), "Mia", end)
    assertEquals(listOf(DayLog(focusMin = 25, sessions = 1)), onTime.days.values.toList())
    val skipped = started.with("g", study(StudyKind.timer, 2, 60_000, timer("break", 60_000, 360_000)), "Mia", 60_000)
    assertTrue(skipped.days.isEmpty())
    assertTrue(started.with("g", study(StudyKind.timer, 2, end, timer("break", end, end)), "Ben", end).days.isEmpty())
  }

  @Test
  fun testForgetsOneChatOnly() = with(StudyStore) {
    val card = newCard(1)
    val room = study(StudyKind.room, 1, 1, "{}")
    val data = StudyData(cards = mapOf("0/1/#5/a" to card, "0/1/#50/a" to card, "0/2/#5/a" to card)).with("0/1/#5", room, "", 0).with("0/1/#50", room, "", 0)
    assertEquals(setOf("0/1/#50/a", "0/2/#5/a"), data.without("0/1/#5", true).cards.keys)
    assertEquals(setOf("0/1/#50"), data.without("0/1/#5", false).chats.keys)
    assertEquals(3, data.without("0/1/#5", false).cards.size)
    assertEquals(setOf("0/2/#5/a"), data.without("0/1/", true).cards.keys)
  }

  private fun server(id: Long?, address: String, enabled: Boolean) = UserServer(null, id, address, preset = id != null, enabled = enabled, deleted = false)

  @Test
  fun testOwnServersReplacePresets() {
    val preset = UserOperatorServers(ServerOperator.sampleData1, listOf(server(1, "smp://a@x", true)), listOf(server(2, "xftp://a@x", true)))
    val next = withStudyServers(listOf(preset, UserOperatorServers(null, emptyList(), emptyList())), listOf("smp://b@y"), emptyList())
    assertEquals(listOf(false), next[0].smpServers.map { it.enabled })
    assertEquals(listOf(true), next[0].xftpServers.map { it.enabled }) // no file server was given, so the presets stay
    assertEquals(listOf("smp://b@y" to true), next[1].smpServers.map { it.server to it.enabled })
    val again = withStudyServers(next, listOf("smp://b@y"), emptyList())
    assertEquals(1, again[1].smpServers.size)
  }
}
