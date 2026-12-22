# ZonTV for phones and tablets

ZonTV as an Android and iOS app. It plays the library **as the files are** wherever the
connection and the account's limit allow: libVLC on the device reads MKV, HEVC, AV1, DTS,
TrueHD, and ASS subtitles with their styling, plus PGS. Above the limit (an
account's bitrate limit in Jellyfin counts for every connection that isn't from home) the server converts it, as core's
`chooseDelivery` decides from the server's answer to core's libVLC device profile.

- **Shared logic** is `packages/core` in this repo (`@zontv/core`), the same code the web app
  runs: track naming and choice, delivery, Continue watching, the profile's stored settings,
  artwork, episode codes, errors and what to refresh after playback. Screens map core's shapes
  (TrackOption, Segment, SeasonEntry) to zon/ui native in one file, `src/lib/adapter.ts`.
- **The look** is the web's and the TV's: black, large artwork, one glass capsule for the menu with a
  white highlight that glides, Licht Serif headlines, flat controls. Its measures are in `src/theme.ts`
  and `src/lib/useLayout.ts`, the cards and pages in `src/components`. What isn't about films comes from
  zon/ui native (`@zonsh/ui-native`, from npm like the web app's `@zonsh/ui`, never linked or
  vendored): the player's controls, sheets, dialogs, toasts, switches, icons.
- **One layout for every size**, from the window rather than the device: an iPad's half screen is a
  phone's. A wide window (`useLayout`'s `wide`) has the menu along the top and words beside the art;
  everything else has the menu under the thumb. A phone's pages stay upright; only its player turns.
- **Glass** is the system's own on iOS 26 and later (expo-glass-effect), a blur before that, and a dark
  ground on Android. Only for what floats over the page: the system's glass stays away once anything
  above it has faded (`opacity: 0`), so buttons on a picture have a plain ground.
- Metro uses Expo's default config, which finds the pnpm workspace by itself.
- **expo-screen-orientation** is installed though no code calls it: on iOS its root view
  controller passes the question of orientation on to react-native-screens, past expo-dev-client's
  launcher view controller, which otherwise hides the stack from it. That is what turns the player
  (`watch/[id]`, `orientation: 'landscape'`) sideways. Its plugin's `initialOrientation: DEFAULT`
  keeps the rest free to turn. Remove it only after checking the player on an iPhone and an iPad.
- **Remembered tracks** are read from and written to the profile, as the web app does. An audio
  or subtitle choice made in either one holds in the other.

## Layout

| | |
| --- | --- |
| `src/app/(tabs)/` | The menu's places: Home, `shows`, `films`, `list`, `search`, `you` (the profile and its settings) |
| `src/app/` | What opens over them (expo-router), named as the web's routes: `title/[id]`, `watch/[id]`, `genre/[name]` (`all`: the whole library), `profiles` (who's watching, with the PIN), `sign-in`; `_layout.tsx` decides who sees what |
| `src/lib/session.ts` | The profiles signed in on this device and their server, kept in the keychain |
| `src/lib/queryClient.ts` | The query cache: retries, sign-out on a 401, online and focus, Home kept on the device |
| `src/lib/library.ts` | Queries (Home's and a type's rows are core's, shared with the Apple TV app), artwork, and what changes a title or the profile |
| `src/lib/playback.ts` | Asking the server how to play, the tracks to start with, reports to the server |
| `src/lib/usePlayback.ts` | Playback as state, apart from the player's chrome |
| `src/lib/usePlayTarget.ts` | What Play starts and says: the film, or the episode a show goes on with |
| `src/lib/useLayout.ts` | The window's layout: gutters, card sizes, where the menu is and how clear of it a page keeps |
| `src/lib/routes.ts` | Where a title's page and its player are, as the web's detailsPath and watchPath (core's titlePage decides which page) |
| `src/lib/adapter.ts` | Core's shapes as zon/ui native's props |
| `src/lib/useAnnounce.ts` | Says what appears where focus isn't (a failure, an empty list, a search's results) to a screen reader |
| `src/lib/words.ts` | The app's words, in the profile's language: core's coreWords and clientWords, and its own beside them |
| `src/components/NavBar.tsx` | The menu's capsule, at the bottom or the top |
| `src/components/Billboard.tsx` | The titles large on top of Home, Films and Shows |
| `src/components/RowsPage.tsx`, `Row.tsx`, `Card.tsx`, `PosterGrid.tsx` | Pages of rows and of posters, and their cards |
| `src/components/TitleMenu.tsx` | What a card held down offers: one sheet for the whole app |
| `src/components/Notice.tsx`, `Failure.tsx`, `ConnectionNotice.tsx` | Nothing here, what failed with Retry, and offline or the server unreachable |

## Building

Expo Go can't run this, because the player is native code. It needs its own build. EAS's
command line isn't one of the workspace's packages, so npx fetches it:

```bash
pnpm install
npx eas-cli@latest login            # once, with the Expo account
npx eas-cli@latest build --profile development --platform all   # dev client, then: pnpm start
npx eas-cli@latest build --profile preview --platform android   # an APK to install by link
npx eas-cli@latest build --profile preview --platform ios       # needs the Apple Developer account
```

TestFlight: `npx eas-cli@latest build --profile production --platform ios`, then
`npx eas-cli@latest submit --platform ios`.

### iOS on your own Mac, without EAS

Needs Xcode 26 or newer and [CocoaPods](https://cocoapods.org) (`brew install cocoapods`). `ios/` is
made from `app.json` and not kept: change `app.json` and make it again rather than editing it.

```bash
pnpm install
cd apps/mobile
npx expo prebuild --platform ios    # makes ios/ and installs its pods
open ios/ZonTV.xcworkspace          # the workspace, not the .xcodeproj
```

In Xcode choose the target **ZonTV**, **Signing & Capabilities**, tick **Automatically manage
signing** and pick your team: a free Apple account will do. If the bundle identifier is taken, give
it one of your own. To have the app run without this Mac beside it, set **Product → Scheme → Edit
Scheme → Run → Build Configuration** to **Release**. With a free account it runs for 7 days, then
Run installs it again.

## Checks

```bash
pnpm typecheck
pnpm bundle:check   # bundles Android and iOS with Metro, as a build would
```

## Not yet

- External subtitle files (sidecar .srt or .ass beside the video). Only tracks inside the file show for now.
- Watch party, setting or changing a PIN and the profile's picture (the web does), and the ZonTV server's own rows (For you, themes, franchises): Home shows Jellyfin's.
- Face ID or the phone's code in place of an admin's password when profiles are switched.
- Finding the server's LAN address at home (a `lan` beside `remote` in session.ts's ServerUrls): today every request goes through `remote`, and the account's cap always applies.
- Subtitles inside a converted stream: the server burns in or sends beside it what it can, untested on a device.
- AirPlay and Cast buttons (the player has the slot; the icons aren't drawn yet).
