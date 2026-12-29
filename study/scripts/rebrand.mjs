// Writes the app's name, wording, identifiers and colours into both apps.
// Usage: node study/scripts/rebrand.mjs
// Always starts from the upstream release named in study/brand.properties, so it can be run any number of times.
import {readFileSync, writeFileSync, existsSync, readdirSync} from "node:fs"
import {execFileSync} from "node:child_process"
import {fileURLToPath} from "node:url"
import {dirname, join} from "node:path"

const root = fileURLToPath(new URL("../../", import.meta.url))
const brand = Object.fromEntries(readFileSync(join(root, "study/brand.properties"), "utf8").split(/\r?\n/)
  .filter(l => l && !l.startsWith("#")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
const NAME = brand["app.name"]
const tokens = JSON.parse(readFileSync(join(root, "design-tokens.json"), "utf8"))
const upstream = path => execFileSync("git", ["show", `${brand["upstream.tag"]}:${path}`], {cwd: root, encoding: "utf8", maxBuffer: 1 << 26})
const listUpstream = dir => execFileSync("git", ["ls-tree", "-r", "--name-only", brand["upstream.tag"], dir], {cwd: root, encoding: "utf8", maxBuffer: 1 << 26}).split("\n").filter(Boolean)
const write = (path, text) => writeFileSync(join(root, path), text)

// ---------- Wording ----------

// SimpleX Chat is a company that runs servers and had its protocol audited. Where a text is about them, the name stays.
const KEEP = /SimpleX Chat servers|SimpleX Chat and Flux|via a SimpleX Chat server|Trail of Bits|SimpleX servers|SimpleX protocol|SimpleX Network|(supports|supported|invested in) SimpleX|©/

// Texts replaced as a whole. Their translations are dropped, so other languages show the English.
const EXACT = {
  "Be free\\nin your network": "Study together,\\nprivately",
  "Private and secure messaging.": "Messages, flashcards and focus timers for your group.",
  "The first network where you own\\nyour contacts and groups.": "End-to-end encrypted. No phone number, no email, no account.",
  "Why SimpleX is built.": "How your privacy works",
  "Why SimpleX is built": "How your privacy works",
  "You were born without an account.": "How your privacy works",
  "Nobody tracked your conversations. No one drew a map of where you'd been. Privacy was never a feature — it was the way of life.":
    "Your messages, files and calls are encrypted on your device. Only the people you talk to can read them, not the servers in between.",
  "Then we moved online, and every platform asked for a piece of you — your name, your number, your friends. We accepted that the price of talking to others is letting someone know who we talk to. Every generation, people and tech, had it this way — telephone, email, messengers, social media. It seemed the only way possible.":
    "There is no account, phone number or user ID. Your profile and contacts are stored on this device, so keep a backup: nobody can restore them for you.",
  "There is another way. A network with no phone numbers. No usernames. No accounts. No user identities of any kind. A network that connects people and carries encrypted messages without knowing who is connected.":
    "This app uses the open SimpleX network and its encryption, unchanged. You can talk to people who use the SimpleX Chat app too.",
  "No account. No phone. No email. No ID.\\nThe most secure encryption.": "No account, phone number or email.\\nEnd-to-end encrypted.",
  "SimpleX": NAME,
  "Let's talk in SimpleX Chat": "Let's talk privately",
  "Hi!\\nConnect to me via SimpleX Chat: %s": "Hi!\\nConnect to me with this link: %s",
  "Send the link via any messenger - it's secure. Ask to paste into SimpleX.": "Send the link via any messenger - it's secure. Ask them to paste it into the app.",
}
const PHRASES = [
  [/SimpleX one-time invitation/g, "one-time invitation"], [/SimpleX contact address/g, "contact address"], [/SimpleX group link/g, "group link"],
  [/SimpleX channel link/g, "channel link"], [/SimpleX relay address/g, "relay address"], [/SimpleX links/g, "chat links"], [/SimpleX link/g, "chat link"],
  [/SimpleX [Aa]ddress/g, "contact address"], [/SimpleX public names/g, "public names"], [/SimpleX name/g, "public name"], [/SimpleX contacts/g, "contacts"], [/SimpleX Lock/g, "App lock"],
]
const named = s => s.replace(/SimpleX Chat/g, NAME).replace(/(?<![\w./])SimpleX(?![\w]|\.[a-z])/g, NAME)

/** English text -> our English text */
function english(s) {
  if (EXACT[s] !== undefined) return EXACT[s]
  if (KEEP.test(s)) return s
  for (const [re, to] of PHRASES) s = s.replace(re, (_, at) => at === 0 ? to[0].toUpperCase() + to.slice(1) : to)
  return named(s)
}
/** Translation of `source` -> our version of it, or undefined to drop it */
const translated = (source, s) => EXACT[source] !== undefined && source !== "SimpleX" ? undefined : source !== undefined && KEEP.test(source) ? s : named(s)

// ---------- Android and desktop strings ----------

const moko = "apps/multiplatform/common/src/commonMain/moko-resources/"
const plain = s => s.replace(/\\'/g, "'")
const xml = s => s.replace(/(?<!\\)'/g, "\\'")
const STRING = /([ \t]*)<string name="([^"]+)"([^>]*)>([\s\S]*?)<\/string>/g
const recolour = s => s.replace(/#0088ff/gi, tokens.color.light.action)
const base = upstream(moko + "base/strings.xml")
const source = new Map([...base.matchAll(STRING)].map(m => [m[2], plain(m[4])]))
write(moko + "base/strings.xml", recolour(base.replace(STRING, (_, i, k, a, v) =>
  `${i}<string name="${k}"${a}>${k === "theme_simplex" ? "Night blue" : xml(english(plain(v)))}</string>`)))
let files = 1
for (const path of listUpstream(moko).filter(p => p.endsWith("/strings.xml") && !p.includes("/base/"))) {
  write(path, recolour(upstream(path).replace(new RegExp(STRING.source + "\\r?\\n?", "g"), (all, i, k, a, v) => {
    const t = k === "theme_simplex" ? undefined : translated(source.get(k), plain(v))
    return t === undefined ? "" : all.replace(v, () => xml(t))
  })))
  files++
}

// ---------- iOS strings ----------
// In the Swift code the English text is the key, so our English goes into en.lproj and no code changes.

const ENTRY = /^"((?:[^"\\]|\\.)*)" = "((?:[^"\\]|\\.)*)";$/gm
const lists = listUpstream("apps/ios").filter(p => /\/[\w-]+\.lproj\/[^/]+\.strings$/.test(p) && !p.includes("xcloc"))
const byTable = Map.groupBy(lists, p => p.replace(/[\w-]+\.lproj\//, ""))
for (const paths of byTable.values()) {
  const keys = new Set()
  let english0
  for (const path of paths) {
    const text = upstream(path)
    if (path.includes("/en.lproj/")) { english0 = [path, text]; continue }
    for (const m of text.matchAll(ENTRY)) keys.add(m[1])
    write(path, text.replace(ENTRY, (all, k, v) => {
      const t = translated(k, v)
      return `"${k}" = "${t ?? english(k)}";`
    }))
    files++
  }
  if (!english0) continue
  const [path, text] = english0
  const have = new Set([...text.matchAll(ENTRY)].map(m => m[1]))
  const added = [...keys].filter(k => !have.has(k) && english(k) !== k).sort().map(k => `"${k}" = "${english(k)}";`)
  write(path, `${text.replace(ENTRY, (_, k, v) => `"${k}" = "${english(v)}";`).trimEnd()}\n${added.length ? `\n/* Added by study/scripts/rebrand.mjs */\n${added.join("\n")}\n` : ""}`)
  files++
}

// ---------- Colours ----------

const snake = k => k
const colours = Object.keys(tokens.color.light)
const hex = h => `0xFF${h.slice(1).toUpperCase()}`
write("apps/multiplatform/common/src/commonMain/kotlin/chat/simplex/common/study/StationeryTokens.kt", `package chat.simplex.common.study

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Written by study/scripts/rebrand.mjs from design-tokens.json. Change that file, not this one.

class Stationery(
${colours.map(k => `  val ${snake(k)}: Color,`).join("\n")}
)
${["light", "dark"].map(m => `
val Stationery${m[0].toUpperCase() + m.slice(1)} = Stationery(
${colours.map(k => `  ${snake(k)} = Color(${hex(tokens.color[m][k])}),`).join("\n")}
)`).join("\n")}

object StationerySize {
  val title = ${tokens.type.size.title}.sp
  val card = ${tokens.radius.card}.dp
  val control = ${tokens.radius.control}.dp
  val bubble = ${tokens.radius.bubble}.dp
  val bubbleTail = ${tokens.radius.bubbleTail}.dp
  val touch = ${tokens.density.touch}.dp
  const val avatarPercent = ${tokens.radius.avatarPercent}f
}
`)

const swiftDir = "apps/ios/SimpleXChat/Theme/"
if (existsSync(join(root, swiftDir))) write(swiftDir + "StationeryTokens.swift", `import SwiftUI

// Written by study/scripts/rebrand.mjs from design-tokens.json. Change that file, not this one.

public struct Stationery {
${colours.map(k => `    public let ${k}: Color`).join("\n")}

${["light", "dark"].map(m => `    public static let ${m} = Stationery(
${colours.map(k => { const n = parseInt(tokens.color[m][k].slice(1), 16); return `        ${k}: Color(.sRGB, red: ${(n >> 16) / 1}/255, green: ${(n >> 8) & 255}/255, blue: ${n & 255}/255)` }).join(",\n")}
    )`).join("\n\n")}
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
    public static let title: CGFloat = ${tokens.type.size.title}
    public static let card: CGFloat = ${tokens.radius.card}
    public static let control: CGFloat = ${tokens.radius.control}
    public static let bubble: CGFloat = ${tokens.radius.bubble}
    public static let touch: CGFloat = ${tokens.density.touch}
    public static let avatarPercent: Double = ${tokens.radius.avatarPercent}
}

public enum StudyBrand {
    public static let name = ${JSON.stringify(NAME)}
    public static let sourceURL = ${JSON.stringify(brand["source.url"])}
    public static let bundleId = ${JSON.stringify(brand["ios.bundle"])}
    /// From the build settings STUDY_SMP_SERVERS and STUDY_XFTP_SERVERS, because they contain a password.
    public static let smpServers = Bundle.main.object(forInfoDictionaryKey: "StudySMPServers") as? String ?? ""
    public static let xftpServers = Bundle.main.object(forInfoDictionaryKey: "StudyXFTPServers") as? String ?? ""
    /// Whether this build can receive push notifications.
    public static let push = ${brand["ios.push"] === "yes"}
}
`)
console.log(`${NAME}: ${files} string files, colours for Android and iOS`)

await import("./ios-project.mjs")
