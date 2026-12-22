# What the Apple TV app is built on

Decided on 22 December 2026: **Expo with react-native-tvos, sharing `packages/core`**, not SwiftUI
with a Jellyfin client of its own. tvOS has no web view, so the web app's TV layout can't be reused.

## Why

`packages/core` holds what makes ZonTV itself, with tests: Continue watching, which tracks to
start with and remember, delivery, search, what to ask the server again and when. In SwiftUI all
of it would be written a second time and kept in step by hand. The motion is not given up for it:
the focus engine, the lift of a card and the scrolling under it are UIKit's own here, driven by
the TV fork's views.

## The versions, looked up in the npm registry

| | In `apps/mobile` | On tvOS |
| --- | --- | --- |
| Expo | 58.1.4 | The same. Its guide for TV asks for the TV fork of the same React Native version |
| React Native | 0.88.2 | `react-native-tvos` **0.88.2-0**, published 16 December 2026 |
| reanimated, worklets | 4.7.1, 0.13.3 | tvOS in both podspecs |
| screens | 4.31.0 | tvOS from 15.1, but not used: see below |
| svg | 15.16.0 | tvOS from 15.1 |
| async-storage, netinfo | as pinned | tvOS in each podspec |
| expo-image, -blur, -linear-gradient, -secure-store, -crypto, -font, -splash-screen, -dev-client | 58 | tvOS from 16.4 |
| **expo-router** | 58.1.1 | **No**: its podspec names only iOS, and the TV plugin's README rules it out |
| **@zonsh/ui-native** | 0.3.0 | **No**: its one entry point imports expo-haptics and keyboard-controller, whose podspecs name only iOS, and it is made for touch. The app has its own few parts, in the web TV layout's measures |
| expo-screen-orientation | 58.0.4 | No, and nothing to turn |

The two apps have different `react-native` packages in one workspace. Expo's guide advises against
that; pnpm keeps each app's packages apart, and the phone app's own versions did not change.

## The stack of screens is the app's own

React Navigation's native stack, which Expo's guide names, was tried in the simulator and taken
out. On tvOS a UINavigationController takes the remote's Back for itself and leaves the screen at
once: a title's page couldn't go up to its buttons first, nor the player put its controls away,
and neither a handler in JavaScript nor `gestureEnabled: false` stopped it. The stack is now a
few tested functions (`src/lib/stack.ts`) and one component (`src/components/Navigator.tsx`).

## The player: expo-video (AVPlayer)

- **AVPlayer** alone gives Dolby Vision, Atmos and switching the TV to the film's frame rate and
  range. It reads no MKV, so Jellyfin repackages those as HLS in fragmented MP4, the picture
  copied untouched. Only DTS and TrueHD sound, and pictures it can't decode, are converted.
- **libVLC** (expo-libvlc-player, which does list tvOS) reads MKV and styled ASS subtitles as they
  are, but was not chosen: HDR through AVPlayer is what an Apple TV is bought for. It stays the way
  back if styled anime subtitles turn out to matter more.
- react-native-video 6.20 is AVPlayer too; expo-video comes with the SDK's own version.

The price: ASS subtitles lose their styling, and picture subtitles (PGS) are drawn in by the
server, which then encodes the film.

What AVPlayer is said to play is in core's `avPlayer.ts`. It follows Apple's HLS Authoring
Specification and the Apple TV 4K's technical specifications, with HEVC, Dolby Vision and AV1
decoding asked of the device itself (`modules/playback-abilities`).
