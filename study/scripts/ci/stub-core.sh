#!/bin/bash
# Usage: study/scripts/ci/stub-core.sh
# Puts a stand-in for the chat core into apps/ios/Libraries: every function answers "{}". It lets a Mac compile the app
# and run the study tests in minutes without building the core. Such an app cannot open a database or send anything,
# so nothing made with it is ever published or installed on a phone.
set -euo pipefail

tmp=$(mktemp -d)
{
  printf '#include <string.h>\ntypedef void* chat_ctrl;\n'
  sed -nE 's/^extern char \*(chat_[a-z_]+\(.*\));$/char *\1 { return strdup("{}"); }/p; s/^extern int (chat_[a-z_]+\(.*\));$/int \1 { return 0; }/p' apps/ios/SimpleXChat/SimpleX.h
  printf 'void hs_init(int argc, char **argv[]) {}\nvoid hs_init_with_rtsopts(int *argc, char **argv[]) {}\n'
} > "$tmp/core.c"
cat "$tmp/core.c"
libs=$(grep -hoE 'libHSsimplex-chat-[^ "/]+\.a' apps/ios/SimpleX.xcodeproj/project.pbxproj | sort -u)
make() { # <folder> <sdk> <target>
  local dir=apps/ios/Libraries/$1 lib name
  mkdir -p "$dir"
  xcrun --sdk "$2" clang -target "$3" -c "$tmp/core.c" -o "$tmp/core.o"
  for lib in $libs libffi.a libgmp.a libgmpxx.a; do
    name=$(echo "$lib" | tr -c 'a-zA-Z0-9\n' _)
    echo "int study_stub_$name;" > "$tmp/$name.c"
    xcrun --sdk "$2" clang -target "$3" -c "$tmp/$name.c" -o "$tmp/$name.o"
    case "$lib" in
      *-ghc*) xcrun libtool -static -o "$dir/$lib" "$tmp/$name.o" "$tmp/core.o" ;;
      *) xcrun libtool -static -o "$dir/$lib" "$tmp/$name.o" ;;
    esac
  done
}
make ios iphoneos arm64-apple-ios15.0
make sim iphonesimulator "$(uname -m)-apple-ios15.0-simulator"
ls -l apps/ios/Libraries/*
