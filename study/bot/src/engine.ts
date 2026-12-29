import {newCard, remaining, review, score, streak, type CardState, type Grade, type Phase} from "./logic.ts"
import {byteLength, encode, MAX_BYTES, type Kind, type StudyContent} from "./protocol.ts"
import {clock, dateTime, dayNumber, fromLocal, validZone} from "./time.ts"

const MIN = 60_000
const HOUR = 60 * MIN

const LINK_MS = 10 * MIN
const LIMIT = {text: 500, card: 300, name: 40, decks: 50, cards: 200, items: 100, shown: 20, people: 50, perMinute: 20}

interface Card {id: string, front: string, back: string, by: string}
interface Deck {id: string, name: string, rev: number, cards: Card[]}
interface Due {id: string, title: string, at: number, by: string, doneBy: string[], reminded: number}
interface Item {id: string, text: string, by: string, open: boolean}
interface Timer {
  id: string, phase: Phase, round: number, startedAt: number, endsAt: number, pausedMs: number | null
  focusMin: number, breakMin: number, people: string[]
}
interface Question {question: string, options: string[], correct: number}
interface Quiz {id: string, questions: Question[], at: number, closesAt: number, answers: Record<string, (number | null)[]>}
interface Review {deck: string, queue: string[], shown: boolean}
interface Member {
  name: string, focusMin: number, sessions: number, reviews: number, quizPoints: number
  days: number[], cards: Record<string, CardState>, review: Review | null
}
export interface Group {
  id: number, tz: string, next: number, rev: number
  topic: string, goal: string, goalDay: number, studying: string[]
  timer: Timer, decks: Deck[], due: Due[], notes: Item[], questions: Item[], quiz: Quiz | null, members: Record<string, Member>
}
export interface State {
  version: 1, groups: Record<string, Group>
  links: Record<string, {group: number, member: string}>
  codes: Record<string, {contact: number, expires: number}>
}

export const emptyState = (): State => ({version: 1, groups: {}, links: {}, codes: {}})

export type Target = {group: number} | {contact: number}
export type Out = {to: Target, content: StudyContent | {type: "text", text: string}} | {to: Target, ack: true}
/** Who sent a command, and where. `moderator` is true for moderators, admins and owners. */
export type From =
  | {group: number, member: string, name: string, moderator: boolean}
  | {contact: number, name: string}

export interface Options {tz: string, random: () => number, quizMs?: number}

class Problem extends Error {}

const cut = (s: string, n: number) => { const c = [...s]; return c.length > n ? c.slice(0, n - 1).join("") + "…" : s }
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`

/** SimpleX makes /'a B' tappable only in a direct chat with a bot. A group would show the quote marks. */
const forTarget = (to: Target, text: string) => "group" in to ? text.replace(/\/'([^'\n]+)'/g, "/$1") : text

export class Engine {
  state: State
  private opts: Options
  private out: Out[] = []
  private now = 0
  private recent = new Map<string, number[]>()

  constructor(state: State, opts: Options) {
    this.state = state
    this.opts = opts
  }

  handle(from: From, message: string, now: number): Out[] {
    const m = /^\/([a-z]+)(?:\s+([\s\S]*))?$/i.exec(message.trim())
    if (!m) return []
    this.start(now)
    const cmd = m[1]!.toLowerCase()
    const arg = (m[2] ?? "").trim()
    const to: Target = "group" in from ? {group: from.group} : {contact: from.contact}
    if (!COMMANDS.has(cmd)) {
      if ("contact" in from) this.say(to, `I don't know /${cut(cmd, 20)}. Send /help for the list.`)
      return this.out
    }
    if (this.tooMany("group" in from ? `g${from.group}.${from.member}` : `c${from.contact}`)) return []
    try {
      if (cmd === "help") this.say(to, HELP)
      else if (cmd === "link") this.link(from, to, arg)
      else {
        const ctx = this.context(from, to)
        new Command(this, ctx).run(cmd, arg)
      }
    } catch (e) {
      if (!(e instanceof Problem)) throw e
      this.say(to, e.message)
    }
    return this.out
  }

  /** Timer phases, reminders and quiz closing. Call about once a second. */
  tick(now: number): Out[] {
    this.start(now)
    for (const g of Object.values(this.state.groups)) {
      this.tickTimer(g)
      this.tickDue(g)
      if (g.quiz && now >= g.quiz.closesAt) this.closeQuestion(g, g.quiz)
    }
    for (const [code, c] of Object.entries(this.state.codes)) if (now >= c.expires) delete this.state.codes[code]
    return this.out
  }

  private start(now: number) { this.now = now; this.out = [] }

  private tooMany(key: string): boolean {
    const times = (this.recent.get(key) ?? []).filter(t => t > this.now - MIN)
    times.push(this.now)
    this.recent.set(key, times)
    return times.length > LIMIT.perMinute
  }

  group(id: number): Group {
    return this.state.groups[id] ??= {
      id, tz: this.opts.tz, next: 1, rev: 0, topic: "", goal: "", goalDay: 0, studying: [],
      timer: {id: "t", phase: "idle", round: 0, startedAt: 0, endsAt: 0, pausedMs: null, focusMin: 25, breakMin: 5, people: []},
      decks: [], due: [], notes: [], questions: [], quiz: null, members: {},
    }
  }

  private context(from: From, to: Target): Context {
    if ("group" in from) {
      const g = this.group(from.group)
      const me = g.members[from.member] ??= newMember(from.name)
      me.name = cut(from.name, LIMIT.name)
      return {g, me, id: from.member, moderator: from.moderator, to, now: this.now, private: false}
    }
    const l = this.state.links[from.contact]
    const g = l && this.state.groups[l.group]
    const me = l && g?.members[l.member]
    if (!l || !g || !me) throw new Problem("Send /link first, to connect this chat to your study group.")
    return {g, me, id: l.member, moderator: false, to, now: this.now, private: true}
  }

  private link(from: From, to: Target, code: string) {
    if ("contact" in from) {
      if (code) throw new Problem(`Post that in your study group instead: /'link ${cut(code, 10)}'`)
      for (const [c, v] of Object.entries(this.state.codes)) if (v.contact === from.contact) delete this.state.codes[c]
      let fresh: string
      do fresh = String(100_000 + Math.floor(this.opts.random() * 900_000)); while (this.state.codes[fresh])
      this.state.codes[fresh] = {contact: from.contact, expires: this.now + LINK_MS}
      this.say(to, `Post this in your study group within 10 minutes:\n/link ${fresh}\nThen you can review cards and answer quizzes here in private.`)
      return
    }
    const c = this.state.codes[code]
    if (!c || c.expires <= this.now) throw new Problem("That code is wrong or has expired. Send /link to me in a direct chat to get one.")
    delete this.state.codes[code]
    this.context(from, to)
    this.state.links[c.contact] = {group: from.group, member: from.member}
    this.say(to, `${cut(from.name, LIMIT.name)}, your direct chat with me is linked to this group.`)
    this.say({contact: c.contact}, "Linked. Try /deck, then /'review <deck>'. Quiz answers such as /'a B' work here too.")
  }

  say(to: Target, text: string) { this.out.push({to, content: {type: "text", text: forTarget(to, text)}}) }
  ack(to: Target) { this.out.push({to, ack: true}) }
  study(g: Group, to: Target, kind: Kind, id: string, body: Record<string, unknown>, text: string) {
    this.out.push({to, content: encode(kind, id, ++g.rev, this.now, body, forTarget(to, text))})
  }

  names(g: Group, ids: string[]): string[] {
    return ids.slice(0, LIMIT.people).map(i => g.members[i]?.name ?? "someone")
  }

  get quizMs(): number { return this.opts.quizMs ?? MIN }
  random(n: number): number { return Math.floor(this.opts.random() * n) }

  activity(g: Group, me: Member) {
    const today = dayNumber(this.now, g.tz)
    if (!me.days.includes(today)) me.days = [...me.days, today].slice(-400)
  }

  // Timer

  showTimer(g: Group, to: Target, lead = "") {
    const t = g.timer
    const people = this.names(g, t.people)
    const left = remaining(t, this.now)
    const what = {idle: "No timer running.", focus: `Focus, round ${t.round} of 4`, break: "Break", long: "Long break"}[t.phase]
    const when = t.phase === "idle" ? " Start one: /'timer start'"
      : t.pausedMs !== null ? `, paused with ${plural(Math.ceil(left / MIN), "minute")} left. Continue: /'timer resume'`
      : `, ${plural(Math.ceil(left / MIN), "minute")} left, ends ${clock(t.endsAt, g.tz)}.`
    const who = t.phase === "idle" ? "" : people.length ? `\nWith: ${people.join(", ")}` : "\nJoin: /'timer join'"
    const {id, people: _, ...body} = t
    this.study(g, to, "timer", id, {...body, people}, `${lead ? lead + "\n" : ""}${what}${when}${who}`)
  }

  setPhase(t: Timer, phase: Phase, from: number) {
    const min = {idle: 0, focus: t.focusMin, break: t.breakMin, long: t.breakMin * 3}[phase]
    Object.assign(t, {phase, startedAt: from, endsAt: from + min * MIN, pausedMs: null})
    if (phase === "idle") { t.round = 0; t.people = [] }
  }

  /** The phase after the current one. A set is four focus rounds, then the timer stops. */
  advance(t: Timer, from: number) {
    if (t.phase === "focus") this.setPhase(t, t.round >= 4 ? "long" : "break", from)
    else if (t.phase === "break") { t.round++; this.setPhase(t, "focus", from) }
    else this.setPhase(t, "idle", from)
  }

  private tickTimer(g: Group) {
    const t = g.timer
    let lead = ""
    while (t.phase !== "idle" && t.pausedMs === null && t.endsAt <= this.now) {
      if (t.phase === "focus") {
        for (const id of t.people) {
          const me = g.members[id]
          if (!me) continue
          me.focusMin += t.focusMin
          me.sessions++
          this.activity(g, me)
        }
        lead = `Round ${t.round} done.`
      } else lead = t.phase === "break" ? "Break over." : "Set finished. Well done!"
      this.advance(t, t.endsAt)
    }
    if (lead) this.showTimer(g, {group: g.id}, lead)
  }

  // Deadlines

  showDue(g: Group, to: Target, id: string, remind: Due | null, lead = "") {
    const open = g.due.filter(d => d.at > this.now - 24 * HOUR).sort((a, b) => a.at - b.at)
    const shown = open.slice(0, LIMIT.shown)
    if (remind && !shown.includes(remind)) shown[shown.length - 1] = remind
    const items = shown.map(d => ({id: d.id, title: d.title, at: d.at, done: d.doneBy.includes(id)}))
    const lines = remind ? [] : items.map(i => `${i.id}. ${i.title}: ${dateTime(i.at, g.tz)}${i.done ? " (done)" : ""}`)
    const text = [lead, ...lines, remind || !items.length ? "" : "Mark yours done: /done <number>"].filter(Boolean).join("\n")
    this.fit(g, to, "due", "due", items, items => ({items, remind: remind?.id ?? null}), text || "No deadlines. Add one: /due 2027-01-15 18:00 Essay draft")
  }

  private tickDue(g: Group) {
    for (const d of g.due) {
      const left = d.at - this.now
      // 1: told a day before, 2: told an hour before
      const stage = left <= HOUR ? 2 : left <= 24 * HOUR ? 1 : 0
      if (stage <= d.reminded) continue
      d.reminded = stage
      if (left > 0) this.showDue(g, {group: g.id}, "", d, `Due ${stage === 2 ? "within the hour" : "within a day"}: ${d.title}, ${dateTime(d.at, g.tz)}`)
    }
    g.due = g.due.filter(d => d.at > this.now - 30 * 24 * HOUR)
  }

  /** Sends a list, dropping items from the end until the message fits. */
  fit<T>(g: Group, to: Target, kind: Kind, id: string, items: T[], body: (items: T[]) => Record<string, unknown>, text: string) {
    let kept = items
    const short = cut(text, 3000)
    while (kept.length && byteLength(encodeUnchecked(body(kept), short)) > MAX_BYTES - 300) kept = kept.slice(0, -1)
    this.study(g, to, kind, id, body(kept), short)
  }

  // Quiz

  showQuestion(g: Group, q: Quiz) {
    const item = q.questions[q.at]!
    const n = q.questions.length
    const text = [`Question ${q.at + 1} of ${n}: ${item.question}`, ...item.options.map((o, i) => `${LETTERS[i]}. ${o}`),
      `Answer with /'a A', /'a B' and so on, here or in a linked direct chat. Closes ${clock(q.closesAt, g.tz)}.`].join("\n")
    this.study(g, {group: g.id}, "quiz", `${q.id}.${q.at + 1}`,
      {question: item.question, options: item.options, closesAt: q.closesAt, answered: 0, closed: false, correct: null, scores: []}, text)
  }

  closeQuestion(g: Group, q: Quiz) {
    const item = q.questions[q.at]!
    const done = q.questions.slice(0, q.at + 1)
    const people = Object.entries(q.answers)
    const scores = score(done.map(x => x.correct), people.map(([id, answers]) => ({name: g.members[id]?.name ?? "someone", answers}))).slice(0, LIMIT.people)
    for (const [id, answers] of people) if (answers[q.at] === item.correct) g.members[id]!.quizPoints++
    const answered = people.filter(([, a]) => a[q.at] != null).length
    const last = q.at + 1 >= q.questions.length
    const board = scores.length ? scores.map(s => `${s.name}: ${s.points}`).join("\n") : "Nobody answered."
    this.study(g, {group: g.id}, "quiz", `${q.id}.${q.at + 1}`,
      {question: item.question, options: item.options, closesAt: q.closesAt, answered, closed: true, correct: item.correct, scores},
      cut(`Answer: ${LETTERS[item.correct]}. ${item.options[item.correct]}\n${last ? "Final score" : "Score so far"}\n${board}`, 3000))
    if (last) { g.quiz = null; return }
    q.at++
    q.closesAt = this.now + this.quizMs
    this.showQuestion(g, q)
  }
}

const LETTERS = "ABCDEF"
const encodeUnchecked = (body: unknown, text: string) => ({body, text})

function newMember(name: string): Member {
  return {name: cut(name, LIMIT.name), focusMin: 0, sessions: 0, reviews: 0, quizPoints: 0, days: [], cards: {}, review: null}
}

interface Context {g: Group, me: Member, id: string, moderator: boolean, to: Target, now: number, private: boolean}

class Command {
  private e: Engine
  private c: Context
  constructor(e: Engine, c: Context) { this.e = e; this.c = c }

  run(cmd: string, arg: string) {
    switch (cmd) {
      case "room": return this.room()
      case "topic": this.c.g.topic = this.text(arg, "/topic Organic chemistry"); return this.room()
      case "goal":
        this.c.g.goal = this.text(arg, "/goal Finish chapter 4")
        this.c.g.goalDay = this.today()
        return this.room()
      case "in": case "out": return this.presence(cmd === "in")
      case "timer": return this.timer(arg)
      case "deck": return this.deck(arg)
      case "card": return this.addCard(arg)
      case "deletecard": return this.deleteCard(arg)
      case "review": return this.startReview(arg)
      case "flip": return this.flip()
      case "again": case "hard": case "good": case "easy": return this.grade(cmd)
      case "due": return arg ? this.addDue(arg) : this.e.showDue(this.c.g, this.c.to, this.c.id, null)
      case "done": return this.done(arg)
      case "undue": return this.remove(this.c.g.due, arg, "deadline")
      case "quiz": return this.quiz(arg)
      case "a": return this.answer(arg)
      case "ask": return this.add("questions", arg, "/ask Why does entropy increase?")
      case "questions": return this.list("questions")
      case "solved": return this.solved(arg)
      case "note": return this.add("notes", arg, "/note Past papers: https://example.org")
      case "notes": return this.list("notes")
      case "unnote": return this.remove(this.c.g.notes, arg, "note")
      case "stats": return this.stats()
      case "tz": return this.zone(arg)
    }
  }

  private today() { return dayNumber(this.c.now, this.c.g.tz) }
  private nextId() { return String(this.c.g.next++) }

  private text(arg: string, example: string, max = LIMIT.text): string {
    if (!arg) throw new Problem(`Add some text, for example: ${example}`)
    if ([...arg].length > max) throw new Problem(`That is too long. The limit is ${max} characters.`)
    return arg
  }

  private find<T extends {id: string}>(items: T[], arg: string, what: string): T {
    const item = items.find(i => i.id === arg)
    if (!item) throw new Problem(arg ? `There is no ${what} ${cut(arg, 20)}.` : `Add the ${what}'s number.`)
    return item
  }

  private mayDelete(by: string) {
    if (by !== this.c.id && !this.c.moderator) throw new Problem("Only its author or a moderator can delete that.")
  }

  private remove(items: {id: string, by: string}[], arg: string, what: string) {
    const item = this.find(items, arg, what)
    this.mayDelete(item.by)
    items.splice(items.indexOf(item), 1)
    this.e.say(this.c.to, `Deleted ${what} ${item.id}.`)
  }

  // Room

  private room(lead = "") {
    const g = this.c.g
    const goal = g.goalDay === this.today() ? g.goal : ""
    const studying = this.e.names(g, g.studying)
    const active = this.e.names(g, [...new Set([...g.studying, ...g.timer.people])])
    const text = [lead, `Topic: ${g.topic || "not set, use /topic"}`, `Today's goal: ${goal || "not set, use /goal"}`,
      active.length ? `Studying now: ${active.join(", ")}` : "Nobody is studying right now. Join with /in"].filter(Boolean).join("\n")
    this.e.study(g, this.c.to, "room", "room", {topic: g.topic, goal, studying}, text)
  }

  private presence(on: boolean) {
    const {g, id, me} = this.c
    g.studying = g.studying.filter(x => x !== id)
    if (on) g.studying.push(id)
    this.room(`${me.name} ${on ? "started" : "stopped"} studying.`)
  }

  // Timer

  private timer(arg: string) {
    const {g, id, me, to, now} = this.c
    const t = g.timer
    const [verb = "", ...rest] = arg.split(/\s+/).filter(Boolean)
    if (!verb) return this.e.showTimer(g, to)
    // changes are shown to the group, wherever they were asked for
    const show = (lead: string) => this.e.showTimer(g, {group: g.id}, lead)
    if (verb === "start") {
      if (t.phase !== "idle") throw new Problem("A timer is already running. Join it: /'timer join'")
      const minutes = (s: string | undefined, or: number, max: number) => {
        if (s === undefined) return or
        if (!/^\d{1,3}$/.test(s) || +s < 1 || +s > max) throw new Problem(`Minutes must be a whole number from 1 to ${max}, for example /'timer start 25 5'`)
        return +s
      }
      t.focusMin = minutes(rest[0], 25, 180)
      t.breakMin = minutes(rest[1], 5, 60)
      t.id = `t-${this.nextId()}`
      t.round = 1
      t.people = [id]
      this.e.setPhase(t, "focus", now)
      return show(`${me.name} started the timer.`)
    }
    if (!["pause", "resume", "skip", "stop", "join", "leave"].includes(verb)) throw new Problem("Use /timer with start, pause, resume, skip, stop, join or leave.")
    if (t.phase === "idle") throw new Problem("No timer is running. Start one: /'timer start'")
    if (verb === "pause") {
      if (t.pausedMs !== null) throw new Problem("The timer is already paused.")
      t.pausedMs = remaining(t, now)
      return show(`${me.name} paused the timer.`)
    }
    if (verb === "resume") {
      if (t.pausedMs === null) throw new Problem("The timer is not paused.")
      const length = t.endsAt - t.startedAt
      t.endsAt = now + t.pausedMs
      t.startedAt = t.endsAt - length
      t.pausedMs = null
      return show(`${me.name} resumed the timer.`)
    }
    if (verb === "skip") { this.e.advance(t, now); return show(`${me.name} skipped ahead.`) }
    if (verb === "stop") { this.e.setPhase(t, "idle", now); return show(`${me.name} stopped the timer.`) }
    t.people = t.people.filter(x => x !== id)
    if (verb === "join") t.people.push(id)
    show(`${me.name} ${verb === "join" ? "joined" : "left"}.`)
  }

  // Decks

  private findDeck(name: string): Deck {
    const d = this.c.g.decks.find(d => d.name.toLowerCase() === name.toLowerCase())
    if (!d) throw new Problem(name ? `There is no deck called ${cut(name, LIMIT.name)}. See /deck` : "Add the deck's name. See /deck")
    return d
  }

  private deck(arg: string) {
    const {g, to} = this.c
    if (!arg) {
      const lines = g.decks.map(d => `${d.name}: ${plural(d.cards.length, "card")}`)
      return this.e.say(to, lines.length ? `Decks\n${lines.join("\n")}\nReview one: /review <deck>` : "No decks yet. Add a card: /card Biology | Cell powerhouse? | Mitochondrion")
    }
    const d = this.findDeck(arg)
    const parts: Card[][] = [[]]
    for (const c of d.cards) {
      // the fronts are also listed in the text, hence twice
      const size = (x: Card) => byteLength(x) + byteLength(x.front) + 20
      if (parts.at(-1)!.reduce((n, x) => n + size(x), size(c)) > MAX_BYTES - 1000) parts.push([])
      parts.at(-1)!.push(c)
    }
    const rev = ++g.rev
    parts.forEach((cards, i) => {
      const head = `${d.name}: ${plural(d.cards.length, "card")}${parts.length > 1 ? `, part ${i + 1} of ${parts.length}` : ""}`
      const body = {name: d.name, total: d.cards.length, part: i + 1, parts: parts.length, cards: cards.map(({id, front, back}) => ({id, front, back}))}
      g.rev = rev - 1 // every part has the same rev
      this.e.study(g, to, "deck", d.id, body, [head, ...cards.map(c => `${c.id}. ${c.front}`)].join("\n"))
    })
  }

  private addCard(arg: string) {
    const {g, id, to} = this.c
    const p = arg.split("|").map(s => s.trim())
    if (p.length !== 3 || p.some(s => !s)) throw new Problem("Write it like this: /card Biology | Cell powerhouse? | Mitochondrion")
    const [name, front, back] = p as [string, string, string]
    this.text(name, "", LIMIT.name)
    this.text(front, "", LIMIT.card)
    this.text(back, "", LIMIT.card)
    let d = g.decks.find(d => d.name.toLowerCase() === name.toLowerCase())
    if (!d) {
      if (g.decks.length >= LIMIT.decks) throw new Problem(`This group already has ${LIMIT.decks} decks.`)
      g.decks.push(d = {id: `d-${this.nextId()}`, name, rev: 0, cards: []})
    }
    if (d.cards.length >= LIMIT.cards) throw new Problem(`${d.name} is full: ${LIMIT.cards} cards.`)
    d.cards.push({id: this.nextId(), front, back, by: id})
    this.e.say(to, `Added card ${d.cards.at(-1)!.id} to ${d.name}, now ${plural(d.cards.length, "card")}.`)
  }

  private deleteCard(arg: string) {
    const d = this.c.g.decks.find(d => d.cards.some(c => c.id === arg))
    const card = this.find(d?.cards ?? [], arg, "card")
    this.mayDelete(card.by)
    d!.cards.splice(d!.cards.indexOf(card), 1)
    if (!d!.cards.length) this.c.g.decks.splice(this.c.g.decks.indexOf(d!), 1)
    for (const m of Object.values(this.c.g.members)) delete m.cards[card.id]
    this.e.say(this.c.to, `Deleted card ${card.id}.`)
  }

  private startReview(arg: string) {
    const {me, to} = this.c
    const d = this.findDeck(arg)
    const queue = d.cards.filter(c => (me.cards[c.id]?.due ?? 0) <= this.today()).map(c => c.id)
    if (!queue.length) { me.review = null; return this.e.say(to, `Nothing due in ${d.name}. Come back tomorrow.`) }
    me.review = {deck: d.id, queue, shown: false}
    this.showCard(this.c.private ? "" : `${me.name}, you can do this in private: message me directly and send /link`)
  }

  private current(): {r: Review, card: Card} {
    const {g, me} = this.c
    const r = me.review
    const cards = r && g.decks.find(d => d.id === r.deck)?.cards
    // cards deleted meanwhile are skipped
    while (r && r.queue.length && !cards?.some(c => c.id === r.queue[0])) r.queue.shift()
    const card = cards?.find(c => c.id === r!.queue[0])
    if (!r || !card) { me.review = null; throw new Problem("No review in progress. Start one: /review <deck>") }
    return {r, card}
  }

  private showCard(lead = "") {
    const {r, card} = this.current()
    this.e.say(this.c.to, [lead, `${plural(r.queue.length, "card")} left`, card.front, "/flip"].filter(Boolean).join("\n"))
  }

  private flip() {
    const {r, card} = this.current()
    r.shown = true
    this.e.say(this.c.to, `${card.back}\nHow well did you know it? /again /hard /good /easy`)
  }

  private grade(grade: Grade) {
    const {g, me} = this.c
    const {r, card} = this.current()
    if (!r.shown) throw new Problem("See the answer first: /flip")
    me.cards[card.id] = review(me.cards[card.id] ?? newCard(this.today()), grade, this.today())
    me.reviews++
    this.e.activity(g, me)
    r.queue.shift()
    r.shown = false
    if (grade === "again") r.queue.push(card.id)
    if (r.queue.length) return this.showCard()
    me.review = null
    this.e.say(this.c.to, "Review finished.")
  }

  // Deadlines

  private addDue(arg: string) {
    const {g, id, to, now} = this.c
    const m = /^(\S+)(?:\s+(\d{1,2}:\d\d))?\s+([\s\S]+)$/.exec(arg)
    const at = m && fromLocal(m[1]!, m[2] ?? "23:59", g.tz)
    if (!m || at == null) throw new Problem("Write it like this: /due 2027-01-15 18:00 Essay draft")
    if (at <= now) throw new Problem("That time has already passed.")
    if (g.due.length >= LIMIT.items) throw new Problem(`This group already has ${LIMIT.items} deadlines.`)
    const title = this.text(m[3]!, "", LIMIT.card)
    const left = at - now
    // no reminder straight after adding it
    const d: Due = {id: this.nextId(), title, at, by: id, doneBy: [], reminded: left <= HOUR ? 2 : left <= 24 * HOUR ? 1 : 0}
    g.due.push(d)
    this.e.showDue(g, to, id, d, `Added deadline ${d.id}: ${title}, ${dateTime(at, g.tz)} (${g.tz})`)
  }

  private done(arg: string) {
    const {g, id, me, to} = this.c
    const d = this.find(g.due, arg, "deadline")
    if (!d.doneBy.includes(id)) d.doneBy.push(id)
    this.e.showDue(g, to, id, d, `${me.name} finished: ${d.title}`)
  }

  // Quiz

  private quiz(arg: string) {
    const {g, now} = this.c
    if (g.quiz) throw new Problem("A quiz is already running.")
    const m = /^(.*?)(?:\s+(\d{1,2}))?$/s.exec(arg)!
    // a deck's own name may end in a number
    const named = g.decks.find(d => d.name.toLowerCase() === arg.toLowerCase())
    const d = named ?? this.findDeck(m[1]!)
    const count = named || !m[2] ? 5 : +m[2]
    if (count < 1 || count > 20) throw new Problem("A quiz has 1 to 20 questions.")
    const backs = [...new Set(d.cards.map(c => c.back))]
    if (backs.length < 2) throw new Problem("A quiz needs a deck with at least 2 different answers.")
    const questions = this.shuffle(d.cards).slice(0, count).map(c => {
      const options = this.shuffle([c.back, ...this.shuffle(backs.filter(b => b !== c.back)).slice(0, 3)])
      return {question: c.front, options, correct: options.indexOf(c.back)}
    })
    g.quiz = {id: `q-${this.nextId()}`, questions, at: 0, closesAt: now + this.e.quizMs, answers: {}}
    this.e.showQuestion(g, g.quiz)
  }

  private shuffle<T>(items: T[]): T[] {
    const a = [...items]
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.e.random(i + 1)
      ;[a[i], a[j]] = [a[j]!, a[i]!]
    }
    return a
  }

  private answer(arg: string) {
    const {g, id, me, to, now} = this.c
    const q = g.quiz
    if (!q || now >= q.closesAt) throw new Problem("No question is open.")
    const i = arg.length === 1 ? LETTERS.indexOf(arg.toUpperCase()) : -1
    const n = q.questions[q.at]!.options.length
    if (i < 0 || i >= n) throw new Problem(`Answer with a letter from A to ${LETTERS[n - 1]}, for example /'a B'`)
    const mine = q.answers[id] ??= q.questions.map(() => null)
    mine[q.at] = i
    this.e.activity(g, me)
    this.e.ack(to)
  }

  // Notes and questions

  private add(kind: "notes" | "questions", arg: string, example: string) {
    const items = this.c.g[kind]
    const text = this.text(arg, example)
    if (items.length >= LIMIT.items) throw new Problem(`The list is full: ${LIMIT.items} entries.`)
    items.push({id: this.nextId(), text, by: this.c.id, open: true})
    this.list(kind)
  }

  private list(kind: "notes" | "questions") {
    const {g, to} = this.c
    const newest = [...g[kind]].reverse().sort((a, b) => +b.open - +a.open).slice(0, LIMIT.shown)
    const items = newest.map(i => ({id: i.id, text: i.text, by: this.e.names(g, [i.by])[0]!, ...(kind === "questions" ? {open: i.open} : {})}))
    const lines = newest.map((i, n) => `${i.id}. ${i.text} (${items[n]!.by}${i.open ? "" : ", solved"})`)
    const [title, empty] = kind === "notes" ? ["Notes", "No notes yet. Add one: /note <text or link>"] : ["Questions", "No open questions. Park one: /ask <question>"]
    this.e.fit(g, to, kind, kind, items, items => ({items}), lines.length ? [title, ...lines].join("\n") : empty!)
  }

  private solved(arg: string) {
    this.find(this.c.g.questions, arg, "question").open = false
    this.list("questions")
  }

  // Other

  private stats() {
    const {g, id, me, to} = this.c
    const n = streak(me.days, this.today())
    const body = {name: me.name, focusMin: me.focusMin, sessions: me.sessions, streak: n, reviews: me.reviews, quizPoints: me.quizPoints}
    this.e.study(g, to, "stats", `s-${id}`, body,
      `${me.name}\nStreak: ${plural(n, "day")}\nFocus: ${plural(me.focusMin, "minute")} in ${plural(me.sessions, "round")}\nCards reviewed: ${me.reviews}\nQuiz points: ${me.quizPoints}`)
  }

  private zone(arg: string) {
    const {g, to} = this.c
    if (!arg) return this.e.say(to, `Time zone: ${g.tz}. Change it: /tz Asia/Kolkata`)
    if (!validZone(arg)) throw new Problem("I don't know that time zone. Use a name such as Asia/Kolkata or Europe/London.")
    g.tz = arg
    this.e.say(to, `Time zone set to ${arg}. Deadlines already added keep their exact time.`)
  }
}

const HELP = `Study commands
/room, /topic, /goal: what we are studying
/in and /out: say you are studying
/timer: shared Pomodoro timer. /'timer start', /'timer join'
/deck: flashcard decks. Add with /card <deck> | <front> | <back>
/review <deck>: spaced repetition
/quiz <deck>: multiple-choice quiz
/due: deadlines. Add with /due 2027-01-15 18:00 Essay draft
/ask, /questions, /solved: park questions for later
/note, /notes: links and resources
/stats: your streak and totals
/tz: time zone
Message me directly and send /link to review cards in private.`

export const COMMANDS = new Set(["help", "link", "room", "topic", "goal", "in", "out", "timer", "deck", "card", "deletecard", "review", "flip",
  "again", "hard", "good", "easy", "due", "done", "undue", "quiz", "a", "ask", "questions", "solved", "note", "notes", "unnote", "stats", "tz"])
