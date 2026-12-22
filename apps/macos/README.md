# ZonTV for the Mac

A small native app around your own ZonTV server: it asks for the server's address once, then shows
the web app's desktop layout in a window of its own. Every release of the website is in the app at
once; the app itself changes only with its window, menus or icon. macOS 14 or newer, Apple silicon
and Intel. Swift with AppKit, SwiftUI and WebKit; no other packages.

## Build it

Needs Xcode 26 or newer, with its licence accepted.

```bash
./build.sh        # dist/ZonTV.app and dist/ZonTV-<version>.dmg, for both kinds of Mac
```

Or open `ZonTV.xcodeproj` in Xcode, choose the scheme **ZonTV** and **My Mac**, and press Run.

The bundle id is one line in `Config/App.xcconfig`: ZonTV's own, `sh.zon.tv`. Put one of your own
there before you give a build of yours to anyone: macOS keeps the app's
settings and sign-ins under it, so changing it later signs everybody out.

## Give it to others

`./build.sh` alone signs the app for nobody ("ad hoc"). It runs on the Mac that built it. On a Mac
that downloaded it, macOS says that Apple could not verify "ZonTV" is free of malware and offers
only to throw it away. To open it all the same:

1. Drag ZonTV from the disk image to Applications, open it once and press **Done** in the warning.
2. Open **System Settings → Privacy & Security**, scroll down to the line about ZonTV and press
   **Open Anyway**, then confirm with the Mac's password. This is needed once per version.

For an app that simply opens, Apple has to know who made it, which needs the paid Apple Developer
Program:

1. In Xcode, **Settings → Accounts**, add the account; under **Manage Certificates** make a
   **Developer ID Application** certificate.
2. Store a notary password once, an app-specific one made at account.apple.com. It goes into the
   keychain, and the script only names it:

   ```bash
   xcrun notarytool store-credentials zontv --apple-id <Apple account> --team-id <team id>
   ```

3. Build, sign and have Apple check it (a few minutes):

   ```bash
   IDENTITY="Developer ID Application: <name> (<team id>)" NOTARY_PROFILE=zontv ./build.sh
   ```

Steps for the paid account are written from Apple's documentation; nobody has run them here yet.

## What it does

- **Address.** Typed as people write it (`tv.example.com`, `192.168.1.20:3019`, a pasted page). It
  is taken only once ZonTV answers there. Change it in **Settings** (Cmd+,).
- **Plain http only at home.** `NSAllowsLocalNetworking` covers private addresses, single words and
  `.local`; `Config/Info.plist` adds Tailscale's addresses and the home names (`.lan`, `.home`,
  `.home.arpa`, `.internal`, `.fritz.box`, `.ts.net`). Anything else needs https. The same list is
  in `ServerAddress.isHome`: change both together.
- **The window.** The page reaches under the title bar. The app sets `--window-controls` on the
  page, the room its buttons need, and the web app keeps its logo and back arrows clear of them
  (`apps/web/src/index.css`): a server older than that has its logo beneath the buttons. An empty
  spot along the top drags the window. The buttons fade with the player's controls.
- **Links** to other sites open in the browser, downloads go to Downloads, and a page whose process
  dies is loaded again (at most three times a minute).
- **Local network.** macOS asks once whether ZonTV may use it. Refused, a server at home can't be
  reached; the app says where to allow it.

## Playback

What the web view plays, measured in the app on an M1 Pro with macOS 27.2 and generated files:

| | |
| --- | --- |
| HEVC (hvc1) and HEVC HDR10 in MP4, H.264 | plays |
| HEVC marked hev1 in MP4 | fails: the device profile asks the server to repackage it |
| AAC 5.1, AC3, EAC3 | plays, in MP4 and in HLS |
| HLS with fMP4 segments | plays natively, HEVC HDR10 with EAC3 or AC3 included |
| Dolby Vision profiles 5 and 8 | the web view says "probably"; no such file was tried |
| MKV, DTS | no: repackaged or converted by the server |
| AV1 | no on this Mac (newer chips decode it) |

`apps/web/src/lib/deviceProfile.ts` tells the server so. Playback starts by itself, with sound.
WebKit itself keeps the Mac awake while a film plays, the display too while the window is in view,
and passes the page's media session to Now Playing and the media keys: the app adds nothing there.

## Tests

```bash
xcodebuild -project ZonTV.xcodeproj -scheme ZonTV test       # addresses; no window, no network
```

With a ZonTV server at hand (the sign-in page is enough), the app itself. It opens windows:

```bash
TEST_RUNNER_ZONTV_SERVER=http://127.0.0.1:3019 \
  xcodebuild -project ZonTV.xcodeproj -scheme "ZonTV with a server" test
```

## Layout

| | |
| --- | --- |
| `Shared/ServerAddress.swift` | Addresses, and asking whether ZonTV is there. Foundation only and without words, for another shell (an iPhone's) to share |
| `ZonTV/MainWindowController.swift` | The window and its buttons |
| `ZonTV/PageViewController.swift` | The page: loading, failures, links, downloads, dialogs |
| `ZonTV/PageScript.swift` | What the page and the window tell each other |
| `ZonTV/WelcomeView.swift`, `ServerForm.swift`, `SettingsWindowController.swift`, `CoverView.swift` | The native screens |
| `ZonTV/Localizable.xcstrings` | German; English is in the code |
| `scripts/icon.swift` | Draws the app icon from the mark |

The typefaces in `ZonTV/Fonts` are [Licht](https://zon.sh/licht), under the SIL Open Font License.
