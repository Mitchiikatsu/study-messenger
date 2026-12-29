import XCTest
@testable import SimpleX
@testable import SimpleXChat

/// The rules every client shares, checked with study/spec/vectors.json as the bot and the Android app are.
final class StudyTests: XCTestCase {
    private func vectors(_ name: String) throws -> [StudyJSON] {
        // apps/ios/SimpleX Snapshots/StudyTests.swift -> the root of the repository
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let json = try JSONDecoder().decode(StudyJSON.self, from: Data(contentsOf: root.appendingPathComponent("study/spec/vectors.json")))
        let cases = json.list(name)
        XCTAssertFalse(cases.isEmpty)
        return cases
    }

    private func ints(_ json: StudyJSON, _ key: String) -> [Int?] {
        json.list(key).map { if case let .int(v) = $0 { Int(v) } else { nil } }
    }

    private func card(_ json: StudyJSON, _ key: String) -> CardState {
        let v = ints(json, key).compactMap { $0 }
        return CardState(reps: v[0], interval: v[1], ease: v[2], due: v[3])
    }

    func testSpacedRepetition() throws {
        for v in try vectors("review") {
            let grade = try XCTUnwrap(StudyGrade(rawValue: v.string("grade") ?? ""))
            XCTAssertEqual(reviewCard(card(v, "card"), grade, try XCTUnwrap(v.small("today"))), card(v, "want"), "\(v)")
        }
    }

    func testTimer() throws {
        for v in try vectors("remaining") {
            XCTAssertEqual(StudyTimer(try XCTUnwrap(v["timer"])).remaining(try XCTUnwrap(v.int("now"))), v.int("want"), "\(v)")
        }
    }

    func testQuizScoring() throws {
        for v in try vectors("score") {
            let answers = v.list("answers").map { (name: $0.string("name") ?? "", given: ints($0, "answers")) }
            let want = v.list("want").map { QuizScore(name: $0.string("name") ?? "", points: $0.small("points") ?? -1) }
            XCTAssertEqual(quizScores(ints(v, "correct").compactMap { $0 }, answers), want, "\(v)")
        }
    }

    func testStreak() throws {
        for v in try vectors("streak") {
            XCTAssertEqual(studyStreak(Set(ints(v, "days").compactMap { $0 }), try XCTUnwrap(v.small("today"))), v.small("want"), "\(v)")
        }
    }

    func testParsing() throws {
        for v in try vectors("parse") {
            XCTAssertEqual(parseStudy(try XCTUnwrap(v["content"])) != nil, v.bool("valid"), v.string("name") ?? "")
        }
    }

    func testMessageKeepsStudyData() throws {
        let sent = #"{"type":"x.study","text":"Topic: Maths","study":{"v":1,"kind":"room","id":"room","rev":1,"at":5,"body":{"topic":"Maths"}}}"#
        let content = try JSONDecoder().decode(MsgContent.self, from: Data(sent.utf8))
        guard case let .study(text, json) = content else { return XCTFail("not a study message") }
        XCTAssertEqual(text, "Topic: Maths")
        XCTAssertEqual(parseStudy(json)?.room.topic, "Maths")
        XCTAssertEqual(try JSONDecoder().decode(StudyJSON.self, from: JSONEncoder().encode(content)), json)
        // without text the app must fall back as it does for any broken message
        let broken = try JSONDecoder().decode(MsgContent.self, from: Data(#"{"type":"x.study"}"#.utf8))
        if case .study = broken { XCTFail("accepted without text") }
    }

    func testHostileNumbersDoNotCrash() throws {
        let json = try JSONDecoder().decode(StudyJSON.self, from: Data(#"{"phase":"focus","round":9223372036854775807,"startedAt":-9223372036854775808,"endsAt":9223372036854775807,"people":[1,null,"Mia"]}"#.utf8))
        let timer = StudyTimer(json)
        XCTAssertEqual(timer.people, ["Mia"])
        XCTAssertGreaterThan(timer.minutesLeft(0), 0)
    }

    private func timer(_ phase: String, rev: Int64, at: Int64, _ start: Int64, _ end: Int64) -> Study {
        Study(kind: .timer, id: "t", rev: rev, at: at, body: .object([
            "phase": .string(phase), "round": .int(1), "startedAt": .int(start), "endsAt": .int(end), "focusMin": .int(25), "people": .array([.string("Mia")])
        ]))
    }

    func testStoreKeepsNewestAndCountsFinishedFocus() {
        let end: Int64 = 1_500_000
        var started = StudyData()
        XCTAssertTrue(started.add("g", timer("focus", rev: 1, at: 0, 0, end), me: "Mia"))
        XCTAssertFalse(started.add("g", timer("idle", rev: 0, at: 0, 0, 0), me: "Mia"))
        var onTime = started
        _ = onTime.add("g", timer("break", rev: 2, at: end, end, end + 300_000), me: "Mia")
        XCTAssertEqual(Array(onTime.days.values), [DayLog(focusMin: 25, sessions: 1)])
        var skipped = started
        _ = skipped.add("g", timer("break", rev: 2, at: 60_000, 60_000, 360_000), me: "Mia")
        XCTAssertTrue(skipped.days.isEmpty)
        var notMe = started
        _ = notMe.add("g", timer("break", rev: 2, at: end, end, end), me: "Ben")
        XCTAssertTrue(notMe.days.isEmpty)
    }

    func testForgetsOneChatOnly() {
        let room = Study(kind: .room, id: "room", rev: 1, at: 1, body: .object([:]))
        var data = StudyData()
        for chat in ["1/#5", "1/#50"] { _ = data.add(chat, room, me: "") }
        for key in ["1/#5/a", "1/#50/a", "2/#5/a"] { data.cards[key] = .new(1) }
        var one = data
        one.forget("1/#5", progress: true)
        XCTAssertEqual(Set(one.cards.keys), ["1/#50/a", "2/#5/a"])
        var messages = data
        messages.forget("1/#5", progress: false)
        XCTAssertEqual(Set(messages.chats.keys), ["1/#50"])
        XCTAssertEqual(messages.cards.count, 3)
        data.forget("1/", progress: true)
        XCTAssertEqual(Set(data.cards.keys), ["2/#5/a"])
    }
}
