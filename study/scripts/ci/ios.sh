#!/bin/bash
# Usage: study/scripts/ci/ios.sh tests | compile | ipa
# Runs on macOS, after scripts/ci/ios-sim/prepare-libs.sh, or stub-core.sh for tests and compile. Results go to $RUNNER_TEMP/out.
set -euo pipefail

tmp=${RUNNER_TEMP:-$(mktemp -d)}
out=$tmp/out
mkdir -p "$out"
arch=arm64
[ "$1" = tests ] && arch=$(uname -m) # the simulator runs the Mac's own kind of code
xcode=(
  -project apps/ios/SimpleX.xcodeproj -scheme "SimpleX (iOS)" -derivedDataPath "$tmp/DerivedData"
  -onlyUsePackageVersionsFromResolvedFile -skipPackagePluginValidation -skipMacroValidation
  ARCHS=$arch DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= CODE_SIGN_STYLE=Manual
  "STUDY_SMP_SERVERS=${STUDY_SMP_SERVERS:-}" "STUDY_XFTP_SERVERS=${STUDY_XFTP_SERVERS:-}"
)

# shows compiler errors on the run's page
build() {
  xcodebuild "$@" 2>&1 | tee "$tmp/build.log" | grep -E "(error|failed|passed|Test Suite|Executed|\*\*)" || true
  if ! grep -qE "\*\* (BUILD|TEST) SUCCEEDED \*\*" "$tmp/build.log"; then
    grep -E "error:" "$tmp/build.log" | sort -u | head -10 | sed "s|$PWD/||; s/^/::error::/" || true
    cp "$tmp/build.log" "$out/"
    return 1
  fi
}

case "$1" in
  tests)
    runtime=$(xcrun simctl list runtimes ios -j | python3 -c 'import json,sys; print([r["identifier"] for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"]][-1])')
    sim=$(xcrun simctl create study com.apple.CoreSimulator.SimDeviceType.iPhone-17 "$runtime")
    xcrun simctl bootstatus "$sim" -b
    build test "${xcode[@]}" -configuration Debug -destination "id=$sim" -only-testing:"SimpleX Snapshots/StudyTests" \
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
  compile)
    build build "${xcode[@]}" -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO
    ;;
  ipa)
    build build "${xcode[@]}" -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO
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
  *) echo "tests, compile or ipa"; exit 2 ;;
esac
