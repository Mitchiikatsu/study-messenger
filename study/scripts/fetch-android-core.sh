#!/bin/bash
# Puts the unmodified SimpleX core libraries where the Android build expects them, from the official APKs of the
# upstream version this fork is based on. When merging a new upstream version, update the version and both hashes
# (GitHub shows them on the release page).
set -euo pipefail

version=v7.1.10
root="$(cd "$(dirname "$0")/../.." && pwd)"
cache="${STUDY_CORE_CACHE:-$root/../upstream-binaries/$version}"
libs="$root/apps/multiplatform/common/src/commonMain/cpp/android/libs"
mkdir -p "$cache"

fetch() { # abi, apk, sha256
  local apk="$cache/$2"
  [ -f "$apk" ] || curl --proto '=https' --tlsv1.2 -sSfL -o "$apk" \
    "https://github.com/simplex-chat/simplex-chat/releases/download/$version/$2"
  echo "$3  $apk" | sha256sum -c -
  mkdir -p "$libs/$1"
  unzip -oqj "$apk" "lib/$1/libsimplex.so" "lib/$1/libsupport.so" -d "$libs/$1"
}

fetch arm64-v8a simplex-aarch64.apk 8240ff68c2ee53fc87d198150000875d2b5167af8fa830ea3283de0fa1ccac62
fetch armeabi-v7a simplex-armv7a.apk 9ec054f5ac87a1f43f349322e69f62d9db93a289ee95c6fcd34ca9aaaba91c3a
ls -l "$libs"/*
