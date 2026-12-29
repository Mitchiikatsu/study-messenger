import Foundation

// The study protocol, version 1: see STUDY_PROTOCOL.md. The rules here are checked against study/spec/vectors.json,
// as they are in the bot and the Android app. Integer arithmetic only.

public let studyVersion: Int64 = 1
public let studyType = "x.study"
private let studyMaxBytes = 12000
private let studyMaxItems = 500
private let studyMaxText = 500

/// The key of the file that keeps study data on this device.
public let kcStudyKey = KeyChainItem(forKey: "studyDataKey")

/// JSON as it was received. Upstream drops the parts of a message it does not know.
public enum StudyJSON: Codable, Hashable {
    case null
    case bool(Bool)
    case int(Int64)
    case double(Double)
    case string(String)
    case array([StudyJSON])
    case object([String: StudyJSON])

    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(Int64.self) { self = .int(v) }
        else if let v = try? c.decode(Double.self) { self = .double(v) }
        else if let v = try? c.decode(String.self) { self = .string(v) }
        else if let v = try? c.decode([StudyJSON].self) { self = .array(v) }
        else { self = .object(try c.decode([String: StudyJSON].self)) }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case let .bool(v): try c.encode(v)
        case let .int(v): try c.encode(v)
        case let .double(v): try c.encode(v)
        case let .string(v): try c.encode(v)
        case let .array(v): try c.encode(v)
        case let .object(v): try c.encode(v)
        }
    }

    public subscript(key: String) -> StudyJSON? {
        if case let .object(o) = self { o[key] } else { nil }
    }

    public func string(_ key: String) -> String? {
        if case let .string(v)? = self[key] { v } else { nil }
    }

    public func int(_ key: String) -> Int64? {
        if case let .int(v)? = self[key] { v } else { nil }
    }

    public func bool(_ key: String) -> Bool {
        if case let .bool(v)? = self[key] { v } else { false }
    }

    /// A moment or a length in milliseconds. Limited, so that arithmetic with a number from a message cannot overflow: that would crash.
    func time(_ key: String) -> Int64? { int(key).map { min(max($0, 0), 253_402_300_799_000) } }

    /// A number that other code can count with, whatever was sent.
    func small(_ key: String) -> Int? {
        int(key).flatMap { Int(exactly: $0) }.flatMap { abs($0) <= 1_000_000 ? $0 : nil }
    }

    func text(_ key: String) -> String { String((string(key) ?? "").prefix(studyMaxText)) }

    func list(_ key: String) -> [StudyJSON] {
        if case let .array(v)? = self[key] { Array(v.prefix(studyMaxItems)) } else { [] }
    }

    func texts(_ key: String) -> [String] {
        list(key).compactMap { if case let .string(v) = $0 { String(v.prefix(studyMaxText)) } else { nil } }
    }

    func id() -> String? { string("id").map { String($0.prefix(40)) } }
}

public enum StudyKind: String, Codable, Hashable, CaseIterable {
    case room, timer, deck, due, quiz, notes, questions, stats
}

public struct Study: Codable, Hashable {
    public let kind: StudyKind
    public let id: String
    public let rev: Int64
    public let at: Int64
    public let body: StudyJSON

    public init(kind: StudyKind, id: String, rev: Int64, at: Int64, body: StudyJSON) {
        self.kind = kind
        self.id = id
        self.rev = rev
        self.at = at
        self.body = body
    }

    public func newerThan(_ other: Study) -> Bool { at > other.at || (at == other.at && rev > other.rev) }
}

/// The study data of a message, or nil when its plain text has to be shown.
public func parseStudy(_ content: StudyJSON) -> Study? {
    guard content.string("type") == studyType, let text = content.string("text"), !text.isEmpty,
          let s = content["study"], s.int("v") == studyVersion,
          let kind = s.string("kind").flatMap(StudyKind.init(rawValue:)),
          let id = s.string("id"), !id.isEmpty,
          let rev = s.int("rev"), rev >= 0,
          let at = s.int("at"), at >= 0,
          let body = s["body"], case .object = body
    else { return nil }
    let encoder = JSONEncoder()
    encoder.outputFormatting = .withoutEscapingSlashes
    guard let size = try? encoder.encode(content).count, size <= studyMaxBytes else { return nil }
    return Study(kind: kind, id: id, rev: rev, at: at, body: body)
}

// What each kind of message holds

public struct StudyRoom {
    public let topic: String
    public let goal: String
    public let studying: [String]
}

public enum TimerPhase: String { case idle, focus, `break`, long }

public struct StudyTimer {
    public let phase: TimerPhase
    public let round: Int
    public let startedAt: Int64
    public let endsAt: Int64
    public let pausedMs: Int64?
    public let focusMin: Int
    public let people: [String]

    public init(_ json: StudyJSON) {
        phase = json.string("phase").flatMap(TimerPhase.init(rawValue:)) ?? .idle
        round = json.small("round") ?? 0
        startedAt = json.time("startedAt") ?? 0
        endsAt = json.time("endsAt") ?? 0
        pausedMs = json.time("pausedMs")
        focusMin = json.small("focusMin") ?? 25
        people = json.texts("people")
    }

    public var running: Bool { phase != .idle && pausedMs == nil }

    public var lengthMs: Int64 { max(endsAt - startedAt, 0) }

    public func remaining(_ now: Int64) -> Int64 {
        if phase == .idle { return 0 }
        if let pausedMs { return pausedMs }
        return min(max(endsAt - now, 0), lengthMs)
    }

    /// Whole minutes left, for display.
    public func minutesLeft(_ now: Int64) -> Int { Int(min(remaining(now), 86_400_000) + 59_999) / 60_000 }
}

public struct StudyCard: Hashable, Identifiable {
    public let id: String
    public let front: String
    public let back: String
}

public struct StudyDeck: Identifiable {
    public let id: String
    public let name: String
    public let cards: [StudyCard]

    public init(id: String, name: String, cards: [StudyCard]) {
        self.id = id
        self.name = name
        self.cards = cards
    }
}

public struct DueItem: Identifiable {
    public let id: String
    public let title: String
    public let at: Int64
    public let done: Bool
}

public struct StudyNote: Identifiable {
    public let id: String
    public let text: String
    public let by: String
    public let open: Bool
}

public struct QuizScore: Hashable {
    public let name: String
    public let points: Int
}

public struct StudyQuiz {
    public let question: String
    public let options: [String]
    public let closesAt: Int64
    public let answered: Int
    public let closed: Bool
    public let correct: Int?
    public let scores: [QuizScore]
}

public extension Study {
    var room: StudyRoom { StudyRoom(topic: body.text("topic"), goal: body.text("goal"), studying: body.texts("studying")) }

    var timer: StudyTimer { StudyTimer(body) }

    var part: Int { body.small("part") ?? 1 }

    var parts: Int { body.small("parts") ?? 1 }

    var deckName: String { body.text("name") }

    var cards: [StudyCard] {
        body.list("cards").compactMap { c in c.id().map { StudyCard(id: $0, front: c.text("front"), back: c.text("back")) } }
    }

    var dueItems: [DueItem] {
        body.list("items").compactMap { i in i.id().map { DueItem(id: $0, title: i.text("title"), at: i.time("at") ?? 0, done: i.bool("done")) } }
    }

    var notes: [StudyNote] {
        body.list("items").compactMap { i in i.id().map { StudyNote(id: $0, text: i.text("text"), by: i.text("by"), open: i.bool("open")) } }
    }

    var quiz: StudyQuiz {
        StudyQuiz(
            question: body.text("question"), options: Array(body.texts("options").prefix(6)), closesAt: body.time("closesAt") ?? 0,
            answered: body.small("answered") ?? 0, closed: body.bool("closed"), correct: body.small("correct"),
            scores: body.list("scores").map { QuizScore(name: $0.text("name"), points: $0.small("points") ?? 0) }
        )
    }

    /// Set on the bot's reminder about a deadline.
    var isReminder: Bool { body.string("remind") != nil }
}

// Spaced repetition

public enum StudyGrade: String, CaseIterable { case again, hard, good, easy }

public struct CardState: Codable, Hashable {
    public let reps: Int
    public let interval: Int
    public let ease: Int
    public let due: Int

    public init(reps: Int, interval: Int, ease: Int, due: Int) {
        self.reps = reps
        self.interval = interval
        self.ease = ease
        self.due = due
    }

    public static func new(_ today: Int) -> CardState { CardState(reps: 0, interval: 0, ease: 2500, due: today) }
}

public func reviewCard(_ c: CardState, _ grade: StudyGrade, _ today: Int) -> CardState {
    let reps: Int, interval: Int, ease: Int
    switch grade {
    case .again: (reps, interval, ease) = (0, 0, max(1300, c.ease - 200))
    case .hard: (reps, interval, ease) = (c.reps + 1, max(1, c.interval * 12 / 10), max(1300, c.ease - 150))
    case .good: (reps, interval, ease) = (c.reps + 1, c.reps == 0 ? 1 : c.reps == 1 ? 3 : max(c.interval + 1, c.interval * c.ease / 1000), c.ease)
    case .easy: (reps, interval, ease) = (c.reps + 1, c.reps == 0 ? 4 : max(c.interval + 2, c.interval * c.ease * 13 / 10000), min(3000, c.ease + 150))
    }
    let days = min(365, interval)
    return CardState(reps: reps, interval: days, ease: ease, due: today + days)
}

/// `answers`: each person's last answer to each question, nil when they gave none
public func quizScores(_ correct: [Int], _ answers: [(name: String, given: [Int?])]) -> [QuizScore] {
    answers
        .map { a in QuizScore(name: a.name, points: correct.indices.filter { $0 < a.given.count && a.given[$0] == correct[$0] }.count) }
        .sorted { $0.points != $1.points ? $0.points > $1.points : $0.name < $1.name }
}

public func studyStreak(_ days: Set<Int>, _ today: Int) -> Int {
    var day = days.contains(today) ? today : today - 1
    var n = 0
    while days.contains(day) { n += 1; day -= 1 }
    return n
}
