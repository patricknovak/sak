#!/usr/bin/env bash
# The game night card as pictures, at every size it is shown outside the app (docs/DEVELOPMENT.md §9.171): on an Apple
# Watch, on a car's screen, on the Lock Screen, and in the small circles of the Dynamic Island. For a look at a change
# to ios/App/Widgets/NightLiveActivity.swift without a watch, a car or a game night. The league in them is made up.
#
#   scripts/ios-card.sh [folder]     on a Mac with Xcode 27 and a simulator that is running (iOS 27)
#   SIM=<its id> scripts/ios-card.sh   where more than one is
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p "${1:-/tmp/card}"
out="$(cd "${1:-/tmp/card}" && pwd)"
work="$(mktemp -d)"
trap 'rm -r "$work"' EXIT
# one file, so what is private to the card's own can be drawn
cat ios/App/Shared/NightActivity.swift ios/App/Widgets/NightLiveActivity.swift scripts/ios-card.swift > "$work/card.swift"
xcrun -sdk iphonesimulator swiftc -parse-as-library -swift-version 5 -target "$(uname -m)-apple-ios27.0-simulator" "$work/card.swift" -o "$work/card"
xcrun simctl spawn "${SIM:-booted}" "$work/card" "$out"
echo "in $out"
