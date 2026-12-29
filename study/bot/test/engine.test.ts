import assert from "node:assert/strict"
import {test} from "node:test"
import {Engine, emptyState, type From, type Out} from "../src/engine.ts"
import {byteLength, MAX_BYTES, parse} from "../src/protocol.ts"
import {dateTime, dayNumber, fromLocal} from "../src/time.ts"

const MIN = 60_000
const T0 = Date.UTC(2027, 0, 4, 10, 0)
const mia: From = {group: 1, member: "m", name: "Mia", moderator: false}
const ben: From = {group: 1, member: "b", name: "Ben", moderator: false}
const mod: From = {group: 1, member: "x", name: "Max", moderator: true}

function setup() {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const e = new Engine(emptyState(), {tz: "UTC", random})
  const send = (from: From, text: string, now = T0) => checked(e.handle(from, text, now))
  return {e, send}
}
// every message the bot ever sends must be readable, valid and small enough
function checked(outs: Out[]): Out[] {
  for (const o of outs) if ("content" in o) {
    assert.ok(o.content.text.length > 0)
    assert.ok(!/undefined|NaN|\[object|[{}]/.test(o.content.text), o.content.text)
    if (o.content.type === "x.study") { assert.ok(parse(o.content), o.content.text); assert.ok(byteLength(o.content) <= MAX_BYTES) }
  }
  return outs
}
const text = (outs: Out[], i = 0) => { const o = outs[i]; return o && "content" in o ? o.content.text : "" }
const body = (outs: Out[], i = 0) => { const o = outs[i]; return o && "content" in o && o.content.type === "x.study" ? o.content.study.body as any : undefined }

test("ignores ordinary chat and other bots' commands in groups", () => {
  const {e, send} = setup()
  assert.deepEqual(send(mia, "hello /timer"), [])
  assert.deepEqual(send(mia, "/weather"), [])
  assert.deepEqual(e.state.groups, {})
})

test("room shows topic, goal and who is studying; the goal lasts a day", () => {
  const {send} = setup()
  send(mia, "/topic Organic chemistry"); send(mia, "/goal Chapter 4"); send(ben, "/in")
  assert.deepEqual(body(send(mia, "/in")), {topic: "Organic chemistry", goal: "Chapter 4", studying: ["Ben", "Mia"]})
  assert.deepEqual(body(send(ben, "/out")).studying, ["Mia"])
  assert.equal(body(send(ben, "/room", T0 + 24 * 60 * MIN)).goal, "")
})

test("timer: joining, pausing, phases, credit and stopping after a set", () => {
  const {e, send} = setup()
  assert.equal(body(send(mia, "/timer start 25 5")).endsAt, T0 + 25 * MIN)
  assert.match(text(send(ben, "/timer start")), /already running/)
  assert.deepEqual(body(send(ben, "/timer join", T0 + MIN)).people, ["Mia", "Ben"])
  assert.equal(body(send(mia, "/timer pause", T0 + 5 * MIN)).pausedMs, 20 * MIN)
  assert.deepEqual(e.tick(T0 + 60 * MIN), [])
  const resumed = body(send(mia, "/timer resume", T0 + 60 * MIN))
  assert.equal(resumed.endsAt, T0 + 80 * MIN)
  assert.equal(resumed.endsAt - resumed.startedAt, 25 * MIN)
  assert.deepEqual(e.tick(T0 + 80 * MIN - 1), [])
  assert.equal(body(checked(e.tick(T0 + 80 * MIN))).phase, "break")
  assert.equal(body(send(ben, "/stats", T0 + 81 * MIN)).focusMin, 25)
  // the bot was off: it catches up, credits the rest of the set, and says so once
  const late = checked(e.tick(T0 + 24 * 60 * MIN))
  assert.equal(late.length, 1)
  assert.equal(body(late).phase, "idle")
  assert.equal(body(send(ben, "/stats", T0 + 24 * 60 * MIN)).sessions, 4)
})

test("timer rejects bad input and skipping earns nothing", () => {
  const {send} = setup()
  for (const bad of ["0", "-5", "1.5", "999", "abc"]) assert.match(text(send(mia, `/timer start ${bad}`)), /whole number/)
  assert.match(text(send(mia, "/timer stop")), /No timer/)
  send(mia, "/timer start"); send(mia, "/timer skip")
  assert.equal(body(send(mia, "/stats")).focusMin, 0)
})

test("decks: adding, listing, deleting by author or moderator only", () => {
  const {send} = setup()
  send(mia, "/card Biology | Cell powerhouse? | Mitochondrion")
  assert.match(text(send(mia, "/card biology | Letters of DNA? | ACGT")), /now 2 cards/)
  const cards = body(send(ben, "/deck BIOLOGY")).cards
  assert.deepEqual(cards.map((c: any) => c.back), ["Mitochondrion", "ACGT"])
  assert.match(text(send(ben, `/deletecard ${cards[0].id}`)), /Only its author/)
  assert.match(text(send(mod, `/deletecard ${cards[0].id}`)), /Deleted/)
  assert.match(text(send(mia, "/card a | b")), /like this/)
})

test("a full deck of long non-Latin cards is split into valid parts", () => {
  const {e, send} = setup()
  for (let i = 0; i < 200; i++) assert.match(text(send(mia, `/card 日本語 | ${"漢".repeat(290)}${i} | ${"字".repeat(290)}${i}`, T0 + i * 10_000)), /Added/)
  const outs = send(mia, "/deck 日本語", T0 + 9e6)
  const bodies = outs.map((_, i) => body(outs, i))
  assert.equal(bodies[0].parts, outs.length)
  assert.equal(bodies.flatMap(b => b.cards).length, 200)
  assert.equal(new Set(outs.map(o => "content" in o && o.content.type === "x.study" && o.content.study.rev)).size, 1)
  assert.equal(e.state.groups[1]!.decks.length, 1)
})

test("review: flip first, 'again' comes back, scheduled cards wait", () => {
  const {send} = setup()
  send(mia, "/card Bio | Q1 | A1"); send(mia, "/card Bio | Q2 | A2")
  assert.match(text(send(ben, "/review Bio")), /Q1/)
  assert.match(text(send(ben, "/good")), /See the answer first/)
  assert.match(text(send(ben, "/flip")), /A1/)
  assert.match(text(send(ben, "/again")), /Q2/)
  send(ben, "/flip"); assert.match(text(send(ben, "/good")), /Q1/)
  send(ben, "/flip"); assert.match(text(send(ben, "/good")), /finished/)
  assert.match(text(send(ben, "/review Bio", T0 + 1000)), /Nothing due/)
  assert.match(text(send(ben, "/review Bio", T0 + 24 * 60 * MIN)), /2 cards left/)
  assert.match(text(send(mia, "/review Bio")), /2 cards left/)
})

test("deleting a card during a review skips it", () => {
  const {send} = setup()
  send(mia, "/card Bio | Q1 | A1"); send(mia, "/card Bio | Q2 | A2")
  send(ben, "/review Bio"); send(mia, "/deletecard 2")
  assert.match(text(send(ben, "/flip")), /A2/)
})

test("deadlines: time zone, reminders once each, done per person", () => {
  const {e, send} = setup()
  send(mia, "/tz Asia/Kolkata")
  const added = body(send(mia, "/due 2027-01-06 18:00 Essay draft"))
  const at = Date.UTC(2027, 0, 6, 12, 30)
  assert.equal(added.items[0].at, at)
  assert.match(text(send(ben, "/due")), /2027-01-06 18:00/)
  assert.deepEqual(e.tick(at - 24 * 60 * MIN - 1), [])
  assert.match(text(checked(e.tick(at - 24 * 60 * MIN))), /within a day: Essay draft/)
  assert.deepEqual(e.tick(at - 23 * 60 * MIN), [])
  const hour = checked(e.tick(at - 60 * MIN))
  assert.match(text(hour), /within the hour/)
  assert.equal(body(hour).remind, added.items[0].id)
  assert.deepEqual(e.tick(at), [])
  assert.equal(body(send(ben, `/done ${added.items[0].id}`)).items[0].done, true)
  assert.equal(body(send(mia, "/due")).items[0].done, false)
})

test("deadlines reject impossible and past dates", () => {
  const {send} = setup()
  for (const bad of ["2027-02-30 Essay", "2027-13-01 Essay", "2027-01-10 25:00 Essay", "tomorrow Essay", "2027-01-10"]) assert.match(text(send(mia, `/due ${bad}`)), /like this/, bad)
  assert.match(text(send(mia, "/due 2026-01-10 Essay")), /already passed/)
})

test("quiz: hides the answer until closing, counts last answers, scores", () => {
  const {e, send} = setup()
  for (const [q, a] of [["1+1", "2"], ["2+2", "4"], ["3+3", "6"]]) send(mia, `/card Sums | ${q} | ${a}`)
  const answers: Record<string, string> = {"1+1": "2", "2+2": "4", "3+3": "6"}
  const letter = (b: any, right: boolean) => "ABCDEF"[b.options.findIndex((o: string) => (o === answers[b.question]) === right)]
  let q = body(send(mia, "/quiz sums 2"))
  assert.equal(q.correct, null)
  assert.deepEqual(send(ben, `/a ${letter(q, false)}`), [{to: {group: 1}, ack: true}])
  send(ben, `/a ${letter(q, true)!.toLowerCase()}`)
  send(mia, `/a ${letter(q, false)}`)
  assert.match(text(send(ben, "/a Z")), /letter from A to C/)
  const first = checked(e.tick(T0 + MIN))
  assert.equal(body(first).options[body(first).correct], answers[q.question])
  assert.deepEqual(body(first).scores, [{name: "Ben", points: 1}, {name: "Mia", points: 0}])
  q = body(first, 1)
  send(mia, `/a ${letter(q, true)}`, T0 + MIN + 1)
  const last = checked(e.tick(T0 + 2 * MIN))
  assert.equal(last.length, 1)
  assert.match(text(last), /Final score/)
  assert.deepEqual(body(last).scores, [{name: "Ben", points: 1}, {name: "Mia", points: 1}])
  assert.match(text(send(ben, "/a A", T0 + 2 * MIN)), /No question/)
  assert.equal(body(send(ben, "/stats")).quizPoints, 1)
})

test("a deck whose name ends in a number can still be quizzed", () => {
  const {send} = setup()
  send(mia, "/card Unit 3 | a | 1"); send(mia, "/card Unit 3 | b | 2")
  assert.equal(body(send(mia, "/quiz Unit 3")).options.length, 2)
})

test("linking: code from the private chat, spent once in the group, then private review", () => {
  const {send} = setup()
  const dm: From = {contact: 9, name: "Ben"}
  send(mia, "/card Bio | Q1 | A1")
  assert.match(text(send(dm, "/review Bio")), /Send \/link first/)
  const code = /\/link (\d{6})/.exec(text(send(dm, "/link")))![1]
  const linked = send(ben, `/link ${code}`)
  assert.deepEqual(linked.map(o => o.to), [{group: 1}, {contact: 9}])
  assert.match(text(send(mia, `/link ${code}`)), /wrong or has expired/)
  const card = send(dm, "/review Bio")
  assert.deepEqual(card[0]!.to, {contact: 9})
  assert.match(text(card), /Q1/)
  const old = /\/link (\d{6})/.exec(text(send(dm, "/link")))![1]
  assert.match(text(send(ben, `/link ${old}`, T0 + 10 * MIN)), /expired/)
})

test("notes and questions", () => {
  const {send} = setup()
  assert.equal(body(send(mia, "/note https://example.org")).items[0].by, "Mia")
  assert.match(text(send(ben, "/unnote 1")), /Only its author/)
  send(ben, "/ask Why?")
  assert.equal(body(send(mia, "/solved 2")).items[0].open, false)
  for (let i = 0; i < 60; i++) send(mia, `/note ${"漢".repeat(500)}`, T0 + i * 10_000)
  assert.ok(body(send(ben, "/notes", T0 + 9e6)).items.length > 0)
})

test("a flood of commands is ignored", () => {
  const {send} = setup()
  const replies = Array.from({length: 40}, () => send(mia, "/room").length)
  assert.equal(replies.filter(Boolean).length, 20)
  assert.equal(send(ben, "/room").length, 1)
})

test("state survives saving", () => {
  const {e, send} = setup()
  send(mia, "/card Bio | Q1 | A1"); send(mia, "/timer start")
  const again = new Engine(JSON.parse(JSON.stringify(e.state)), {tz: "UTC", random: Math.random})
  assert.deepEqual(again.state, e.state)
  assert.equal(body(again.tick(T0 + 25 * MIN)).phase, "break")
})

test("local times around clock changes", () => {
  assert.equal(dateTime(fromLocal("2027-03-28", "03:30", "Europe/London")!, "Europe/London"), "2027-03-28 03:30")
  assert.equal(dateTime(fromLocal("2027-03-28", "00:30", "Europe/London")!, "Europe/London"), "2027-03-28 00:30")
  assert.equal(dateTime(fromLocal("2027-11-07", "03:00", "America/New_York")!, "America/New_York"), "2027-11-07 03:00")
  assert.equal(dayNumber(Date.UTC(2027, 0, 4, 20), "Asia/Kolkata"), dayNumber(Date.UTC(2027, 0, 5, 1), "Asia/Kolkata"))
})

test("commands are quoted for tapping in direct chats only", () => {
  const {e, send} = setup()
  send(mia, "/timer start")
  assert.match(text(send(ben, "/timer start")), /Join it: \/timer join$/)
  assert.match(text(send(ben, "/room")), /Studying now: Mia$/)
  const code = /\/link (\S+)/.exec(text(checked(e.handle({contact: 5, name: "Mia"}, "/link", T0))))![1]
  const linked = send(mia, "/link " + code)
  assert.ok(linked.some(o => "contact" in o.to && "content" in o && o.content.text.includes("/'a B'")))
})
