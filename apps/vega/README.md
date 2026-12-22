# ZonTV on Fire TVs with Vega OS

Newer Fire TV sticks (Stick 4K Select, Stick HD of 2026, Stick 4K 3rd Gen) run Amazon's Vega OS, which has no Android apps. This is
their app: a small React Native one around Vega's web view, which opens your own ZonTV server in ZonTV's TV layout. It does what
[the Android app](../androidtv/README.md) does, with the same rules for addresses (one list of cases, `addresses.txt` over there,
is read by both apps' tests).

> **Not built or run yet, on a device or in Amazon's simulator.** Amazon's SDK and its npm packages come under the
> [Program Materials License Agreement](https://developer.amazon.com/support/legal/pml), which whoever downloads them accepts. The
> code is written from Amazon's public documentation. What was tried without them is at the end.

## What you need to do first

1. Read the agreement above, and decide whether you accept it. Everything below it comes under it.
2. On a Mac (Apple silicon, with Rosetta) or Ubuntu, install the SDK as Amazon
   [describes](https://developer.amazon.com/docs/vega/2.0/install-vega-sdk). Its installer is a script from Amazon that also changes your
   shell's settings, and the SDK [sends usage data](https://developer.amazon.com/docs/vega/2.0/setup-overview) unless you turn that off.
3. To run it on a stick: an Amazon developer account (free). Turn on
   [Developer Mode](https://developer.amazon.com/docs/vega/2.0/developer-mode) on the stick, and sign in with
   `vega devmode login`. The simulator should do without an account.
4. For others to install it, it has to go through Amazon's Appstore: Amazon documents no way to install a package without Developer
   Mode. That takes the developer account, and an id of your own in place of `sh.zon.tv.vega` (three times in `manifest.toml`, once
   in `app.json`).

## Build and run

```sh
cd apps/vega
npm install                 # not pnpm: this folder is no part of the workspace
npm test                    # the address rules, the server check, what passes between page and app
npm run typecheck
npm run build:release       # build/armv7-release/*.vpkg for a stick, build/aarch64-release/*.vpkg for the simulator on a Mac

vega device install-app --packagePath build/armv7-release/<name>.vpkg
vega device launch-app --appName sh.zon.tv.vega.main
```

If a version doesn't fit the SDK you got: `vega project install --fix`.

## What Vega's web view does, and what the app makes of it

From Amazon's [web view guide](https://developer.amazon.com/docs/vega/2.0/develop-your-app-with-webview) and
[reference](https://developer.amazon.com/docs/vega-api/2.0/webview-component-reference), read in December 2026:

- **Engine**: Chromium 144 (web view 4, React Native 0.83).
- **Video**: HEVC Main 10 with HDR10, HDR10+ and HLG, and Media Source Extensions, which hls.js needs. The Stick HD decodes 1080p at
  most; the page knows it by its model.
- **Storage**: off unless asked for (`domStorageEnabled`): the sign-in is kept there.
- **Plain http**: blocked unless the manifest allows it. It allows every address, as yours is only known once typed.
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

## To check first on a stick

1. Back: from a title, on Home (the question whether to leave), in the player, and with the keyboard open.
2. The focus: into the address field at the start, and back into the page after the menu (the ≡ button).
3. A film for more than five minutes without touching the remote: does the screensaver come?
4. "Alexa, pause", and the play button doing one thing, not two.
5. A trailer (YouTube's frame), and a preview clip on Home.

## Tried so far

- The tests, on Node.
- The types, against React Native 0.83 and stand-ins for Amazon's two packages written from its documentation.
- The whole app in a desktop browser (React Native for Web, a frame in place of the web view, a pretend server): the first start, wrong
  addresses, the page with the focus in it, Back and leaving, the menu, a server that goes away and comes back, a page that is dead,
  changing the address, playing, and going to the background.
