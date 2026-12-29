import CryptoKit
import SimpleXChat
import SwiftUI
import UserNotifications

struct DayLog: Codable, Equatable {
    var focusMin = 0
    var sessions = 0
    var reviews = 0
    var quizzes = 0
}

struct QuizAnswer: Codable, Equatable {
    var option: Int
    var at: Int64
}

struct StudyData: Codable, Equatable {
    /// chat -> object -> its latest version. The bot's messages can be further back than the messages the app has loaded.
    var chats: [String: [String: Study]] = [:]
    /// chat/card -> progress
    var cards: [String: CardState] = [:]
    var days: [Int: DayLog] = [:]
    /// chat/question -> what I answered
    var answers: [String: QuizAnswer] = [:]
    /// deadlines with a reminder on this device
    var reminders: Set<String> = []
    /// profiles that were given the group's servers, with those servers
    var servers: Set<String> = []

    private static let maxObjects = 80

    /// Decks come in parts, so each part is an object of its own.
    static func objectKey(_ s: Study) -> String {
        switch s.kind {
        case .deck: "deck/\(s.id)/\(s.part)"
        case .quiz: "quiz/\(s.id)"
        default: s.kind.rawValue
        }
    }

    /// Returns false when the message is older than what is known.
    mutating func add(_ chat: String, _ s: Study, me: String) -> Bool {
        var known = chats[chat] ?? [:]
        let key = Self.objectKey(s)
        let old = known[key]
        if let old, !s.newerThan(old) { return false }
        known[key] = s
        if known.count > Self.maxObjects {
            known = Dictionary(uniqueKeysWithValues: known.sorted { $0.value.at > $1.value.at }.prefix(Self.maxObjects).map { ($0.key, $0.value) })
        }
        chats[chat] = known
        // A focus round that ended while I was taking part counts for me. Skipped rounds end early and do not.
        if s.kind == .timer, let old, s.id == old.id {
            let before = old.timer
            if before.phase == .focus && before.running && before.people.contains(me) && s.timer.phase != .focus && s.at >= before.endsAt - 1000 {
                days[studyDay(before.endsAt), default: DayLog()].focusMin += before.focusMin
                days[studyDay(before.endsAt), default: DayLog()].sessions += 1
            }
        }
        return true
    }

    /// Decks of which every part has arrived.
    func decks(_ chat: String) -> [StudyDeck] {
        let parts = Dictionary(grouping: (chats[chat] ?? [:]).values.filter { $0.kind == .deck }, by: \.id)
        return parts.compactMap { (id, parts) -> StudyDeck? in
            let rev = parts.map(\.rev).max()
            let current = parts.filter { $0.rev == rev }.sorted { $0.part < $1.part }
            guard let first = current.first, current.count == first.parts else { return nil }
            return StudyDeck(id: id, name: first.deckName, cards: current.flatMap(\.cards))
        }
        .sorted { $0.name.lowercased() < $1.name.lowercased() }
    }

    /// Everything about a chat, or about all chats of a profile when the key ends with a slash.
    /// Without `progress` only what messages said is removed.
    mutating func forget(_ key: String, progress: Bool) {
        chats = chats.filter { !studyKey($0.key, isIn: key) }
        reminders = reminders.filter { !studyKey($0, isIn: key) }
        servers = servers.filter { !studyKey($0, isIn: key) }
        if progress {
            cards = cards.filter { !studyKey($0.key, isIn: key) }
            answers = answers.filter { !studyKey($0.key, isIn: key) }
        }
    }
}

private func studyKey(_ key: String, isIn parent: String) -> Bool {
    key == parent || key.hasPrefix(parent.hasSuffix("/") ? parent : parent + "/")
}

func studyNow() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

/// Days since 1970-01-01, by the calendar of this device.
func studyDay(_ ms: Int64) -> Int {
    let date = Date(timeIntervalSince1970: Double(ms) / 1000)
    return Int(((Double(ms) / 1000 + Double(TimeZone.current.secondsFromGMT(for: date))) / 86400).rounded(.down))
}

/// Study state on this device. Nothing here is ever sent. Use it on the main thread.
/// The file holds text from messages, so it is encrypted with a key from the keychain, as the database passphrase is.
final class StudyStore: ObservableObject {
    static let shared = StudyStore()

    @Published private(set) var data = StudyData()
    private var saving: DispatchWorkItem?
    private var locked = false
    private let queue = DispatchQueue(label: "study.store")

    private static var file: URL { getAppDatabasePath().deletingLastPathComponent().appendingPathComponent("study.bin") }

    private init() { data = read() }

    private func read() -> StudyData {
        guard let sealed = try? Data(contentsOf: Self.file) else {
            locked = FileManager.default.fileExists(atPath: Self.file.path) && !UIApplication.shared.isProtectedDataAvailable
            return StudyData()
        }
        guard let key = Self.key(create: false), let box = try? AES.GCM.SealedBox(combined: sealed), let json = try? AES.GCM.open(box, using: key),
              let data = try? JSONDecoder().decode(StudyData.self, from: json)
        else {
            // before the first unlock after a restart: do not overwrite what can not be read yet
            locked = !UIApplication.shared.isProtectedDataAvailable
            logger.error("StudyStore: starting empty")
            return StudyData()
        }
        return data
    }

    private static func key(create: Bool) -> SymmetricKey? {
        if let s = kcStudyKey.get(), let data = Data(base64Encoded: s), data.count == 32 { return SymmetricKey(data: data) }
        if !create { return nil }
        let key = SymmetricKey(size: .bits256)
        return kcStudyKey.set(key.withUnsafeBytes { Data($0) }.base64EncodedString()) ? key : nil
    }

    private func update(_ change: (inout StudyData) -> Void) {
        if locked && UIApplication.shared.isProtectedDataAvailable {
            locked = false
            data = read()
        }
        var next = data
        change(&next)
        if next == data { return }
        data = next
        if locked { return }
        saving?.cancel()
        let work = DispatchWorkItem {
            guard let key = Self.key(create: true), let json = try? JSONEncoder().encode(next), let sealed = try? AES.GCM.seal(json, using: key).combined else { return }
            do {
                try sealed.write(to: Self.file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            } catch {
                logger.error("StudyStore: not saved")
            }
        }
        saving = work
        queue.asyncAfter(deadline: .now() + 0.3, execute: work)
    }

    /// Called when the app's database is deleted, also by the self-destruct passcode.
    func wipe() {
        saving?.cancel()
        queue.sync {}
        try? FileManager.default.removeItem(at: Self.file)
        _ = kcStudyKey.remove()
        data = StudyData()
        StudyReminders.removeAll()
    }

    func forget(_ key: String, progress: Bool = true) {
        update { $0.forget(key, progress: progress) }
        StudyReminders.remove { studyKey($0, isIn: key) }
    }

    // Messages

    static func userKey(_ userId: Int64) -> String { "\(userId)/" }

    static func chatKey(_ chatInfo: ChatInfo) -> String { userKey(ChatModel.shared.currentUser?.userId ?? 0) + chatInfo.id }

    static func myName(_ chatInfo: ChatInfo) -> String {
        if case let .group(groupInfo, _) = chatInfo { groupInfo.membership.memberProfile.displayName } else { ChatModel.shared.currentUser?.displayName ?? "" }
    }

    /// The study data of a message, if its sender is allowed to send any.
    static func trusted(_ chatInfo: ChatInfo, _ item: ChatItem) -> Study? {
        guard case let .study(_, json)? = item.content.msgContent, item.meta.itemDeleted == nil else { return nil }
        let allowed = switch item.chatDir {
        case let .groupRcv(member): member.memberRole >= .moderator
        case .directRcv: if case let .direct(contact) = chatInfo { contact.isBot } else { false }
        default: false
        }
        return allowed ? parseStudy(json) : nil
    }

    /// Remembers what messages say, oldest first.
    func onItems(_ chatInfo: ChatInfo, _ items: [ChatItem]) {
        let studies = items.compactMap { Self.trusted(chatInfo, $0) }
        if studies.isEmpty { return }
        let key = Self.chatKey(chatInfo)
        let me = Self.myName(chatInfo)
        var timerChanged = false
        update { d in
            for s in studies where d.add(key, s, me: me) && s.kind == .timer { timerChanged = true }
        }
        if timerChanged, let timer = latest(key, .timer)?.timer {
            StudyReminders.setTimer(key, chatInfo, timer.people.contains(me) ? timer : nil)
        }
    }

    // What the screens read

    func latest(_ chat: String, _ kind: StudyKind) -> Study? { data.chats[chat]?[kind.rawValue] }

    func isLatest(_ chat: String, _ s: Study) -> Bool {
        guard let known = data.chats[chat]?[StudyData.objectKey(s)] else { return false }
        return known.at == s.at && known.rev == s.rev
    }

    func hasRoom(_ chat: String) -> Bool { data.chats[chat]?.isEmpty == false }

    func decks(_ chat: String) -> [StudyDeck] { data.decks(chat) }

    var today: Int { studyDay(studyNow()) }

    func cardState(_ chat: String, _ card: StudyCard) -> CardState { data.cards["\(chat)/\(card.id)"] ?? .new(today) }

    func dueCards(_ chat: String, _ deck: StudyDeck) -> [StudyCard] {
        let today = today
        return deck.cards.filter { cardState(chat, $0).due <= today }
    }

    func grade(_ chat: String, _ card: StudyCard, _ grade: StudyGrade) {
        let next = reviewCard(cardState(chat, card), grade, today)
        update { d in
            d.cards["\(chat)/\(card.id)"] = next
            d.days[today, default: DayLog()].reviews += 1
        }
    }

    func serversSet(_ done: String) { update { $0.servers.insert(done) } }

    func answer(_ chat: String, _ quizId: String) -> Int? { data.answers["\(chat)/\(quizId)"]?.option }

    func setAnswer(_ chat: String, _ quizId: String, _ option: Int) {
        update { d in
            let key = "\(chat)/\(quizId)"
            if d.answers[key] == nil { d.days[today, default: DayLog()].quizzes += 1 }
            d.answers[key] = QuizAnswer(option: option, at: studyNow())
            if d.answers.count > 200, let oldest = d.answers.min(by: { $0.value.at < $1.value.at }) { d.answers[oldest.key] = nil }
        }
    }

    func hasReminder(_ chat: String, _ item: DueItem) -> Bool { data.reminders.contains("\(chat)/\(item.id)") }

    func setReminder(_ chat: String, _ chatInfo: ChatInfo, _ item: DueItem, _ on: Bool) {
        let key = "\(chat)/\(item.id)"
        update { d in if on { d.reminders.insert(key) } else { d.reminders.remove(key) } }
        StudyReminders.setDue(key, chatInfo, on ? item : nil)
    }

    var streak: Int { studyStreak(Set(data.days.keys), today) }
}

/// Notifications this device sets for itself. They work without push, also when the app is closed.
enum StudyReminders {
    static let beforeDue: Int64 = 3_600_000
    private static let duePrefix = "study.due."
    private static let timerPrefix = "study.timer."

    static func setDue(_ key: String, _ chatInfo: ChatInfo, _ item: DueItem?) {
        set(duePrefix + key, chatInfo, at: item.map { $0.at - beforeDue }, title: "Due in an hour", body: item?.title)
    }

    static func setTimer(_ key: String, _ chatInfo: ChatInfo, _ timer: StudyTimer?) {
        let at = timer.flatMap { $0.running ? $0.endsAt : nil }
        let title: String = switch timer?.phase {
        case .focus: "Focus is over. Take a break."
        case .long: "The long break is over"
        default: "Break is over. Back to work."
        }
        set(timerPrefix + key, chatInfo, at: at, title: title, body: chatInfo.displayName)
    }

    private static func set(_ id: String, _ chatInfo: ChatInfo, at: Int64?, title: String, body: String?) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [id])
        let seconds = at.map { Double($0 - studyNow()) / 1000 } ?? 0
        if seconds < 1 { return }
        let content = UNMutableNotificationContent()
        content.title = title
        // the same setting that hides messages in notifications
        if let body, ntfPreviewModeGroupDefault.get() == .message { content.body = body }
        content.sound = .default
        content.targetContentIdentifier = chatInfo.id
        if let userId = ChatModel.shared.currentUser?.userId { content.userInfo = ["userId": userId] }
        center.add(UNNotificationRequest(identifier: id, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)))
    }

    static func remove(_ matching: @escaping (String) -> Bool) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { all in
            center.removePendingNotificationRequests(withIdentifiers: all.map(\.identifier).filter { id in
                [duePrefix, timerPrefix].contains { id.hasPrefix($0) && matching(String(id.dropFirst($0.count))) }
            })
        }
    }

    static func removeAll() { remove { _ in true } }
}
