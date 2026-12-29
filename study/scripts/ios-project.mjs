// Sets the iOS app's identifiers and rights, and adds our files to the Xcode project.
// Run by rebrand.mjs. Always starts from the upstream release named in study/brand.properties.
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from "node:fs"
import {createHash} from "node:crypto"
import {execFileSync} from "node:child_process"
import {fileURLToPath} from "node:url"
import {join} from "node:path"

const root = fileURLToPath(new URL("../../", import.meta.url))
const brand = Object.fromEntries(readFileSync(join(root, "study/brand.properties"), "utf8").split(/\r?\n/)
  .filter(l => l && !l.startsWith("#")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
const upstream = path => execFileSync("git", ["show", `${brand["upstream.tag"]}:apps/ios/${path}`], {cwd: root, encoding: "utf8", maxBuffer: 1 << 26})
const write = (path, text) => writeFileSync(join(root, "apps/ios", path), text)
const change = (s, from, to) => {
  if (!(typeof from === "string" ? s.includes(from) : from.test(s))) throw Error(`ios-project: upstream changed, not found: ${from}`)
  return s.replaceAll(from, to)
}
const ID = brand["ios.bundle"], NAME = brand["app.name"], push = brand["ios.push"] === "yes"

// ---------- Rights ----------

// Links on simplex.chat belong to the official app. The others need a paid account, and two of them Apple's approval.
const drop = (s, key) => change(s, new RegExp(`\\t<key>${key.replaceAll(".", "\\.")}</key>\\r?\\n\\t(<array>[\\s\\S]*?</array>|<string>.*?</string>|<true/>)\\r?\\n`, "g"), "")
for (const path of ["SimpleX (iOS).entitlements", "SimpleX NSE/SimpleX NSE.entitlements", "SimpleX SE/SimpleX SE.entitlements"]) {
  let s = change(upstream(path), "chat.simplex.app", ID)
  if (path.includes("(iOS)")) {
    for (const key of ["com.apple.developer.associated-domains", "com.apple.developer.networking.multicast", "com.apple.developer.device-information.user-assigned-device-name"]) s = drop(s, key)
    if (!push) s = drop(s, "aps-environment")
  }
  if (path.includes("NSE")) s = drop(s, "com.apple.developer.usernotifications.filtering")
  write(path, s)
}

// ---------- Info.plist and fonts ----------

const fonts = ["Regular", "Bold", "Italic", "BoldItalic"].map(f => `AtkinsonHyperlegible-${f}.ttf`)
let info = change(upstream("SimpleX--iOS--Info.plist"), "chat.simplex.app", ID)
info = change(info, "\t<key>UIBackgroundModes</key>", `\t<key>StudySMPServers</key>\n\t<string>$(STUDY_SMP_SERVERS)</string>\n\t<key>StudyXFTPServers</key>\n\t<string>$(STUDY_XFTP_SERVERS)</string>\n\t<key>UIAppFonts</key>\n\t<array>\n${fonts.map(f => `\t\t<string>${f}</string>`).join("\n")}\n\t</array>\n\t<key>UIBackgroundModes</key>`)
if (!push) info = change(info, "\t\t<string>remote-notification</string>\n", "")
write("SimpleX--iOS--Info.plist", info)
mkdirSync(join(root, "apps/ios/Shared/Study/Fonts"), {recursive: true})
for (const f of [...fonts, "OFL.txt"]) copyFileSync(join(root, "study/design/fonts", f), join(root, "apps/ios/Shared/Study/Fonts", f))

// ---------- Xcode project ----------

let p = upstream("SimpleX.xcodeproj/project.pbxproj")
p = change(p, "5NN7GUYB6T", brand["ios.team"] || '""')
p = change(p, /PRODUCT_BUNDLE_IDENTIFIER = "?chat\.simplex\.(app|Tests-iOS|SimpleXChat)([^";]*)"?;/g, (_, what, rest) => `PRODUCT_BUNDLE_IDENTIFIER = "${ID}${what === "app" ? "" : "." + what}${rest}";`)
p = change(p, /(_UsageDescription|UsageDescription) = "SimpleX /g, `$1 = "${NAME} `)
p = change(p, /INFOPLIST_KEY_CFBundleDisplayName = "SimpleX (NSE|SE)"/g, `INFOPLIST_KEY_CFBundleDisplayName = "${NAME}"`)
p = change(p, /(\t+)(INFOPLIST_KEY_NSCameraUsageDescription)/g, `$1INFOPLIST_KEY_CFBundleDisplayName = "${NAME}";\n$1$2`)

const uid = s => createHash("sha256").update("study:" + s).digest("hex").slice(0, 24).toUpperCase()
const insertAfter = (marker, text) => { p = change(p, marker, marker + text) }
const list = (id, key, entries) => { // adds to `key = (` of the object with this id
  const re = new RegExp(`(\\n\\t\\t${id} /\\*[^\\n]*\\*/ = \\{[\\s\\S]*?\\n\\t\\t\\t${key} = \\(\\n)`)
  p = change(p, new RegExp(re.source, "g"), (_, head) => head + entries.map(([i, name]) => `\t\t\t\t${i} /* ${name} */,\n`).join(""))
}
function add(path, group, phase, phaseName) {
  const name = path.split("/").pop(), file = uid(path), build = uid(path + ":build")
  const type = name.endsWith(".swift") ? "sourcecode.swift" : "file"
  insertAfter("/* Begin PBXBuildFile section */\n", `\t\t${build} /* ${name} in ${phaseName} */ = {isa = PBXBuildFile; fileRef = ${file} /* ${name} */; };\n`)
  insertAfter("/* Begin PBXFileReference section */\n", `\t\t${file} /* ${name} */ = {isa = PBXFileReference; lastKnownFileType = ${type}; name = ${name}; path = ${JSON.stringify(path)}; sourceTree = SOURCE_ROOT; };\n`)
  list(group, "children", [[file, name]])
  list(phase, "files", [[build, `${name} in ${phaseName}`]])
}
/** The id of the group or build phase that holds this file */
const holder = (entry, section) => {
  const body = p.slice(p.indexOf(`/* Begin ${section} section */`), p.indexOf(`/* End ${section} section */`))
  const at = body.indexOf(entry)
  if (at < 0) throw Error(`ios-project: ${entry} not found`)
  return [...body.slice(0, at).matchAll(/\n\t\t([0-9A-F]{24}) \/\*/g)].pop()[1]
}
const appGroup = holder("/* HowItWorks.swift */", "PBXGroup"), appSources = holder("/* HowItWorks.swift in Sources */", "PBXSourcesBuildPhase")
const appResources = holder("/* sounds in Resources */", "PBXResourcesBuildPhase")
const coreGroup = holder("/* JSON.swift */", "PBXGroup"), coreSources = holder("/* JSON.swift in Sources */", "PBXSourcesBuildPhase")
const testGroup = holder("/* SnapshotTests.swift */", "PBXGroup"), testSources = holder("/* SnapshotTests.swift in Sources */", "PBXSourcesBuildPhase")
for (const f of ["StudyStore", "StudyServers", "StudyUi", "StudyScreens"]) add(`Shared/Study/${f}.swift`, appGroup, appSources, "Sources")
for (const f of fonts) add(`Shared/Study/Fonts/${f}`, appGroup, appResources, "Resources")
for (const f of ["StudyModel.swift", "Theme/StationeryTokens.swift"]) add(`SimpleXChat/${f}`, coreGroup, coreSources, "Sources")
add("SimpleX Snapshots/StudyTests.swift", testGroup, testSources, "Sources")
write("SimpleX.xcodeproj/project.pbxproj", p)
console.log(`iOS: ${ID}, ${push ? "with" : "without"} push`)
