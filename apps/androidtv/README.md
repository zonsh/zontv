# ZonTV on Fire TV, Android TV and Google TV

A small native app (Kotlin, one library) that opens your own ZonTV server in the system's web view, in ZonTV's TV layout
(`apps/web/src/tv`). Every release of the web app reaches the TV at once; this app only changes if the shell does.

On the first start it asks for the server's address, asks that server for ZonTV's page, and keeps the address only if the
answer is ZonTV. There is no built-in address. Change it later in Settings → Server address, or in the app's own menu: the
Menu button, or Back held down.

- `192.168.0.10:3019` or `nas:3019`: at home, plain http is tried first, then https.
- `tv.example.com`: on the internet only https is tried. To use plain http there, type `http://` yourself.
- Only the origin counts: a pasted page's path is dropped, a name and password in the address are refused.
- A wrong address says what is wrong: no such device, nothing answers, too slow, no trusted certificate, an error number,
  Jellyfin itself instead of ZonTV, or some other site. Nothing is kept then.

## Which devices

Fire TV with Fire OS 6, 7, 8 and 14, and Android TV and Google TV from Android 7.1. Fire OS 5 is too old, and **Vega OS (Stick 4K
Select, and every stick of 2026) runs no Android apps**: those take [the Vega app](../vega/README.md). The devices one by one, and
what was tried on them: [docs/devices.md](../../docs/devices.md).

**The web view.** ZonTV's web app runs in Chromium 85 and newer (before 120 in [a build of its own](../../docs/devices.md#older-engines), which the page picks by itself). Fire OS brings its own web view with system updates: 118 on
Fire OS 6, 138 on Fire OS 7 and about 150 on Fire OS 8 where the device is up to date. The app looks at the version when it starts,
and on an older one says so and lets you try anyway. To see it on a device: `adb shell dumpsys webviewupdate`.

**Picture and sound.** The page asks the web view what it plays (`canPlayType`, `MediaSource.isTypeSupported`), and the server
converts the rest; converted streams come as HLS through hls.js and Media Source Extensions. Amazon's tables list HEVC Main 10
in hardware on the Fire OS 6 to 8 sticks and AV1 on the newest ones. The HD sticks (Lite, 3rd Gen, HD 2024) decode at most
1080p, which the web view can't tell the page: the app asks the device and says so (`Decoders.kt`, `hd=1`), and the server makes 4K smaller.

## Build

Needs a JDK 17 or newer (21 was used) and the Android SDK with `platforms;android-36` and `build-tools;36.1.0`. Android Studio
brings both. Without it, unpack Google's command-line tools into `<sdk>/cmdline-tools/latest` and:

```sh
export ANDROID_HOME=<sdk> JAVA_HOME=<jdk>
$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.1.0"
./gradlew testDebugUnitTest lintDebug assembleDebug   # app/build/outputs/apk/debug/app-debug.apk
```

The debug APK lets `chrome://inspect` look into the page; a release build doesn't.

## Install on a Fire TV

Turn on developer options: Settings → My Fire TV → About, press OK seven times on the device's name. Then, under Settings →
My Fire TV → Developer options, turn on what the way you choose needs.

With adb, from a computer in the same network (turn on ADB debugging):

```sh
adb connect <Fire TV's IP address>:5555      # allow the computer on the TV
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

With Downloader, without a computer: install the app "Downloader" from the Appstore, allow it under "Install unknown apps" (older ones:
"Apps from Unknown Sources"), and
enter the address the APK can be downloaded from. The APK has to be put on a web server you can reach first.

On Android TV and Google TV the developer options open the same way, with seven presses on the build number.

## Sign a release

Make a key once, outside the repository, and keep a copy somewhere safe: an update must be signed with the same key, or it
doesn't install over the old app.

```sh
keytool -genkeypair -v -keystore ~/zontv-release.jks -alias zontv -keyalg RSA -keysize 4096 -validity 10000
```

Name it in `keystore.properties` in this folder (git ignores it, and `*.jks`):

```properties
storeFile=/absolute/path/to/zontv-release.jks
storePassword=…
keyAlias=zontv
keyPassword=…
```

or in `ZONTV_STORE_FILE`, `ZONTV_STORE_PASSWORD`, `ZONTV_KEY_ALIAS` and `ZONTV_KEY_PASSWORD`. Then `./gradlew assembleRelease`.
Without a key it builds `app-release-unsigned.apk`, which no device installs. Raise `versionCode` in `app/build.gradle.kts` for
every release.

A build of your own that you give to others needs an `appId` of its own, one line there. Changing it later makes a new app
that doesn't update the old.

## How it works

- `ServerAddress.kt` reads what was typed; `ServerCheck.kt` asks the server. Both are plain Kotlin with tests.
- `ZonTvPage.kt` is the web view: one origin in its main frame, no files, no mixed content, `?tv=1&app=android` on the address.
- `MainActivity.kt` is the remote, the screens over the page, and what happens in the background or after a crash.
- The page has one word for the app at a time (`apps/web/src/tv/androidApp.ts`): `leave`, `address`, `playing` (the screen stays
  on), `idle`. The object for it, `zontvApp`, exists only on pages of the configured origin (`WebMessageListener`), not in a
  trailer's frame.
- Arrows, OK and the media keys reach the page by themselves. Back doesn't, in any Android web view: the app sends it on as the
  key `GoBack`. If the page doesn't take it, or hangs, the app's own menu opens.

## Known limits

- The 2018 Stick 4K decodes H.264 only up to 1080p, but HEVC up to 4K. It counts as a 4K device, so a 4K file in H.264, which is
  rare, may stutter or fail there.
- On Fire OS a web page shows nothing of a video that has round corners, or an animation that stays on it
  ([measured on a Stick 4K Plus](https://github.com/simpleciki/firetv-webview-probe)); no emulator shows this. ZonTV's player has
  neither, and in the app its preview clips aren't masked either (`apps/web/src/tv/Billboard.tsx`).
- Watching together goes on in the background, silently, as it does in a browser: the party isn't left.
- A server whose certificate the TV doesn't trust can't be opened over https. The app offers no way around it.
