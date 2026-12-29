# Android: sign, install, update

## Before the first release

1. Set the final `app.name` and `app.id` in `study/brand.properties`, then run `node study/scripts/rebrand.mjs`.
   After friends install, `app.id` can never change: Android would treat it as a different app, without their chats.
2. Make your signing key. The script asks for a password and saves the key outside the repository:

   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\dev\study-messenger\study\scripts\make-keystore.ps1
   ```

3. Back up the key file and its password in two places. Without them, nobody can update.

## Every release

1. Raise `android.version_code` by at least 1 in `apps/multiplatform/gradle.properties`.
2. Build and sign:

   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\dev\study-messenger\study\scripts\release-android.ps1
   ```

The result is in `study-messenger-release` in your user folder. Send `arm64-v8a` to phones from about 2017 on, and
`armeabi-v7a` to older 32-bit ones. The script also prints each file's SHA-256, so friends can check what they received.

## Installing (friends)

1. Open the APK on the phone. Android asks to allow installs from the app you opened it with: allow it, then go back.
2. Play Protect may warn that it does not know the developer. That is expected for an app outside the store.
3. After installing, turn that permission off again.

## Updating (friends)

Open the new APK over the old app. Chats stay. **Never uninstall to update**: that deletes all chats. If Android says
"App not installed", the APK was signed with a different key or is the wrong type for the phone.
Export the database (Settings > Database) before a big update.

Building the core libraries into the app: run `study/scripts/fetch-android-core.sh` once per upstream version.
