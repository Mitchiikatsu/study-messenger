import SimpleXChat
import SwiftUI

/// A chat with study data in it. Every action is an ordinary command message.
struct StudyChat {
    let chat: Chat
    var key: String { StudyStore.chatKey(chat.chatInfo) }
    var me: String { StudyStore.myName(chat.chatInfo) }
    var canSend: Bool { chat.chatInfo.sendMsgEnabled }
    func send(_ command: String) { sendCommandMsg(chat, command) }
}

/// The pinned bar above a group: topic, goal, and the minutes left.
struct StudyHeader: View {
    @EnvironmentObject var theme: AppTheme
    @ObservedObject private var store = StudyStore.shared
    @ObservedObject var chat: Chat
    @State private var showRoom = false

    var body: some View {
        let s = StudyChat(chat: chat)
        if case .group(_, nil) = chat.chatInfo, store.hasRoom(s.key) {
            header(s)
                .appSheet(isPresented: $showRoom) { StudyRoomView(chat: chat) }
        }
    }

    private func header(_ s: StudyChat) -> some View {
        let c = theme.stationery
        let room = store.latest(s.key, .room)?.room
        let timer = store.latest(s.key, .timer)?.timer
        let topic = room?.topic ?? ""
        return HStack(spacing: 8) {
            Button { showRoom = true } label: {
                VStack(alignment: .leading, spacing: 4) {
                    (topic.isEmpty ? Text("No topic yet") : Text(verbatim: topic)).font(.headline).foregroundColor(c.ink).lineLimit(1)
                    if let goal = room?.goal, !goal.isEmpty { Highlighted(text: goal) }
                    if let timer, timer.phase != .idle {
                        StudyClock { now in
                            VStack(alignment: .leading, spacing: 2) {
                                StudyRuler(timer: timer, now: now)
                                HStack {
                                    phaseText(timer)
                                    Spacer()
                                    Text("\(timer.minutesLeft(now)) min left")
                                }
                                .font(.footnote)
                                .foregroundColor(c.inkSoft)
                                .lineLimit(1)
                            }
                        }
                    } else {
                        studyingText(room?.studying ?? []).font(.footnote).foregroundColor(c.inkSoft).lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(Text("Opens the study room"))
            if let timer, timer.phase != .idle, s.canSend, !timer.people.contains(s.me) {
                StudyButton(title: "Join") { s.send("/timer join") }.frame(width: 72)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(c.surface)
    }
}

private func studyingText(_ names: [String], _ max: Int = 3) -> Text {
    names.isEmpty ? Text("Nobody is studying right now") : Text("Studying now: \(studyNames(names, max))")
}

/// The whole study room, in one scrolling page.
struct StudyRoomView: View {
    @EnvironmentObject var theme: AppTheme
    @ObservedObject private var store = StudyStore.shared
    @ObservedObject var chat: Chat
    @State private var form: StudyForm?
    @State private var review: StudyDeck?

    var body: some View {
        let s = StudyChat(chat: chat)
        let room = store.latest(s.key, .room)?.room
        let studying = room?.studying ?? []
        let active = studying + (store.latest(s.key, .timer)?.timer.people ?? []).filter { !studying.contains($0) }
        let topic = room?.topic ?? ""
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                (topic.isEmpty ? Text("No topic yet") : Text(verbatim: topic)).font(.title).bold().padding(.top, 24).accessibilityAddTraits(.isHeader)
                if let goal = room?.goal, !goal.isEmpty { Highlighted(text: goal, lines: 3) }
                studyingText(active, 8).font(.subheadline).foregroundColor(theme.stationery.inkSoft)
                if s.canSend {
                    StudyButtons {
                        if studying.contains(s.me) { StudyButton(title: "I'm done for now", quiet: true) { s.send("/out") } }
                        else if !active.contains(s.me) { StudyButton(title: "I'm studying") { s.send("/in") } }
                        StudyButton(title: "Set topic", quiet: true) { form = StudyForm(title: "Topic", fields: ["Topic"]) { s.send("/topic \($0[0])") } }
                        StudyButton(title: "Set goal", quiet: true) { form = StudyForm(title: "Today's goal", fields: ["Today's goal"]) { s.send("/goal \($0[0])") } }
                    }
                }
                timerSection(s)
                deckSection(s)
                dueSection(s)
                notesSection(s, .questions)
                notesSection(s, .notes)
                StudyHeading("Your week")
                StudyWeek()
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 48)
        }
        .modifier(ThemedBackground())
        .appSheet(item: $form) { StudyFormView(form: $0) }
        .appSheet(item: $review) { StudyReviewView(chat: chat, deck: $0) }
    }

    @ViewBuilder private func timerSection(_ s: StudyChat) -> some View {
        StudyHeading("Timer")
        if let timer = store.latest(s.key, .timer)?.timer, timer.phase != .idle {
            StudyClock { now in
                VStack(spacing: 4) {
                    phaseText(timer).font(.subheadline)
                    Text(verbatim: countdownText(timer.remaining(now)))
                        .font(.custom("AtkinsonHyperlegible-Bold", size: 72, relativeTo: .largeTitle).monospacedDigit())
                        .foregroundColor(theme.stationery.ink)
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                    StudyRuler(timer: timer, now: now, tall: true)
                    if timer.running {
                        switch timer.phase {
                        case .focus: Text("Break at \(clockText(timer.endsAt))")
                        case .break: Text("Back to work at \(clockText(timer.endsAt))")
                        default: Text("Finishes at \(clockText(timer.endsAt))")
                        }
                    }
                    if !timer.people.isEmpty { Text("With \(studyNames(timer.people, 8))").multilineTextAlignment(.center) }
                }
                .font(.subheadline)
                .foregroundColor(theme.stationery.inkSoft)
                .frame(maxWidth: .infinity)
            }
            if s.canSend {
                StudyButtons {
                    if timer.people.contains(s.me) { StudyButton(title: "Leave", quiet: true) { s.send("/timer leave") } }
                    else { StudyButton(title: "Join") { s.send("/timer join") } }
                    if timer.pausedMs == nil { StudyButton(title: "Pause", quiet: true) { s.send("/timer pause") } }
                    else { StudyButton(title: "Resume") { s.send("/timer resume") } }
                    StudyButton(title: "Skip", quiet: true) { s.send("/timer skip") }
                    StudyButton(title: "Stop", quiet: true) { s.send("/timer stop") }
                }
                .padding(.top, 8)
            }
        } else {
            SoftText("No timer running")
            if s.canSend {
                StudyButtons {
                    StudyButton(title: "Start 25 minutes") { s.send("/timer start") }
                    StudyButton(title: "Start 50 minutes", quiet: true) { s.send("/timer start 50 10") }
                    StudyButton(title: "Other length", quiet: true) {
                        form = StudyForm(title: "Timer", fields: ["Focus minutes", "Break minutes"]) { s.send("/timer start \($0[0]) \($0[1])") }
                    }
                }
            }
        }
    }

    @ViewBuilder private func deckSection(_ s: StudyChat) -> some View {
        StudyHeading("Flashcards")
        let decks = store.decks(s.key)
        if decks.isEmpty { SoftText("No decks here yet. Add a card, or load a deck your group already has.") }
        ForEach(decks) { deck in
            let left = store.dueCards(s.key, deck).count
            VStack(alignment: .leading, spacing: 8) {
                Text(verbatim: deck.name).font(.headline)
                SoftText("\(deck.cards.count) cards, \(left) to review today")
                StudyButtons {
                    StudyButton(title: "Review", enabled: left > 0) { review = deck }
                    if s.canSend {
                        StudyButton(title: "Quiz the group", quiet: true) { s.send("/quiz \(deck.name)") }
                        StudyButton(title: "Refresh", quiet: true) { s.send("/deck \(deck.name)") }
                    }
                }
            }
            .modifier(StudyCardBackground())
        }
        if s.canSend {
            StudyButtons {
                StudyButton(title: "Add card", quiet: true) {
                    form = StudyForm(title: "Add card", fields: ["Deck", "Front", "Back"]) { v in
                        s.send("/card " + v.map { $0.replacingOccurrences(of: "|", with: "/") }.joined(separator: " | "))
                    }
                }
                StudyButton(title: "Load deck", quiet: true) { form = StudyForm(title: "Load deck", fields: ["Deck"]) { s.send("/deck \($0[0])") } }
            }
        }
    }

    @ViewBuilder private func dueSection(_ s: StudyChat) -> some View {
        StudyHeading("Deadlines")
        let items = store.latest(s.key, .due)?.dueItems ?? []
        if items.isEmpty { SoftText("No deadlines") }
        ForEach(items) { DueRow(s: s, item: $0) }
        if s.canSend {
            StudyButtons {
                StudyButton(title: "Add deadline", quiet: true) {
                    form = StudyForm(title: "Add deadline", fields: ["What is due", "Date, like 2027-01-15", "Time, like 18:00"], optional: 1) { v in
                        s.send("/due \(v[1]) \(v[2].isEmpty ? "" : v[2] + " ")\(v[0])")
                    }
                }
                StudyButton(title: "Refresh", quiet: true) { s.send("/due") }
            }
        }
    }

    @ViewBuilder private func notesSection(_ s: StudyChat, _ kind: StudyKind) -> some View {
        let questions = kind == .questions
        StudyHeading(questions ? "Questions for later" : "Pinned notes")
        ForEach((store.latest(s.key, kind)?.notes ?? []).filter { !questions || $0.open }) { note in
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: note.text).textSelection(.enabled)
                    SoftText("From \(note.by)")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if questions && s.canSend { StudyButton(title: "Solved", quiet: true) { s.send("/solved \(note.id)") }.frame(width: 96) }
            }
            .modifier(StudyCardBackground())
        }
        if s.canSend {
            StudyButtons {
                StudyButton(title: questions ? "Ask for later" : "Pin a note", quiet: true) {
                    form = StudyForm(title: questions ? "Ask for later" : "Pin a note", fields: [questions ? "Question" : "Note"]) { s.send((questions ? "/ask " : "/note ") + $0[0]) }
                }
                StudyButton(title: "Refresh", quiet: true) { s.send(questions ? "/questions" : "/notes") }
            }
        }
    }
}

private struct StudyCardBackground: ViewModifier {
    @EnvironmentObject var theme: AppTheme

    func body(content: Content) -> some View {
        content
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: StationerySize.card).fill(theme.stationery.surface))
    }
}

private struct DueRow: View {
    @EnvironmentObject var theme: AppTheme
    @ObservedObject private var store = StudyStore.shared
    let s: StudyChat
    let item: DueItem
    var inChat = false

    var body: some View {
        let c = theme.stationery
        VStack(spacing: 0) {
            Rectangle().fill(c.line).frame(height: 1)
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: item.title).font(.headline)
                    SoftText(verbatim: dateTimeText(item.at))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 8)
                if !item.done && item.at - StudyReminders.beforeDue > studyNow() {
                    let on = store.hasReminder(s.key, item)
                    icon(on ? "bell.fill" : "bell", on ? c.action : c.inkSoft, "Remind me about \(item.title) an hour before") {
                        store.setReminder(s.key, s.chat.chatInfo, item, !on)
                    }
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
                if item.done {
                    Image(systemName: "checkmark.circle.fill").foregroundColor(c.rest).frame(width: StationerySize.touch, height: StationerySize.touch).accessibilityLabel(Text("Done"))
                } else if s.canSend {
                    icon("checkmark.circle", c.inkSoft, "Mark \(item.title) as done") { s.send("/done \(item.id)") }
                }
            }
        }
    }

    private func icon(_ name: String, _ color: Color, _ label: LocalizedStringKey, _ action: @escaping () -> Void) -> some View {
        Image(systemName: name)
            .foregroundColor(color)
            .frame(width: StationerySize.touch, height: StationerySize.touch)
            .contentShape(Rectangle())
            .simultaneousGesture(TapGesture().onEnded(action))
            .accessibilityLabel(Text(label))
            .accessibilityAddTraits(.isButton)
            .accessibilityAction(.default, action)
    }
}

/// Flashcards. The grades stay on this device.
struct StudyReviewView: View {
    @EnvironmentObject var theme: AppTheme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ObservedObject private var store = StudyStore.shared
    let deck: StudyDeck
    private let key: String
    // The order is fixed when the screen opens. "Again" puts a card at the end.
    @State private var queue: [StudyCard]
    @State private var shown = false

    init(chat: Chat, deck: StudyDeck) {
        self.deck = deck
        let key = StudyStore.chatKey(chat.chatInfo)
        self.key = key
        _queue = State(initialValue: StudyStore.shared.dueCards(key, deck).shuffled())
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                if let card = queue.first { cardView(card) } else { finished }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 24)
        }
        .modifier(ThemedBackground())
    }

    @ViewBuilder private var finished: some View {
        Text("That's everything for today").font(.title).bold()
        SoftText("These cards come back when you are about to forget them.")
        StudyHeading("Your week")
        StudyWeek()
        StudyButton(title: "Done") { dismiss() }.padding(.top, 16)
    }

    @ViewBuilder private func cardView(_ card: StudyCard) -> some View {
        let c = theme.stationery
        Text(verbatim: deck.name).font(.title).bold()
        SoftText("\(queue.count) left today")
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: card.front).font(.title3).bold().padding(.horizontal, 16).padding(.top, 20).padding(.bottom, 14)
            Rectangle().fill(c.focus).frame(height: 2)
            if shown { Text(verbatim: card.back).font(.title3).padding(16) }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, minHeight: 236, alignment: .topLeading)
        .background(c.surface)
        .clipShape(RoundedRectangle(cornerRadius: StationerySize.card))
        .onTapGesture(perform: show)
        .padding(.vertical, 12)
        if shown {
            SoftText("How well did you know it?").frame(maxWidth: .infinity)
            HStack(spacing: 8) {
                grade(card, .again, "Again")
                grade(card, .hard, "Hard")
                grade(card, .good, "Good")
                grade(card, .easy, "Easy")
            }
        } else {
            StudyButton(title: "Show answer", action: show)
        }
    }

    private func show() { withAnimation(reduceMotion ? nil : .easeOut(duration: 0.2)) { shown = true } }

    private func grade(_ card: StudyCard, _ grade: StudyGrade, _ title: LocalizedStringKey) -> some View {
        let c = theme.stationery
        let pick = grade == .good
        return Button {
            store.grade(key, card, grade)
            queue.removeFirst()
            if grade == .again { queue.append(card) }
            shown = false
        } label: {
            VStack(spacing: 2) {
                Text(title).font(.subheadline).bold().foregroundColor(pick ? c.onAction : c.ink)
                Text(intervalText(reviewCard(store.cardState(key, card), grade, store.today).interval)).font(.caption).foregroundColor(pick ? c.onAction : c.inkSoft)
            }
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, minHeight: StationerySize.touch + 8)
            .background(RoundedRectangle(cornerRadius: StationerySize.control).fill(pick ? c.action : c.surface))
        }
        .buttonStyle(.plain)
    }
}

/// Draws a study message inside its bubble, or `text` when it has to be shown as text:
/// it is not from a trusted sender, not valid, or has been replaced by a newer one.
struct StudyMessage<Content: View>: View {
    @EnvironmentObject var theme: AppTheme
    @ObservedObject private var store = StudyStore.shared
    @ObservedObject var chat: Chat
    let chatItem: ChatItem
    @ViewBuilder let text: () -> Content
    @State private var review: StudyDeck?

    var body: some View {
        let s = StudyChat(chat: chat)
        if let study = StudyStore.trusted(chat.chatInfo, chatItem), store.isLatest(s.key, study), let card = card(s, study) {
            card
                .frame(maxWidth: 420, alignment: .leading)
                .padding(.horizontal, 12)
                .padding(.top, 8)
                .padding(.bottom, 20)
                .appSheet(item: $review) { StudyReviewView(chat: chat, deck: $0) }
        } else {
            text()
        }
    }

    private func card(_ s: StudyChat, _ study: Study) -> AnyView? {
        switch study.kind {
        case .quiz: return AnyView(QuizCard(s: s, study: study))
        case .timer: return study.timer.phase == .idle ? nil : AnyView(timerCard(s, study.timer))
        case .deck:
            guard let deck = store.decks(s.key).first(where: { $0.id == study.id }) else { return nil }
            return AnyView(deckCard(s, deck))
        case .due:
            let items = study.dueItems
            if study.isReminder || items.isEmpty { return nil }
            return AnyView(VStack(alignment: .leading, spacing: 6) {
                Text("Deadlines").font(.headline)
                ForEach(items.prefix(5)) { DueRow(s: s, item: $0) }
            })
        default: return nil
        }
    }

    private func timerCard(_ s: StudyChat, _ timer: StudyTimer) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            StudyClock { now in
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        phaseText(timer).font(.headline)
                        Spacer()
                        SoftText("\(timer.minutesLeft(now)) min left")
                    }
                    StudyRuler(timer: timer, now: now)
                }
            }
            if !timer.people.isEmpty { SoftText("With \(studyNames(timer.people))") }
            if s.canSend && !timer.people.contains(s.me) { StudyButton(title: "Join", inChat: true) { s.send("/timer join") } }
        }
    }

    private func deckCard(_ s: StudyChat, _ deck: StudyDeck) -> some View {
        let left = store.dueCards(s.key, deck).count
        return VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: deck.name).font(.headline)
            SoftText("\(deck.cards.count) cards, \(left) to review today")
            StudyButton(title: "Review", inChat: true, enabled: left > 0) { review = deck }
        }
    }
}

private struct QuizCard: View {
    @EnvironmentObject var theme: AppTheme
    @ObservedObject private var store = StudyStore.shared
    let s: StudyChat
    let study: Study

    var body: some View {
        let quiz = study.quiz
        if quiz.closed {
            content(quiz, seconds: 0)
        } else {
            StudyClock { now in content(quiz, seconds: Int((quiz.closesAt - now + 999) / 1000)) }
        }
    }

    private func content(_ quiz: StudyQuiz, seconds: Int) -> some View {
        let c = theme.stationery
        let open = !quiz.closed && seconds > 0
        let mine = store.answer(s.key, study.id)
        return VStack(alignment: .leading, spacing: 7) {
            if open { SoftText("\(seconds) s") } else if quiz.closed { SoftText("\(quiz.answered) answered") } else { SoftText("Closed") }
            Text(verbatim: quiz.question).font(.headline)
            ForEach(quiz.options.indices, id: \.self) { i in
                let letter = String(UnicodeScalar(UInt8(65 + i)))
                let right = quiz.closed && quiz.correct == i
                let choose = {
                    if !open || !s.canSend { return }
                    store.setAnswer(s.key, study.id, i)
                    s.send("/a \(letter)")
                }
                HStack(spacing: 10) {
                    Text(verbatim: letter).bold().foregroundColor(right ? c.rest : c.action)
                    Text(verbatim: quiz.options[i]).frame(maxWidth: .infinity, alignment: .leading)
                    if right { Image(systemName: "checkmark").foregroundColor(c.rest).accessibilityLabel(Text("Correct answer")) }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 7)
                .frame(minHeight: StationerySize.touch)
                .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(right ? c.rest : mine == i ? c.action : c.line, lineWidth: right || mine == i ? 2 : 1.5))
                .contentShape(Rectangle())
                .simultaneousGesture(TapGesture().onEnded(choose))
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(mine == i ? [.isButton, .isSelected] : .isButton)
                .accessibilityAction(.default, choose)
            }
            if quiz.closed { ForEach(quiz.scores.prefix(10), id: \.self) { SoftText(verbatim: "\($0.name): \($0.points)") } }
        }
    }
}

/// The running timer, under a chat in the list.
struct StudyChip: View {
    @EnvironmentObject var theme: AppTheme
    @ObservedObject private var store = StudyStore.shared
    @ObservedObject var chat: Chat

    var body: some View {
        if case .group = chat.chatInfo, let timer = store.latest(StudyStore.chatKey(chat.chatInfo), .timer)?.timer, timer.phase != .idle {
            StudyClock { now in
                if !timer.running || timer.remaining(now) > 0 {
                    (phaseText(timer) + Text(verbatim: ". ") + Text("\(timer.minutesLeft(now)) min left"))
                        .font(.footnote)
                        .bold()
                        .lineLimit(1)
                        .foregroundColor(timer.phase == .focus ? theme.stationery.focus : theme.stationery.rest)
                }
            }
        }
    }
}

/// In Settings: how to start, and this device's own numbers.
struct StudyGroupsView: View {
    @EnvironmentObject var theme: AppTheme

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                StudyHeading("Your week")
                StudyWeek()
                StudyHeading("Set up a study group")
                step(1, "Create a group, or open one you have.")
                step(2, "Add your study bot to it as a contact, and make the bot a moderator.")
                step(3, "Send /room in the group. The study bar appears at the top.")
                SoftText("The bot is a group member, so it receives the group's messages on the computer it runs on. Friends who use the official SimpleX Chat app can join in with commands. They can send /help to see them.")
                    .padding(.top, 8)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 48)
        }
        .frame(maxWidth: .infinity)
    }

    private func step(_ n: Int, _ text: LocalizedStringKey) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(verbatim: "\(n)").bold().foregroundColor(theme.stationery.action).frame(width: 24, alignment: .leading)
            Text(text)
        }
    }
}

struct AboutAppView: View {
    @EnvironmentObject var theme: AppTheme

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Image("icon-light").resizable().scaledToFit().frame(width: 72, height: 72).accessibilityHidden(true)
                Text(verbatim: StudyBrand.name).font(.title).bold()
                Text(verbatim: "Based on SimpleX Chat").bold()
                SoftText("This app is an independent, modified version of SimpleX Chat. It is not made or endorsed by SimpleX Chat Ltd.")
                link("Free software under the GNU AGPL, version 3", "https://www.gnu.org/licenses/agpl-3.0.html")
                if StudyBrand.sourceURL.isEmpty { SoftText("Source code: not published yet") } else { link("Source code of this app", StudyBrand.sourceURL) }
                link("SimpleX Chat source code", "https://github.com/simplex-chat/simplex-chat")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
        }
    }

    @ViewBuilder private func link(_ title: LocalizedStringKey, _ url: String) -> some View {
        if let url = URL(string: url) {
            Link(title, destination: url).foregroundColor(theme.stationery.action).frame(minHeight: StationerySize.touch)
        }
    }
}

/// A coloured square with the first letter, for chats without a picture.
struct LetterAvatar: View {
    @EnvironmentObject var theme: AppTheme
    let name: String
    let size: CGFloat

    static func letter(_ chatInfo: ChatInfo) -> String? {
        switch chatInfo {
        case .direct, .group: chatInfo.image == nil ? chatInfo.displayName.trimmingCharacters(in: .whitespaces).first.map { String($0).uppercased() } : nil
        default: nil
        }
    }

    var body: some View {
        let c = theme.stationery
        let colors = [(c.action, c.onAction), (c.focus, c.onFocus), (c.rest, c.onRest), (c.sent, c.onSent)]
        // the same colour on every device: the hash Kotlin uses
        let hash = name.utf16.reduce(Int32(0)) { $0 &* 31 &+ Int32($1) }
        let (back, front) = colors[Int(abs(hash % 4))]
        Text(verbatim: name.trimmingCharacters(in: .whitespaces).first.map { String($0).uppercased() } ?? "")
            .font(.custom("AtkinsonHyperlegible-Bold", fixedSize: size * 0.42))
            .foregroundColor(front)
            .frame(width: size * 0.92, height: size * 0.92)
            .background(RoundedRectangle(cornerRadius: size * 0.92 * StationerySize.avatarPercent / 100).fill(back))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}
