# TVs, TV boxes and computers

Which app a device runs, and whether ZonTV works on it. As of December 2026.

What decides it is the device's web engine: ZonTV's TV layout is a web page, and it needs **Chromium 85** or newer. From 120 on
a device gets the same page as every current browser, before that one made for [older engines](#older-engines); which, the page
finds out by itself.

- **Runs**: seen running, on the thing named.
- **Should**: the engine is new enough and the app installs, but nobody has reported it yet.
- **No**: can't, and why.

The page itself was tried with a pretend server in Chromium 85, 87, 94, 108, 111, 118, 138 and 158 on a computer, with the keys a
remote sends: Home, browsing, a show with its episodes, Search, Settings, signing in and the player with a film running. It looks
and works the same in all of them. That is the engine alone, though: **no TV with an engine older than 132 has been tried**, so
those say "should" below, and nobody has seen yet how smoothly the weaker ones run it.

## Fire TV

Sticks, boxes and cubes. Amazon's web view comes with the system's updates, so a device has to be up to date.

| Year | Device (model) | System | Web engine | ZonTV |
| --- | --- | --- | --- | --- |
| 2026 | Stick 4K 3rd Gen (AFTCR001) | Vega OS 2.0 | Chromium 144 ¹ | Should, [Vega app](../apps/vega/README.md) ² |
| 2026 | Stick HD (AFTCL001) | Vega OS 2.0 | Chromium 144 ¹ | Should, Vega app ², up to 1080p |
| 2025 | Stick 4K Select (AFTCA002) | Vega OS 2.0 | Chromium 144 ¹ | Should, Vega app ² |
| 2025 | Stick 4K Plus (AFTMA08C15) | Fire OS 8 | 148 ³ | Should, [Android app](../apps/androidtv/README.md) |
| 2023 | Stick 4K 2nd Gen (AFTKM), 4K Max 2nd Gen (AFTKRT) | Fire OS 8 | 152, 150 ⁴ | Should, Android app |
| 2022 | Cube 3rd Gen (AFTGAZL) | Fire OS 7 | 138 ⁴ | Should, Android app |
| 2021 | Stick 4K Max 1st Gen (AFTKA) | Fire OS 7 | 138 ⁵ | Should, Android app |
| 2020, 2024 | Stick 3rd Gen (AFTSSS), Lite and HD (AFTSS) | Fire OS 7 | 138 ⁴ | Should, Android app, up to 1080p |
| 2019 | Cube 2nd Gen (AFTR) | Fire OS 7 | 138 ⁴ | Should, Android app |
| 2017, 2018 | Fire TV 3rd Gen (AFTN), Stick 4K 1st Gen (AFTMM), Cube 1st Gen (AFTA) | Fire OS 6 | 118 ⁴ (Cube) | Should, Android app, once up to date; before build NS6297 (110 or older) too |
| 2014 to 2019 | Fire TV 1st and 2nd Gen, Stick 1st and 2nd Gen, Basic | Fire OS 5 | | No: Android 5.1, too old for the app |

TVs with Fire TV built in follow their system: Fire OS 14 (Hisense U7 and TCL QM64L of 2026), Fire OS 8 (most from 2024 on) and
Fire OS 7 (most from 2019 to 2023) should run the Android app, and so should those with Fire OS 6 once up to date. No TV in
Amazon's list has Vega OS yet. Those that show 1080p at most (Fire TV 2-Series of 2023, TCL S3, the HD models) are sent no more.

**Seen running:** none of these yet. The Android app ran in Google's Android TV 14 emulator (Chromium 113). The Vega app ran in
Amazon's simulator (Vega OS 2.0, Chromium 144), from the first start to playing a film.

¹ Amazon: ["WebView in v0.24 is based on Chromium 144"](https://developer.amazon.com/docs/vega/0.24/vega-release-notes); measured
on a Stick 4K Select by [firetv-webview-probe](https://github.com/simpleciki/firetv-webview-probe).
² Ran in Amazon's simulator, not on a real stick yet.
³ Measured by the same probe.
⁴ The newest seen in user agents collected by [WhatMyUserAgent](https://whatmyuseragent.com/brand/amazon). Amazon publishes no list.
⁵ As on every other Fire OS 7 device there; Google ended [Chromium for Android 8 and 9 with 138](https://9to5google.com/2025/06/26/google-chrome-android-versions-no-longer-supported-2025/).

Models, years and systems: Amazon's [device specifications](https://developer.amazon.com/docs/device-specs/device-specifications-fire-tv-streaming-media-player.html).
To see a device's own version: `adb shell dumpsys webviewupdate`.

## Android TV and Google TV

The same [Android app](../apps/androidtv/README.md). Here the web view ("Android System WebView") comes from the Play Store, and
which version it can be depends on Android's:

| System | Devices, for example | Web engine | ZonTV |
| --- | --- | --- | --- |
| Android 14 | newer Google TV boxes and TVs | current | **Runs** in Google's Android TV 14 emulator; no real device yet |
| Android 10 to 13, 15, 16 | most TVs and boxes since about 2020 | current | Should |
| Android 8, 9 | older TVs and boxes | up to [138](https://9to5google.com/2025/06/26/google-chrome-android-versions-no-longer-supported-2025/) | Should, with the web view up to date |
| Android 7.1 | boxes from about 2017 | not known | Perhaps: the app says so if it is too old |
| older | | | No: too old for the app |

A maker decides which Android a model gets, so look on the device itself: Settings → System → About.

## LG webOS

With the [LG app](../apps/webos/README.md), or in the TV's browser. LG gives each webOS
[one web engine](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine), and sends newer versions of webOS
to many models from 2022 on ([webOS Re:New](https://www.ces.tech/ces-innovation-awards/2025/lg-webos-renew-program/)). What counts is the
version on the TV now, not its year.

| webOS | TVs sold in | Web engine | ZonTV |
| --- | --- | --- | --- |
| 26 | 2026, and older ones updated to it | Chromium 132 | **Runs** on an OLED of 2026 |
| 25 | 2025, and older ones updated to it | Chromium 120 | Should |
| 24 | 2024 | Chromium 108 | Should |
| 23 | 2023 | Chromium 94 | Should |
| 22 | 2022 | Chromium 87 | Should |
| 6 and older | until 2021 | Chromium 79 and older | No, and LG brings these no newer engine: the app says so |

Where a TV stays on an engine that is too old, a stick or box from the tables above does it.

## Samsung (Tizen)

No app of its own. ZonTV opens in the TV's browser and picks its TV layout there. Samsung gives each year's TVs
[one web engine](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html) for apps; its browser
may have another, and none has been tried.

| TVs of | Tizen | Web engine | ZonTV |
| --- | --- | --- | --- |
| 2025, 2026 | 9, 10 | Chromium 120, 130 | Should, in the browser |
| 2022 to 2024 | 6.5, 7, 8 | Chromium 85, 94, 108 | Should, in the browser |
| until 2021 | 6 and older | Chromium 76 and older | No: the page says so |

## Computers

Any browser of the last years shows ZonTV. The apps are the same page in a window of its own:

| System | App | Web engine | ZonTV |
| --- | --- | --- | --- |
| macOS 14 and newer | [Mac app](../apps/macos/README.md) | the system's (WebKit) | **Runs** on an M1 Pro with macOS 27.2 |
| Linux, Intel or AMD processor | [deb or AppImage](../apps/desktop/README.md) | its own, Chromium 156 | **Runs** on Ubuntu 24.04, on a virtual screen without a graphics card |
| Linux, ARM (64-bit) | deb or AppImage | the same | Should |
| Windows 11, Intel or AMD processor | [installer or zip](../apps/desktop/README.md) | the same | **Runs** on Windows 11 with a GeForce RTX 5080 |
| Windows 10, and Windows on ARM | installer or zip | the same | Should |

In the Windows and Linux app HEVC plays as it is only where the graphics card decodes it: seen on that Windows computer, up to 4K HDR10,
not tried on Linux yet. Elsewhere the server converts it, and AC3 and EAC3 sound always.

## Older engines

Tailwind CSS 4 and zon/ui are made for Chromium 111, and until 120 the artwork doesn't fade out. For engines from 85 to 119,
`pnpm --filter web build` makes the app a second time (`apps/web/old`): the same pages, with the styles said in older CSS
(layers, mixed colours, `:has()`, `scale` and so on) and what JavaScript has gained since brought along. `index.html` asks
the browser one question, and only one that can't answer it fetches any of this; everyone else's download is the same as
without it. Nothing has to be written twice: a change to the app is in both. New CSS that `apps/web/old/styles.ts` doesn't
know yet just doesn't show on those TVs, so a larger change to the TV layout deserves a look in an old Chromium
([snapshots](https://www.chromium.org/getting-involved/download-chromium/)).

Before 85 it ends: Chromium 79 (webOS 6) and 76 (Samsung's of 2021) have no gaps between things in a row, which every page is laid
out with. On those the page and the LG app say that the TV is too old, and what helps.
