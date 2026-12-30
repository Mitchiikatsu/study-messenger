# Fork plan

A private study-group messenger based on SimpleX Chat. Fork point: upstream tag `v7.1.10`
(`3d1abbbb916dc742f3fec82fe2901d813be73a40`). Work happens on branch `study-main`; the upstream remote is `upstream`.

Name: **Study Messenger**. Android and iOS ID: `app.studymessenger.chat`. Both are final: changing the ID later makes it a different app.
Both live in `study/brand.properties` and must be final before anyone installs a build.

## Architecture

| Part | Where | How it talks to the core |
| --- | --- | --- |
| Core: protocol, encryption, storage, networking | `src/` (Haskell), plus the separate `simplexmq` library | It *is* the core |
| Android and desktop UI | `apps/multiplatform/` (Kotlin, Compose) | `common/.../platform/Core.kt` -> JNI `simplex-api.c` -> `libsimplex.so`; string commands in, JSON out |
| iOS UI | `apps/ios/` (SwiftUI) | `SimpleXChat/API.swift` -> C functions in `SimpleX.h` -> static `libHSsimplex-chat*.a` |
| iOS notification and share extensions | `apps/ios/SimpleX NSE`, `apps/ios/SimpleX SE` | Same framework; share the database through an App Group |
| Bots | `packages/simplex-chat-nodejs` (npm `simplex-chat`) | Native add-on -> `libsimplex`; prebuilt for Windows, macOS, Linux |

All encryption happens in the core. The UIs never see keys used on the wire, so UI work cannot weaken it.

## Build path on this PC (Windows 11, i5-13420H, 16 GB)

| Need | Status |
| --- | --- |
| JDK 17 | Installed |
| Gradle 8.12 | Fetched by the wrapper |
| Android SDK 36, NDK 23.1.7779620, CMake 3.22.1 | In `C:\dev\android-sdk` |
| Android core library (`libsimplex.so`, `libsupport.so`) | Not published separately (the Hydra links upstream scripts expect return 404). Taken unmodified from the official v7.1.10 APKs, whose SHA-256 is checked against the GitHub release. See `study/scripts/fetch-android-core.sh` |
| Haskell, Nix, WSL, Docker | Not installed, not needed while the core is unmodified |
| Xcode | **Impossible here: iOS cannot be built on Windows** |

AGPL note: the core binary is upstream's own build of the same tag, and its source is in this repository.

### iOS

- Upstream's `.github/workflows/ios-sim.yml` builds the iOS core (30-45 min) and the app on GitHub's `macos-26` runners.
  A trimmed copy of that approach can build our app for a real iPhone without owning a Mac. macOS runners are free for
  public repositories.
- That needs the fork on GitHub, which waits for the owner's approval.
- Core library for iOS: built by `scripts/ci/ios-sim/build-core.sh`, then `scripts/ios/prepare.sh` puts it in `apps/ios/Libraries/`.
- Signing: team `5NN7GUYB6T` is SimpleX's and is hardcoded in `project.pbxproj` and `SimpleXChat/KeyChain.swift`. It must change.

## Where things live

| Concern | Android / shared | iOS |
| --- | --- | --- |
| Colours, type, shapes | `common/.../ui/theme/{Color,Theme,Type,Shape}.kt` | `Shared/Theme/`, `SimpleXChat/Theme/` |
| Strings | `common/src/commonMain/moko-resources/**/strings.xml` (39 language files mention SimpleX) | `SimpleX Localizations/`, `*.lproj` |
| Icons | `android/src/main/res/mipmap*`, moko `images/` | `Shared/Assets.xcassets` |
| App ID | `android/build.gradle.kts` | `project.pbxproj`, `*.entitlements`, `AppGroup.swift`, `KeyChain.swift`, `Info.plist` |
| Web-link handling | `AndroidManifest.xml` | `SimpleX (iOS).entitlements` |

### Rules that follow

- Keep the Kotlin and Swift **package names** (`chat.simplex.*`). They are not user-visible, and renaming them would
  touch every file and make upstream merges painful. Only the application ID and bundle IDs change.
- `assets/ASSETS_LICENSE.md` makes **all** upstream illustrations and icons proprietary, wherever they are in the repo.
  The app builds without `assets/` by default. Icons elsewhere still have to be audited: replace SimpleX artwork, keep
  Google Material icons (Apache 2.0).
- Upstream's fundraising, badge-store and "rate the app" screens promote SimpleX Chat Ltd and must be hidden.
- Keep opening `simplex:` links. That is the interoperable link format, not branding. Verified `https://simplex.chat`
  links cannot open our app automatically, because SimpleX controls that domain; users pick our app or paste the link.

## iOS push notifications

1. The app gives its APNs token to a *notification server*, which watches for new messages and asks Apple to wake the phone.
2. Apple only accepts pushes for a bundle ID from a key belonging to the team that owns it. SimpleX's servers send as
   `chat.simplex.app` / `5NN7GUYB6T`, so **they can never notify a rebranded app**.
3. Our own push needs all of: a paid Apple Developer account, an APNs key, our own `ntf-server` with
   `appName` and `appTeamId` changed in `simplexmq` (`Notifications/Server/Push/APNS.hs`), and a rebuilt iOS core, because
   the notification server list is compiled in (`_defaultNtfServers`, `src/Simplex/Chat/Library/Commands.hs`).
   This is configuration, not cryptography, but it is a core change and is not made without a decision.
4. Without push the app works, but iOS only lets it check for messages occasionally in the background.

## Servers

Message (SMP) and file (XFTP) servers are set per profile through the existing `/_servers` command, so preconfiguring
ours needs no core change. See `SERVER_GUIDE.md`. The addresses contain a password and live in a file git ignores.

## Study features

The core preserves unknown message types in full and every official client displays their `text` field, so structured
data travels without changing the protocol. See `STUDY_PROTOCOL.md`.

## What is ours

| Files | Purpose |
| --- | --- |
| `study/brand.properties` | Name, IDs, iOS team, upstream version, source address |
| `design-tokens.json` | Colours and sizes for both apps |
| `study/scripts/rebrand.mjs` | Rebuilds every translated text and the token files from the upstream version |
| `study/scripts/ios-project.mjs` | Rebuilds the Xcode project, entitlements and Info.plist (run by `rebrand.mjs`) |
| `study/scripts/art.mjs` | Draws every icon, illustration and wallpaper, replacing upstream's proprietary ones |
| `apps/multiplatform/common/src/*/kotlin/chat/simplex/common/study/` | Study code for Android and desktop |
| `apps/ios/Shared/Study/`, `apps/ios/SimpleXChat/StudyModel.swift` | Study code for iOS |
| `study/bot/`, `study/spec/vectors.json` | The bot, and tests shared by all three |

Edits to upstream files are small hooks marked `// STUDY`; `git grep "// STUDY"` lists them. Theme values, colours and
hidden promotional screens change a few more lines in the theme, onboarding and settings files: `git diff <upstream.tag> --stat`
lists everything.

## Taking a new upstream version

1. `git fetch upstream tag vX.Y.Z`, then `git merge vX.Y.Z`.
2. Conflicts:
   - Generated files (`strings.xml`, `*.strings`, `*.xcstrings`, `project.pbxproj`, entitlements, `Info.plist`, images): take
     upstream's version with `git checkout --theirs <file>`; step 3 rebuilds them.
   - Hooks: take upstream's code and put the `// STUDY` lines back.
3. Set `upstream.tag` in `study/brand.properties`. Run `node study/scripts/rebrand.mjs` and `node study/scripts/art.mjs`. They stop
   with an error if upstream changed something they rely on.
4. Look for new promotion of SimpleX: `git diff <old tag> vX.Y.Z -- apps | grep -i simplex`.
5. Set the version and both hashes in `study/scripts/fetch-android-core.sh` and run it.
6. `node study/scripts/check-contrast.mjs`; Gradle `:common:desktopTest :android:assembleFossDebug`; `npm test` and `npm run e2e` in
   `study/bot`; the `study-ios` workflow on GitHub.

Take upstream security releases quickly. Watch them on GitHub: this app never updates itself.
