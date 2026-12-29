#!/bin/bash
# Usage: study/scripts/ci/ios.sh tests | ipa
# Runs on macOS, after scripts/ci/ios-sim/prepare-libs.sh. Results go to $RUNNER_TEMP/out.
set -euo pipefail

tmp=${RUNNER_TEMP:-$(mktemp -d)}
out=$tmp/out
mkdir -p "$out"
xcode=(
  -project apps/ios/SimpleX.xcodeproj -scheme "SimpleX (iOS)" -derivedDataPath "$tmp/DerivedData"
  -onlyUsePackageVersionsFromResolvedFile -skipPackagePluginValidation -skipMacroValidation
  ARCHS=arm64 DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= CODE_SIGN_STYLE=Manual
  "STUDY_SMP_SERVERS=${STUDY_SMP_SERVERS:-}" "STUDY_XFTP_SERVERS=${STUDY_XFTP_SERVERS:-}"
)

case "$1" in
  tests)
    runtime=$(xcrun simctl list runtimes ios -j | python3 -c 'import json,sys; print([r["identifier"] for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"]][-1])')
    sim=$(xcrun simctl create study com.apple.CoreSimulator.SimDeviceType.iPhone-17 "$runtime")
    xcrun simctl bootstatus "$sim" -b
    xcodebuild test "${xcode[@]}" -configuration Debug -destination "id=$sim" -only-testing:"SimpleX Snapshots/StudyTests" \
      -resultBundlePath "$out/tests.xcresult" CODE_SIGN_IDENTITY=-
    app=$tmp/DerivedData/Build/Products/Debug-iphonesimulator/SimpleX.app
    id=$(/usr/libexec/PlistBuddy -c "Print CFBundleIdentifier" "$app/Info.plist")
    xcrun simctl install "$sim" "$app"
    xcrun simctl launch "$sim" "$id"
    sleep 15
    xcrun simctl io "$sim" screenshot "$out/first-screen.png"
    xcrun simctl ui "$sim" appearance dark
    sleep 3
    xcrun simctl io "$sim" screenshot "$out/first-screen-dark.png"
    ;;
  ipa)
    xcodebuild build -quiet "${xcode[@]}" -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO
    app=$tmp/DerivedData/Build/Products/Release-iphoneos/SimpleX.app
    # the rights each part asks for: a signing tool reads them from the binary's own (empty) signature
    codesign -s - --force --entitlements "apps/ios/SimpleX NSE/SimpleX NSE.entitlements" "$app/PlugIns/SimpleX NSE.appex"
    codesign -s - --force --entitlements "apps/ios/SimpleX SE/SimpleX SE.entitlements" "$app/PlugIns/SimpleX SE.appex"
    codesign -s - --force --entitlements "apps/ios/SimpleX (iOS).entitlements" "$app"
    mkdir -p "$tmp/ipa/Payload"
    cp -R "$app" "$tmp/ipa/Payload/"
    (cd "$tmp/ipa" && zip -qry "$out/app-unsigned.ipa" Payload)
    ls -la "$out"
    ;;
  *) echo "tests or ipa"; exit 2 ;;
esac
