#!/usr/bin/env bash
# The iPhone and iPad build, from a Mac, in one command (docs/DEVELOPMENT.md §9.128).
#
#   scripts/ios-release.sh check     ask Apple whether the key works, has Super Pools, and whether this build went up
#   scripts/ios-release.sh           build and sign the app, and stop: an .ipa on this Mac, nothing sent anywhere
#   scripts/ios-release.sh upload    the same, then send it to TestFlight. Only when Patrick asks for a build.
#
# It signs and uploads with the App Store Connect API key, so a build no longer waits on an Apple ID being signed in
# to Xcode on this Mac. The key stays on the Mac: ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_PATH name it
# (scripts/asc-key.mjs), set in the shell or in ~/.appstoreconnect/asc.env (ASC_ENV_FILE names another file), and
# nothing here prints it.
#
# The version and the build number are the project's own, written from app-version.json (npm run app:bump after a
# build has gone up, §9.126). They are never passed on the xcodebuild line, and Xcode is told not to renumber.
set -euo pipefail
cd "$(dirname "$0")/.."

mode="${1:-archive}"
case "$mode" in
  check|archive|upload) ;;
  *) echo "usage: scripts/ios-release.sh [check|archive|upload]" >&2; exit 64 ;;
esac

# The key's three names, from the shell or from a small file on this Mac, kept outside every repo so each app that
# builds here reads the same one. Only those three lines are taken from it; nothing in it is run.
env_file="${ASC_ENV_FILE:-$HOME/.appstoreconnect/asc.env}"
if [ -z "${ASC_KEY_ID:-}" ] && [ -r "$env_file" ]; then
  while IFS='=' read -r name value; do
    case "$name" in
      ASC_KEY_ID|ASC_ISSUER_ID|ASC_KEY_PATH) value="${value%\"}"; export "$name=${value#\"}" ;;
    esac
  done < "$env_file"
fi

# This Mac's default Xcode may be a beta and its default Node an older one: a store build uses the release Xcode
# and the Node the app is built with (24).
if [ -z "${DEVELOPER_DIR:-}" ] && [ -d /Applications/Xcode.app/Contents/Developer ]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi
if [ "$(node -p 'Number(process.versions.node.split(".")[0]) >= 24')" != true ]; then
  echo "ios-release: this needs Node 24 (nvm use 24), and found $(node --version)" >&2; exit 69
fi

# What this build will be called, read before anything is built.
read -r version build < <(node -e "const v=require('./app-version.json');console.log(v.version, v.build)")

# Is the key this team's, and has this number gone up? Asked before twenty minutes of building, not after.
node scripts/asc-key.mjs check
[ "$mode" = check ] && exit 0

if [ "$mode" = upload ]; then
  # What goes to Apple is what the repo says: a tree with loose changes builds something nobody can name later.
  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "ios-release: there are uncommitted changes here, so nothing was built for upload" >&2; exit 65
  fi
  node scripts/asc-key.mjs unsent
fi

npm ci
npm run app:sync
# the sync writes the app's pages afresh, so the made-up world of a look in the simulator (scripts/app-demo.mjs) is gone
if [ -e ios/App/App/public/made-up.js ]; then echo "ios-release: the made-up world is still in the app's pages" >&2; exit 70; fi

out="ios/App/output"
rm -rf "$out"
mkdir -p "$out"

# -allowProvisioningUpdates with the key lets Apple's cloud signing make the profiles and use the team's
# distribution certificate, for the app and its two extensions, with nobody signed in.
key=(-allowProvisioningUpdates
     -authenticationKeyPath "$ASC_KEY_PATH"
     -authenticationKeyID "$ASC_KEY_ID"
     -authenticationKeyIssuerID "$ASC_ISSUER_ID")

xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$out/App.xcarchive" \
  "${key[@]}" archive

destination=export
[ "$mode" = upload ] && destination=upload
cat > "$out/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>destination</key>
  <string>$destination</string>
  <key>teamID</key>
  <string>GZ9G6943WH</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>manageAppVersionAndBuildNumber</key>
  <false/>
  <key>uploadSymbols</key>
  <true/>
</dict>
</plist>
PLIST

xcodebuild -exportArchive -archivePath "$out/App.xcarchive" \
  -exportOptionsPlist "$out/ExportOptions.plist" -exportPath "$out/export" \
  "${key[@]}"

if [ "$mode" = upload ]; then
  echo "Sent $version ($build) to App Store Connect. The next pull request carries npm run app:bump."
else
  echo "Built and signed $version ($build) with the key: $out/export. Nothing was uploaded."
fi
