# ZonTV for Apple TV

A native tvOS app: Expo with [react-native-tvos](https://github.com/react-native-tvos/react-native-tvos),
AVPlayer for the films, and `packages/core` for the logic it shares with the web and phone apps.
Why, and what was ruled out: [DECISION.md](DECISION.md).

**It has run in the Apple TV simulator (tvOS 27.3), against a made-up Jellyfin, and never on a real
Apple TV or a real Jellyfin server.** So HDR, Dolby Vision, Atmos, matching the film's frame rate, the
remote's touch surface and how smooth it is on the device are untested.

## Layout

| | |
| --- | --- |
| `src/App.tsx` | Who's signed in, and so which screen comes first |
| `src/components/Navigator.tsx`, `src/lib/navigation.ts` | The screens over one another, and the remote's Back |
| `src/lib/focus.ts` | Where the focus starts on a screen, and where it comes back to |
| `src/screens/Main.tsx` | The places of the menu along the top, each kept as it was left |
| `src/components/RowsPage.tsx` | A page of rows under a large title: Home, Shows, Films, My list, a title |
| `src/components/TopBar.tsx` | The capsule, with its white shape that glides |
| `src/components/Card.tsx`, `Row.tsx` | A card's lift, and the row sliding under a focus that stands still |
| `src/screens/Watch.tsx`, `src/lib/usePlayback.ts` | The controls, and the playback without them |
| `src/lib/back.ts`, `stack.ts`, `seek.ts`, `rows.ts` | The rules of Back, the screens, seeking and rows, tested without a TV |
| `modules/playback-abilities` | A few lines of Swift: what this Apple TV decodes |

Two rules for changes: text is never inside anything that scales (it hops as it settles), and
rows are never scrolled from JavaScript: each says where it wants to stand (`scrollSnapOffset`)
and tvOS's focus engine takes it there.

## On the Mac

Needed: Xcode 16 or later (this was built with 27.3), opened once to accept its licence; the **tvOS** platform with its simulator, from Xcode's Settings, Components
(or `xcodebuild -downloadPlatform tvOS`, several GB); Node 22 or later, pnpm, and CocoaPods
(`brew install cocoapods`).

```bash
pnpm install                       # from the repository's root
cd apps/appletv
pnpm tvos                          # makes ios/, builds, and opens the Apple TV simulator
```

`pnpm tvos` generates the Xcode project the first time. After a change to `app.json` or a native
package, `pnpm prebuild` makes it anew. Use these scripts rather than plain `pod install`: with
pnpm, react-native-svg finds the TV fork only through the `REACT_NATIVE_NODE_MODULES_DIR` they set.
In the simulator the arrow keys are the remote, Return is its press and Escape is Back. A build for
it made with `CODE_SIGNING_ALLOWED=NO` has no keychain, so it forgets the sign-in at every start.

`pnpm tvos` itself hasn't been run: what was is `pnpm prebuild`, then `xcodebuild` on the workspace.

### A real Apple TV

1. The Mac and the Apple TV on the same network. On the Apple TV open Settings, Remotes and
   Devices, Remote App and Devices, and leave that screen open.
2. In Xcode: Window, Devices and Simulators. Choose the Apple TV, press Pair and enter the code
   the TV shows. If the TV asks for Developer Mode, turn it on under Settings, Privacy and Security.
3. Open `ios/ZonTV.xcworkspace`. Under the ZonTV target, Signing & Capabilities, choose your team
   and change the bundle identifier from ZonTV's `sh.zon.tv` to one of your own.
   To keep it, set `ios.bundleIdentifier` in `app.json`; the team stays out of the repository, and
   `pnpm prebuild` forgets it.
4. For use without the Mac: Product, Scheme, Edit Scheme, Run, and set Build Configuration to
   Release. Choose the Apple TV as the destination and run. A debug build needs `pnpm start`
   running on the Mac.

### Which account

- **A free Apple ID** (Xcode, Settings, Accounts, Add) is enough to try it. The app stops opening
  after **7 days** and is then installed again from Xcode; only a few apps and devices at a time;
  no TestFlight, no App Store, so nobody else can install it.
- **The Apple Developer Program** (99 USD a year): builds last a year, TestFlight for others
  (90 days a build), and the App Store. Handing the app to people as Jellyfin does needs this.

## The phone app with Xcode

The same Mac runs `apps/mobile` on an iPhone or iPad, without EAS:

```bash
pnpm install                       # from the root
cd apps/mobile
npx expo run:ios                   # the simulator; or: npx expo run:ios --device
```

For a real iPhone: connect it by cable and trust the Mac, turn on Developer Mode (Settings, Privacy
& Security) and restart it. Open `ios/ZonTV.xcworkspace`, choose your team and a bundle identifier
of your own, then run. With a free account, trust the certificate on the phone (Settings, General,
VPN & Device Management); the same 7 days apply. For use without the Mac add
`--configuration Release`.

## Checks

```bash
pnpm typecheck
pnpm test
pnpm bundle:check                  # the JavaScript for tvOS, as a build bundles it
```

## Not yet

- ASS subtitles with their styling, and a subtitle size of the app's own (tvOS's setting applies).
- Pictures while seeking (Jellyfin's trickplay), chapters, and a quality or speed menu.
- The nightly discovery rows the web's Home has, title clips, trailers and watching together.
- tvOS's Top Shelf with Continue watching, its search across apps, and the profile of the tvOS user.
- Finding the server on the network by itself.
