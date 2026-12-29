import SwiftUI

// Written by study/scripts/rebrand.mjs from design-tokens.json. Change that file, not this one.

public struct Stationery {
    public let background: Color
    public let surface: Color
    public let ink: Color
    public let inkSoft: Color
    public let line: Color
    public let action: Color
    public let onAction: Color
    public let sent: Color
    public let onSent: Color
    public let sentQuote: Color
    public let received: Color
    public let onReceived: Color
    public let receivedQuote: Color
    public let focus: Color
    public let onFocus: Color
    public let rest: Color
    public let onRest: Color
    public let danger: Color

    public static let light = Stationery(
        background: Color(.sRGB, red: 241/255, green: 244/255, blue: 243/255),
        surface: Color(.sRGB, red: 255/255, green: 255/255, blue: 255/255),
        ink: Color(.sRGB, red: 20/255, green: 32/255, blue: 29/255),
        inkSoft: Color(.sRGB, red: 85/255, green: 100/255, blue: 95/255),
        line: Color(.sRGB, red: 205/255, green: 214/255, blue: 210/255),
        action: Color(.sRGB, red: 42/255, green: 70/255, blue: 200/255),
        onAction: Color(.sRGB, red: 255/255, green: 255/255, blue: 255/255),
        sent: Color(.sRGB, red: 251/255, green: 234/255, blue: 116/255),
        onSent: Color(.sRGB, red: 30/255, green: 27/255, blue: 0/255),
        sentQuote: Color(.sRGB, red: 240/255, green: 218/255, blue: 76/255),
        received: Color(.sRGB, red: 255/255, green: 255/255, blue: 255/255),
        onReceived: Color(.sRGB, red: 20/255, green: 32/255, blue: 29/255),
        receivedQuote: Color(.sRGB, red: 231/255, green: 236/255, blue: 234/255),
        focus: Color(.sRGB, red: 194/255, green: 58/255, blue: 34/255),
        onFocus: Color(.sRGB, red: 255/255, green: 255/255, blue: 255/255),
        rest: Color(.sRGB, red: 27/255, green: 117/255, blue: 83/255),
        onRest: Color(.sRGB, red: 255/255, green: 255/255, blue: 255/255),
        danger: Color(.sRGB, red: 179/255, green: 38/255, blue: 30/255)
    )

    public static let dark = Stationery(
        background: Color(.sRGB, red: 15/255, green: 21/255, blue: 20/255),
        surface: Color(.sRGB, red: 26/255, green: 34/255, blue: 32/255),
        ink: Color(.sRGB, red: 230/255, green: 236/255, blue: 234/255),
        inkSoft: Color(.sRGB, red: 157/255, green: 171/255, blue: 166/255),
        line: Color(.sRGB, red: 51/255, green: 64/255, blue: 60/255),
        action: Color(.sRGB, red: 163/255, green: 180/255, blue: 255/255),
        onAction: Color(.sRGB, red: 13/255, green: 26/255, blue: 92/255),
        sent: Color(.sRGB, red: 75/255, green: 69/255, blue: 16/255),
        onSent: Color(.sRGB, red: 251/255, green: 243/255, blue: 192/255),
        sentQuote: Color(.sRGB, red: 94/255, green: 87/255, blue: 24/255),
        received: Color(.sRGB, red: 33/255, green: 43/255, blue: 40/255),
        onReceived: Color(.sRGB, red: 230/255, green: 236/255, blue: 234/255),
        receivedQuote: Color(.sRGB, red: 45/255, green: 57/255, blue: 54/255),
        focus: Color(.sRGB, red: 255/255, green: 138/255, blue: 114/255),
        onFocus: Color(.sRGB, red: 61/255, green: 10/255, blue: 0/255),
        rest: Color(.sRGB, red: 111/255, green: 211/255, blue: 168/255),
        onRest: Color(.sRGB, red: 0/255, green: 48/255, blue: 29/255),
        danger: Color(.sRGB, red: 255/255, green: 180/255, blue: 171/255)
    )
}

extension Stationery {
    func palette(isLight: Bool) -> Colors {
        Colors(primary: action, primaryVariant: action, secondary: inkSoft, secondaryVariant: line, background: background, surface: surface, error: danger, onBackground: ink, onSurface: ink, isLight: isLight)
    }

    var appPalette: AppColors {
        AppColors(title: ink, primaryVariant2: receivedQuote, sentMessage: sent, sentQuote: sentQuote, receivedMessage: received, receivedQuote: receivedQuote)
    }
}

public enum StationerySize {
    public static let title: CGFloat = 26
    public static let card: CGFloat = 10
    public static let control: CGFloat = 10
    public static let bubble: CGFloat = 14
    public static let touch: CGFloat = 48
    public static let avatarPercent: Double = 28
}

public enum StudyBrand {
    public static let name = "Study Messenger"
    public static let sourceURL = "https://github.com/Mitchiikatsu/study-messenger"
    public static let bundleId = "app.studymessenger.placeholder"
    /// From the build settings STUDY_SMP_SERVERS and STUDY_XFTP_SERVERS, because they contain a password.
    public static let smpServers = Bundle.main.object(forInfoDictionaryKey: "StudySMPServers") as? String ?? ""
    public static let xftpServers = Bundle.main.object(forInfoDictionaryKey: "StudyXFTPServers") as? String ?? ""
    /// Whether this build can receive push notifications.
    public static let push = false
}
