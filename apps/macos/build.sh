#!/bin/bash
# Builds ZonTV for Macs with Apple silicon and Intel, into dist/: ZonTV.app and ZonTV-<version>.dmg.
#
#   ./build.sh                                          signed for no one (ad hoc), see README.md
#   IDENTITY="Developer ID Application: …" ./build.sh   signed with your certificate
#   IDENTITY=… NOTARY_PROFILE=… ./build.sh              … and notarised by Apple
#
# Needs Xcode 26 or newer. Another bundle id: APP_BUNDLE_ID=com.example.tv ./build.sh
set -euo pipefail
cd "$(dirname "$0")"

identity="${IDENTITY:--}"
work=build/release
dist=dist
rm -rf "$dist" "$work"
mkdir -p "$dist" "$work"

settings=(ONLY_ACTIVE_ARCH=NO "ARCHS=arm64 x86_64" "CODE_SIGN_IDENTITY=$identity")
[ -n "${APP_BUNDLE_ID:-}" ] && settings+=("APP_BUNDLE_ID=$APP_BUNDLE_ID")
# Apple notarises only what carries its own clock's time.
[ "$identity" != "-" ] && settings+=("OTHER_CODE_SIGN_FLAGS=--timestamp")

echo "Building…"
if ! xcodebuild -project ZonTV.xcodeproj -scheme ZonTV -configuration Release -destination "generic/platform=macOS" \
  -derivedDataPath "$work" "${settings[@]}" build > "$work/build.log" 2>&1; then
  grep -E "error:" "$work/build.log" || tail -30 "$work/build.log"
  exit 1
fi
app="$dist/ZonTV.app"
ditto "$work/Build/Products/Release/ZonTV.app" "$app"
codesign --verify --strict --deep "$app"
version=$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$app/Contents/Info.plist")

notarise() {
  xcrun notarytool submit "$1" --keychain-profile "$NOTARY_PROFILE" --wait
}
if [ -n "${NOTARY_PROFILE:-}" ]; then
  # The app gets its ticket before it goes on the disk image, so it opens offline too.
  ditto -c -k --keepParent "$app" "$work/ZonTV.zip"
  notarise "$work/ZonTV.zip"
  xcrun stapler staple "$app"
fi

# The disk image: the app beside a link to Applications.
image="$dist/ZonTV-$version.dmg"
mkdir "$work/image"
ditto "$app" "$work/image/ZonTV.app"
ln -s /Applications "$work/image/Applications"
hdiutil create -quiet -volname ZonTV -srcfolder "$work/image" -fs HFS+ -format UDZO -ov "$image"
if [ "$identity" != "-" ]; then codesign --sign "$identity" --timestamp "$image"; fi
if [ -n "${NOTARY_PROFILE:-}" ]; then
  notarise "$image"
  xcrun stapler staple "$image"
fi

echo "$app ($(lipo -archs "$app/Contents/MacOS/ZonTV"))"
echo "$image ($(du -h "$image" | cut -f1 | tr -d ' '))"
