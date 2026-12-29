import SimpleXChat
import SwiftUI

// Small pieces shared by the study screens. Values come from design-tokens.json through StationeryTokens.

extension AppTheme {
    var stationery: Stationery { colors.isLight ? .light : .dark }
}

private let regularFace = "AtkinsonHyperlegible-Regular"
private let boldFace = "AtkinsonHyperlegible-Bold"

/// The text styles of the whole app, in the app's typeface. They replace SwiftUI's own within this target, and follow the text size setting.
extension Font {
    private static func face(_ size: CGFloat, _ style: TextStyle, bold: Bool = false) -> Font { .custom(bold ? boldFace : regularFace, size: size, relativeTo: style) }

    static var largeTitle: Font { face(30, .largeTitle) }
    static var title: Font { face(StationerySize.title, .title) }
    static var title2: Font { face(22, .title2) }
    static var title3: Font { face(20, .title3) }
    static var headline: Font { face(17, .headline, bold: true) }
    static var body: Font { face(17, .body) }
    static var callout: Font { face(16, .callout) }
    static var subheadline: Font { face(15, .subheadline) }
    static var footnote: Font { face(13, .footnote) }
    static var caption: Font { face(12, .caption) }
    static var caption2: Font { face(11, .caption2) }
}

/// The same for text drawn with UIKit, as messages are.
func studyUIFont(_ style: UIFont.TextStyle) -> UIFont {
    let system = UIFont.preferredFont(forTextStyle: style)
    return UIFont(name: style == .headline ? boldFace : regularFace, size: system.pointSize) ?? system
}

struct StudyButton: View {
    @EnvironmentObject var theme: AppTheme
    let title: LocalizedStringKey
    var quiet = false
    /// Messages have their own gestures, which a Button inside them would lose to.
    var inChat = false
    var enabled = true
    let action: () -> Void

    var body: some View {
        if inChat {
            label
                .contentShape(Rectangle())
                .simultaneousGesture(TapGesture().onEnded { if enabled { action() } })
                .accessibilityAddTraits(.isButton)
                .accessibilityAction { if enabled { action() } }
        } else {
            Button(action: action) { label }
                .buttonStyle(.plain)
                .disabled(!enabled)
        }
    }

    private var label: some View {
        let c = theme.stationery
        let shape = RoundedRectangle(cornerRadius: StationerySize.control)
        return Text(title)
            .font(.subheadline)
            .bold()
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .foregroundColor(!enabled ? c.inkSoft : quiet ? c.action : c.onAction)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: StationerySize.touch)
            .background(shape.fill(quiet ? Color.clear : enabled ? c.action : c.line))
            .overlay(shape.strokeBorder(quiet ? c.line : Color.clear, lineWidth: 1.5))
    }
}

/// Buttons in as many columns as fit.
struct StudyButtons<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 148), spacing: 8)], spacing: 8) { content }
    }
}

struct SoftText: View {
    @EnvironmentObject var theme: AppTheme
    let text: Text

    init(_ key: LocalizedStringKey) { text = Text(key) }
    init(verbatim: String) { text = Text(verbatim: verbatim) }

    var body: some View {
        text.font(.subheadline).foregroundColor(theme.stationery.inkSoft).fixedSize(horizontal: false, vertical: true)
    }
}

struct StudyHeading: View {
    let title: LocalizedStringKey

    init(_ title: LocalizedStringKey) { self.title = title }

    var body: some View {
        Text(title).font(.title3).bold().padding(.top, 24).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
    }
}

/// Text with a stroke of highlighter behind it.
struct Highlighted: View {
    @EnvironmentObject var theme: AppTheme
    let text: String
    var lines = 1

    var body: some View {
        Text(verbatim: text)
            .font(.callout)
            .lineLimit(lines)
            .foregroundColor(theme.stationery.onSent)
            .padding(.horizontal, 6)
            .background(RoundedRectangle(cornerRadius: 3).fill(theme.stationery.sent).padding(.vertical, 1))
    }
}

/// A ruler with a mark per minute. Minutes that have passed fade.
struct StudyRuler: View {
    @EnvironmentObject var theme: AppTheme
    let timer: StudyTimer
    let now: Int64
    var tall = false

    var body: some View {
        let c = theme.stationery
        let color = timer.phase == .focus ? c.focus : c.rest
        let total = min(max(Int((timer.lengthMs + 59_999) / 60_000), 1), 180)
        let left = timer.minutesLeft(now)
        Canvas { context, size in
            let stroke = min(tall ? 3 : 2, size.width / CGFloat(total + 1) / 1.6)
            context.fill(Path(CGRect(x: 0, y: 0, width: size.width, height: 2)), with: .color(color))
            for i in 0...total {
                let x = CGFloat(i) * (size.width - stroke) / CGFloat(total)
                let mark = CGRect(x: x, y: 0, width: stroke, height: size.height * (i % 5 == 0 ? 0.88 : 0.44))
                context.fill(Path(mark), with: .color(total - i > left ? c.line : color))
            }
        }
        .frame(height: tall ? 44 : 18)
        .accessibilityElement()
        .accessibilityLabel(Text("\(left) min left"))
    }
}

/// Redraws its content each second, with the time.
struct StudyClock<Content: View>: View {
    @ViewBuilder let content: (Int64) -> Content

    var body: some View {
        TimelineView(.periodic(from: Date(timeIntervalSince1970: Date().timeIntervalSince1970.rounded(.down)), by: 1)) { context in
            content(Int64(context.date.timeIntervalSince1970 * 1000))
        }
    }
}

func phaseText(_ timer: StudyTimer) -> Text {
    let phase = switch timer.phase {
    case .idle: Text("No timer running")
    case .focus: Text("Focus, round \(timer.round) of 4")
    case .break: Text("Break")
    case .long: Text("Long break")
    }
    return timer.pausedMs == nil ? phase : phase + Text(verbatim: ", ") + Text("paused")
}

func studyNames(_ names: [String], _ max: Int = 3) -> String {
    names.prefix(max).joined(separator: ", ") + (names.count > max ? " +\(names.count - max)" : "")
}

private func studyDate(_ ms: Int64) -> Date { Date(timeIntervalSince1970: Double(ms) / 1000) }

func clockText(_ ms: Int64) -> String { studyDate(ms).formatted(date: .omitted, time: .shortened) }

func dateTimeText(_ ms: Int64) -> String { studyDate(ms).formatted(.dateTime.weekday().day().month().hour().minute()) }

func countdownText(_ ms: Int64) -> String {
    let s = (ms + 999) / 1000
    return String(format: "%lld:%02lld", s / 60, s % 60)
}

func intervalText(_ days: Int) -> LocalizedStringKey {
    switch days {
    case 0: "today"
    case 1: "1 day"
    default: "\(days) days"
    }
}

/// Text fields that together make one command.
struct StudyForm: Identifiable {
    let id = UUID()
    let title: LocalizedStringKey
    let fields: [LocalizedStringKey]
    var optional = 0
    let send: ([String]) -> Void
}

struct StudyFormView: View {
    @EnvironmentObject var theme: AppTheme
    @Environment(\.dismiss) private var dismiss
    let form: StudyForm
    @State private var values: [String]

    init(form: StudyForm) {
        self.form = form
        _values = State(initialValue: Array(repeating: "", count: form.fields.count))
    }

    var body: some View {
        let clean = values.map { String($0.prefix(300)).replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespaces) }
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(form.title).font(.title).bold().padding(.top, 24)
                ForEach(form.fields.indices, id: \.self) { i in
                    VStack(alignment: .leading, spacing: 4) {
                        SoftText(form.fields[i]).accessibilityHidden(true)
                        TextField(form.fields[i], text: $values[i], prompt: Text(verbatim: ""))
                            .padding(.horizontal, 12)
                            .frame(minHeight: StationerySize.touch)
                            .overlay(RoundedRectangle(cornerRadius: StationerySize.control).strokeBorder(theme.stationery.inkSoft, lineWidth: 1))
                    }
                }
                StudyButton(title: "Send", enabled: !clean.dropLast(form.optional).contains("")) {
                    form.send(clean)
                    dismiss()
                }
                .padding(.top, 8)
            }
            .padding(.horizontal, 16)
        }
        .modifier(ThemedBackground())
    }
}

/// Seven days, highlighted when something was studied.
struct StudyWeek: View {
    @EnvironmentObject var theme: AppTheme
    @ObservedObject private var store = StudyStore.shared

    var body: some View {
        let c = theme.stationery
        let today = store.today
        let monday = today - (today + 3) % 7 // 1970-01-01 was a Thursday
        let week = (monday...monday + 6).compactMap { store.data.days[$0] }
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                ForEach(0..<7, id: \.self) { i in
                    let did = store.data.days[monday + i] != nil
                    Text(verbatim: Calendar.current.veryShortStandaloneWeekdaySymbols[(i + 1) % 7])
                        .fontWeight(did ? .bold : .regular)
                        .foregroundColor(did ? c.onSent : c.ink)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 6).fill(did ? c.sent : c.surface))
                }
            }
            switch store.streak {
            case 0: SoftText("Study today to start a streak. Only on this device.")
            case 1: SoftText("1 day in a row. Only on this device.")
            default: SoftText("\(store.streak) days in a row. Only on this device.")
            }
            SoftText("This week: \(week.map(\.focusMin).reduce(0, +)) focus min, \(week.map(\.reviews).reduce(0, +)) cards reviewed")
        }
    }
}
