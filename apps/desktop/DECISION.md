# Which base for Windows and Linux: Electron

Decided in December 2026, from what each web engine really played on Ubuntu 24.04 and from the makers' own documents;
the Windows app confirmed it afterwards.
ZonTV is a web page, so the question is whose web engine shows it: Chromium that comes along (Electron), or the
system's (Tauri: WebView2 on Windows, WebKitGTK on Linux).

## Playback on Linux, measured

The same generated films (20 s, 720p) in Electron 45.8.2 (Chromium 156) and WebKitGTK 2.52.6, without a graphics card, so
everything decoded by the processor. HLS through hls.js, as ZonTV does it.

| | Electron | WebKitGTK with every GStreamer plugin set | WebKitGTK with only the base and good ones |
| --- | --- | --- | --- |
| H.264 with AAC, MP4 and HLS | plays | plays | **no** |
| AV1, 10-bit too | plays | plays | not tried; says no |
| VP9 with Opus | plays | plays | plays |
| HEVC and HEVC HDR10, HLS | no, and says so | plays | not tried; says no |
| HEVC and HEVC HDR10, MP4 | no, and says so | says "probably", then **stands still at 0:00** | no |
| AC3, EAC3 | no, and says so | plays | not tried; says no |

- WebKitGTK can do more, on a system that has every GStreamer plugin. One that hasn't plays none of ZonTV's converted
  streams either, as those are H.264. An app can't rely on it; carrying the plugins along in an AppImage is
  ["currently only fully supported on Ubuntu build systems"](https://v2.tauri.app/distribute/appimage/), and Tauri warns
  that some of them may not be passed on freely.
- What decides it: ZonTV asks the engine what it plays (`apps/web/src/lib/deviceProfile.ts`) and has the server convert the
  rest. Electron's answers were true for every file, so everything plays, some of it converted. WebKitGTK's "probably"
  for HEVC in MP4 would send people a film that never starts.

HEVC in Electron is up to the graphics card. In Chromium 156
[VA-API decoding is on by default on Linux](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.159/media/base/media_switches.cc)
(`kAcceleratedVideoDecodeLinuxGL`), though its [notes](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/docs/gpu/vaapi.md)
still call it unsupported and rule out NVIDIA's driver. No such computer was at hand: **not tried**.

## Playback on Windows

Electron was measured there once the app was made (Windows 11, GeForce RTX 5080): everything the engine says it plays plays, HEVC and
HEVC HDR10 up to 4K included, decoded by the graphics card ([the table](README.md#playback)). WebView2 wasn't measured. From documents:

- Chromium, and so Electron, decodes HEVC, 10-bit and HDR10 with the graphics card and
  ["no need to install anything"](https://github.com/StaZhu/enable-chromium-hevc-hardware-decoding); Electron has had it since 22.
  By the same source Edge, whose engine WebView2 is, wants Microsoft's "HEVC Video Extensions" from the Store.
- AC3 and EAC3: [off in Chromium's build](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.159/media/media_options.gni)
  except for Cast and tvOS, so the server turns the sound into AAC and copies the picture. WebView2 may play it where Windows
  has the decoder, but [Windows 11 no longer comes with it since 24H2](https://support.microsoft.com/en-au/windows/codecs-in-media-player-d5c2cdcd-83a2-4805-abb0-c6888138e456).

## The rest

| | Electron | Tauri |
| --- | --- | --- |
| Download | 95 to 115 MB | a few MB on Windows; [70 MB and more](https://v2.tauri.app/distribute/appimage/) as an AppImage |
| Engines to test ZonTV with | one, the one it is made in | two more, in whatever version each computer has |
| Window's buttons over the page | the system's own, on its side, with their reach told to the page | drawn by hand |
| Upkeep | a new version every 8 weeks, [three supported](https://www.electronjs.org/docs/latest/tutorial/electron-timelines): the app has to follow | the system updates the engine; Rust beside TypeScript |

The price is the download and the duty to follow Electron: an app left on an old one carries old holes. The app itself is
small (`src/`, no packages at run time), so an update is one version number and the tests.

Not taken: a browser's own "install as app" stays as the way without a download, but has no welcome screen, no recovery and
needs https. CEF is Electron's engine with more work; mpv or VLC beside the page would play everything, but ZonTV's player,
subtitles and watching together would have to be built a second time.

Worth another look if Electron's HEVC turns out not to work on common Linux computers.
