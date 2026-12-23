# ZonTV on Fire TVs with Vega OS

Newer Fire TV sticks (Stick 4K Select, Stick HD of 2026, Stick 4K 3rd Gen) run Amazon's Vega OS, which has no Android apps. This is
their app: a small React Native one around Vega's web view, which opens your own ZonTV server in ZonTV's TV layout. It does what
[the Android app](../androidtv/README.md) does, with the same rules for addresses (one list of cases, `addresses.txt` over there,
is read by both apps' tests).

> **Built, and started in Amazon's simulator; not on a real stick yet.** What was seen there, and what wasn't, is at the end.

## What you need

- **Amazon's SDK.** It and its npm packages come under the
  [Program Materials License Agreement](https://developer.amazon.com/support/legal/pml), which whoever downloads them accepts. No account.
- **A Mac with Apple silicon, to try the app.** The SDK also runs on Ubuntu and builds the app there, but the simulator it brings for
  Ubuntu has no web view, and refuses to install it.
- **For a real stick**: an Amazon developer account (free). Turn on
  [Developer Mode](https://developer.amazon.com/docs/vega/2.0/developer-mode) on the stick, and sign in with `vega devmode login`. The
  simulator needs neither.
- **For others to install it**: Amazon's Appstore, with that account. Amazon documents no way to install a package without Developer Mode.

Amazon's installer writes to your shell's settings and to `~/vega`, and sends usage data unless told not to. With a home of its own it
leaves yours alone (about 7 GB, no administrator rights):

```sh
export HOME=/path/to/a/new/folder
mkdir -p $HOME/vega/telemetry && echo '{"optIn": false}' > $HOME/vega/telemetry/config.json
curl -fsSL https://sdk-installer.vega.labcollab.net/get_vvm.sh -o get_vvm.sh     # read it first
NONINTERACTIVE=true bash get_vvm.sh
. $HOME/vega/env
```

## Build and run

```sh
cd apps/vega
npm install                 # not pnpm: this folder is no part of the workspace
npm test                    # the address rules, the server check, what passes between page and app
npm run typecheck
npm run build:release       # build/armv7-release/ for a stick, build/aarch64-release/ for the simulator on a Mac

vega virtual-device start --timeout 170          # the simulator; not for a stick
vega device install-app --packagePath build/aarch64-release/zontv-vega_aarch64.vpkg
vega device launch-app --appName sh.zon.tv.vega.main
```

In the simulator the arrows, Enter, Esc (Back), F1 (Home), F2 (Menu) and F3 to F5 (rewind, play, fast forward) are the remote. From a
shell: `$(vega which vda) shell inputd-cli button_press KEY_DOWN`. A server on the same Mac is at `10.0.2.2`. The simulator takes three
cores and a few gigabytes of memory.

If a version doesn't fit the SDK you got: `vega project install --fix`.

## What Vega's web view does, and what the app makes of it

From Amazon's [web view guide](https://developer.amazon.com/docs/vega/2.0/develop-your-app-with-webview) and
[reference](https://developer.amazon.com/docs/vega-api/2.0/webview-component-reference), read in December 2026:

- **Engine**: Chromium 144 (web view 4, React Native 0.83). Seen: the simulator says 144.0.7559.246.
- **Video**: HEVC Main 10 with HDR10, HDR10+ and HLG, and Media Source Extensions, which hls.js needs. The Stick HD decodes 1080p at
  most; the page knows it by its model.
- **Storage**: off unless asked for (`domStorageEnabled`): the sign-in is kept there.
- **Plain http**: blocked unless the manifest allows it. It allows every address, as yours is only known once typed. Seen working.
- **Keyboard**: covers the whole screen, and opens as soon as a text field of the app has the focus. So the address is a button that
  becomes a field when pressed. In the page it opens with OK, as it should.
- **Back**: the app takes it and sends it on to the page. If the web view got it, a page that hangs could never be left.
- **Page to app**: `ReactNativeWebView.postMessage`. Amazon doesn't say whether frames from elsewhere get it too, so every word
  carries a key only the server's own page is given (`bridge.ts`).
- **Other addresses**: refused, but for YouTube's player in a trailer's frame.

Different from the Android app, because Vega is:

- Vega has [no way for an app to keep the screen on](https://developer.amazon.com/docs/vega/2.0/vega-release-notes). Whether it stays on by
  itself while the web view plays has to be seen.
- `fetch` only says that it failed. A wrong name, a refused certificate and a server that is off get the same message.
- After a visit to the home screen a film stands paused where it was, as Amazon asks of apps.
- Vega tells the app nothing if the page's process ends.

## Tried so far

In Amazon's simulator on a Mac (Vega OS 2.0), with the remote's keys, against a pretend server:

- Installing and starting; the tile on the home screen.
- The first start, the keyboard, an address where nobody answers, the right one, and leaving with Back.
- ZonTV's sign-in page, typing name and password with Vega's keyboard, and signing in; both kept when the app is started again.
- Home and its rows, a title, and Back to the card it was opened from.
- Back on the sign-in page, the first one there: the question whether to leave.
- A film (H.264, 360p): playing, pausing, and going forward and back with the remote's own keys.
- To the home screen: the film stops and the server is told. Opened from its tile again, the app is where it was. (`vega device
  launch-app` is no test of this: it ends the app and starts it anew.)
- The app's menu, opened and closed.

In a desktop browser only (React Native for Web, a frame in place of the web view): leaving, a server that goes away and comes back, a
page that is dead, and changing the address once there is one.

Not tried anywhere: what the web view says it plays besides H.264, streams the server converts, and whether a frame from elsewhere gets
the message bridge.

## To check on a real stick

1. A film for more than five minutes without touching the remote: does the screensaver come?
2. How smoothly rows move, HEVC, HDR and 4K: the simulator says nothing about these.
3. "Alexa, pause", and the play button doing one thing, not two.
4. A trailer (YouTube's frame), and a preview clip on Home.
