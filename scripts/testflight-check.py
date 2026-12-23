#!/usr/bin/env python3
"""Checks Super Pools's iPhone build before it can go to TestFlight (.github/workflows/testflight.yml).

  testflight-check.py before settings.json   the project, from `xcodebuild -alltargets -showBuildSettings -json`
  testflight-check.py archive App.xcarchive  what was built
  testflight-check.py signed folder          the signed .ipa in that folder, opened up (needs a Mac)

VERSION and BUILD in the environment say what the build must be called. Every problem is one plain line, and any
problem ends the run before something is sent. It reads files only and never sees the App Store Connect key.
"""
import json
import os
import plistlib
import re
import subprocess
import sys
import tempfile
from pathlib import Path

TEAM = "GZ9G6943WH"
GROUP = {"com.apple.security.application-groups": ["group.com.superpoolsai.app"]}
# Everything that must be in the app, and what each part must be signed for. A new extension is added here too.
BUNDLES = {
    "com.superpoolsai.app": {
        **GROUP,
        "aps-environment": "production",
        "com.apple.developer.associated-domains": ["applinks:app.superpoolsai.com", "webcredentials:app.superpoolsai.com"],
        "com.apple.developer.applesignin": ["Default"],
        "com.apple.developer.usernotifications.time-sensitive": True,
    },
    "com.superpoolsai.app.widgets": GROUP,
    "com.superpoolsai.app.share": GROUP,
}


def pages(folder, config):
    """The site as the app carries it: whole, talking to the live project, with no films and no developer's address."""
    if not need((folder / "index.html").is_file(), f"The app's pages are missing ({folder})"):
        return
    code = "".join(f.read_text(errors="ignore") for f in folder.rglob("*.js"))
    settings = dict(re.findall(r"^(VITE_\w+)=(\S+)", Path(".env").read_text() + "\n" + Path(".env.production").read_text(), re.M))
    for name in ("VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "VITE_SENTRY_DSN"):
        need(settings.get(name) and settings[name] in code, f"{name} from .env or .env.production is not in the app's pages")
    films = [f.name for f in folder.rglob("*") if f.suffix.lower() in (".mp4", ".mov", ".webm")]
    need(not films, f"Films belong on the website, not in the app: {', '.join(films)}")
    if need(config.is_file(), f"Capacitor's settings are missing ({config})"):
        set_to = json.loads(config.read_text())
        need(set_to.get("appId") == "com.superpoolsai.app", f"Capacitor's appId is {set_to.get('appId')}")
        need("url" not in set_to.get("server", {}), "The app would load its pages from a developer's address (server.url)")
        need(not set_to.get("ios", {}).get("webContentsDebuggingEnabled"), "The app's pages could be opened with a debugger")


def before_extra(targets):
    pages(Path("ios/App/App/public"), Path("ios/App/App/capacitor.config.json"))


def contents_extra(app, info, program):
    pages(app / "public", app / "capacitor.config.json")


problems = []


def need(ok, message):
    if not ok:
        problems.append(message)
    return ok


def same_name(what, version, build):
    need(version == os.environ["VERSION"], f"{what} has version {version}, not {os.environ['VERSION']}")
    need(build == os.environ["BUILD"], f"{what} has build number {build}, not {os.environ['BUILD']}")


def holds(what, have, want):
    """The entitlements (what Apple lets the app do) that must be there, with the values that matter."""
    for key, value in want.items():
        got = have.get(key)
        if isinstance(value, list):
            need(isinstance(got, list) and set(value) <= set(got), f"{what} is missing {key}: {', '.join(value)}")
        else:
            need(got == value, f"{what} has {key} = {got}, not {value}")


def before(settings):
    targets = {}
    for row in json.loads(Path(settings).read_text()):
        found = row["buildSettings"]
        targets[found.get("PRODUCT_BUNDLE_IDENTIFIER")] = found
    for bundle, wanted in BUNDLES.items():
        found = targets.get(bundle)
        if not need(found, f"No part of the project is called {bundle}"):
            continue
        same_name(bundle, found.get("MARKETING_VERSION"), found.get("CURRENT_PROJECT_VERSION"))
        need(found.get("DEVELOPMENT_TEAM") == TEAM, f"{bundle} belongs to team {found.get('DEVELOPMENT_TEAM')}, not {TEAM}")
        path = found.get("CODE_SIGN_ENTITLEMENTS")
        if need(path, f"{bundle} has no entitlements file"):
            text = json.dumps(plistlib.loads(Path(found.get("SRCROOT", "."), path).read_bytes()))
            have = json.loads(text.replace("$(TeamIdentifierPrefix)", TEAM + ".").replace("$(CFBundleIdentifier)", bundle))
            # Apple's App Store signing turns "development" into "production"; `signed` checks that it did.
            if "aps-environment" in wanted and need("aps-environment" in have, f"{bundle} ({path}) has no aps-environment, so notifications would not arrive"):
                have["aps-environment"] = "production"
            holds(f"{bundle} ({path})", have, wanted)
    before_extra(targets)


def bundles_in(app):
    """The app and every extension or watch app inside it, by bundle id."""
    found = {}
    for place in [app, *app.glob("PlugIns/*.appex"), *app.glob("Extensions/*.appex"), *app.glob("Watch/*.app"), *app.glob("Watch/*.app/PlugIns/*.appex")]:
        info = plistlib.loads((place / "Info.plist").read_bytes())
        found[info["CFBundleIdentifier"]] = (place, info)
    return found


def contents(app):
    found = bundles_in(app)
    need(set(found) == set(BUNDLES), f"The build holds {sorted(found)}, not {sorted(BUNDLES)}")
    for bundle, (place, info) in found.items():
        same_name(bundle, info.get("CFBundleShortVersionString"), info.get("CFBundleVersion"))
        need((place / "PrivacyInfo.xcprivacy").is_file(), f"{bundle} has no privacy file (PrivacyInfo.xcprivacy)")
        need(info.get("DTPlatformName") == "iphoneos", f"{bundle} was not built for a real iPhone")
        # A beta Xcode's own number ends in a small letter, such as 27A5194q. Apple refuses builds from one.
        need(not re.search(r"[a-z]$", info.get("DTXcodeBuild", "")), f"{bundle} was built with a beta Xcode ({info.get('DTXcodeBuild')})")
    info = plistlib.loads((app / "Info.plist").read_bytes())
    need(info.get("ITSAppUsesNonExemptEncryption") is False, "The app does not answer Apple's encryption question (ITSAppUsesNonExemptEncryption)")
    need(not list(app.rglob("*.storekit")), "The pretend App Store for testing (.storekit) is inside the app")
    contents_extra(app, info, (app / info["CFBundleExecutable"]).read_bytes())
    return found


def only(folder, pattern):
    found = list(Path(folder).glob(pattern))
    if len(found) != 1:
        sys.exit(f"::error::Expected one {pattern} in {folder} and found {len(found)}")
    return found[0]


def archive(path):
    contents(only(path, "Products/Applications/*.app"))
    names = [d.name for d in Path(path, "dSYMs").glob("*.dSYM")]
    need(len(names) >= len(BUNDLES), f"Crash reports would be unreadable: only {names} have symbols")


def signed(folder):
    with tempfile.TemporaryDirectory() as temp:
        # ditto keeps the file permissions and links that a signature covers.
        subprocess.run(["ditto", "-x", "-k", str(only(folder, "*.ipa")), temp], check=True)
        for bundle, (place, _) in contents(only(temp, "Payload/*.app")).items():
            check = subprocess.run(["codesign", "--verify", "--strict", "--deep", str(place)], capture_output=True, text=True)
            if not need(check.returncode == 0, f"{bundle} is not signed properly: {check.stderr.strip()}"):
                continue
            out = subprocess.run(["codesign", "-d", "--entitlements", "-", "--xml", str(place)], capture_output=True).stdout
            have = plistlib.loads(out) if out.strip() else {}
            need(have.get("application-identifier") == f"{TEAM}.{bundle}", f"{bundle} is signed as {have.get('application-identifier')}")
            need(not have.get("get-task-allow"), f"{bundle} is signed for testing on a cable, not for the App Store")
            holds(bundle, have, BUNDLES.get(bundle, {}))
            profile = place / "embedded.mobileprovision"
            if need(profile.is_file(), f"{bundle} has no provisioning profile"):
                need(b"<key>ProvisionedDevices</key>" not in profile.read_bytes(), f"{bundle} has a profile for chosen phones only, not for the App Store")


def main():
    modes = {"before": before, "archive": archive, "signed": signed}
    if len(sys.argv) != 3 or sys.argv[1] not in modes:
        sys.exit(__doc__)
    modes[sys.argv[1]](sys.argv[2])
    for line in problems:
        print(f"::error::{line}")
    if problems:
        sys.exit(1)
    print(f"{sys.argv[1]}: {os.environ['VERSION']} ({os.environ['BUILD']}) is as it should be: {', '.join(BUNDLES)}")


if __name__ == "__main__":
    main()
