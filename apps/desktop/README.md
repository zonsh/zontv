# ZonTV for Windows and Linux

A small app around your own ZonTV server: it asks for the server's address once, then shows the web app's desktop layout in
a window of its own, like the [Mac's](../macos/README.md). Every release of the website is in the app at once; the app itself
changes only with its window, its keys or the engine in it. [Electron](DECISION.md) with TypeScript; no packages at run time.

**State:** a first version runs, tested on Ubuntu 24.04 and on Windows 11 (both on x64). The arm64 packages are built and not run, and
Windows 10 wasn't tried.

## Build it

```bash
pnpm install --filter desktop
pnpm --filter desktop start                                      # the app from the source
pnpm --filter desktop run package --linux --x64 --arm64          # AppImage and deb, into apps/desktop/dist
pnpm --filter desktop run package --windows --x64 --arm64        # installer and zip
```

Windows' packages can be built on Linux too; the installer then needs Wine with 32-bit support (Debian and Ubuntu:
`dpkg --add-architecture i386`, then `apt install wine wine32:i386`).

| | | |
| --- | --- | --- |
| Windows | `ZonTV-…-windows-x64-setup.exe` (103 MB) | installs for whoever runs it, without an administrator and without questions, and opens the app |
| | `ZonTV-…-windows-x64.zip` (142 MB) | unpack it anywhere and open `ZonTV.exe`. Settings stay on the computer, in `%APPDATA%\ZonTV` |
| Linux | `ZonTV-…-linux-amd64.deb` (100 MB) | Debian, Ubuntu, Mint: `sudo apt install ./ZonTV-…-linux-amd64.deb` |
| | `ZonTV-…-linux-x86_64.AppImage` (116 MB) | any other: allow it to be run (`chmod +x`), then open it |

Each also as `arm64`. There is no updating by itself: a new version is installed over the old one, and keeps the
settings and the sign-in. Taking the app away on Windows keeps them too, in `%APPDATA%\ZonTV`.

### Unsigned, and what people see

- **Windows** says "Windows protected your PC". **More info**, then **Run anyway** opens it. Some companies' computers don't
  offer that. With a certificate the app has a name, and the warning stops once enough people have run it. The ways to one:
  a certificate from an authority, or Microsoft's [Artifact Signing](https://learn.microsoft.com/azure/artifact-signing/), which
  needs a paid Azure subscription, a checked identity and a supported country. electron-builder signs with either
  ([its guide](https://www.electron.build/code-signing-win)): set `CSC_LINK` and `CSC_KEY_PASSWORD`, or `win.azureSignOptions`.
  Nobody has tried that here.
- **Linux** has no such check. The deb isn't in a repository, so `apt` can't vouch for it either; a checksum beside the download
  is what people can compare.

### Flatpak

Not made. It would take: the id `sh.zon.tv.desktop` (the desktop file already has that name), the runtime
`org.freedesktop.Platform` with `org.electronjs.Electron2.BaseApp`, a start through `zypak-wrapper` (Chromium's sandbox inside
Flatpak's), the permissions `--share=ipc --share=network --socket=wayland --socket=fallback-x11 --socket=pulseaudio --device=dri`,
`org.freedesktop.ScreenSaver` to keep the screen awake and `org.mpris.MediaPlayer2.chromium.*` for the media keys, a metainfo
file with pictures, and for Flathub a build without network from sources listed beforehand
([Flatpak's guide for Electron](https://docs.flatpak.org/en/latest/electron.html)).

## What it does

- **Address.** Typed as people write it, read by the same rules as on Fire TV and Android TV (`apps/vega/src/address.ts`, and all
  their tests read [one list of cases](../androidtv/app/src/test/resources/addresses.txt)). It is taken only once ZonTV answers there.
- **Plain http only at home**, as on the Mac: private addresses, single words, home names, and Tailscale's. Anything else needs https.
- **The window.** The page reaches up under the window's own buttons. The app sets `--window-controls` (left) and
  `--window-controls-end` (right) on the page, the room they need on whichever side the system has them, and the web app keeps
  clear of them (`apps/web/src/index.css`): a server older than that has its picture menu beneath the buttons. An empty spot along
  the top drags the window, a double click there makes it large. The buttons go with the player's controls.
- **Keys** instead of a menu bar: F11 full screen, Ctrl+R or F5 reload, Ctrl with + − 0 for the size, Alt with ← → back and
  forward, Alt+Home, **Ctrl+, for the server**, Ctrl+Q. The rest is under a right click on an empty spot, and "Server …" also under
  the app's icon.
- **Links** to other sites open in the browser, downloads go to Downloads and replace nothing. A page whose process dies is loaded
  again (three times a minute at most), and a server that is away is tried again every few seconds.
- **One window**: a second start brings the first to the front. It opens where it was and as large as it was.

## Playback

Measured in the app with generated films (`e2e/media.sh`, `e2e/playback.mjs`), 24 frames a second:

| | Windows 11, GeForce RTX 5080 | Ubuntu 24.04 **without a graphics card** |
| --- | --- | --- |
| H.264, AV1, AV1 HDR10, VP9; AAC (5.1 too), FLAC, Opus, in MP4 or WebM | plays | plays |
| HEVC, HEVC HDR10 in MP4 | plays | no, and the engine says so |
| H.264, AV1 as HLS (hls.js) | plays | plays |
| HEVC HDR10 as HLS | plays | no, and the engine says so |
| H.264, HEVC HDR10 and AV1 10-bit in 4K | plays | H.264 and AV1 play |
| AC3, EAC3 | no, and the engine says so | no, and the engine says so |

What plays drops no frame, or two at most, and shows its first within 200 ms. On Windows the graphics card decoded all of it
(Chromium's `D3D11VideoDecoder`), without Microsoft's HEVC extension being used.

What the engine says no to, the server converts: `apps/web/src/lib/deviceProfile.ts` asks it. For AC3 and EAC3 that is only the sound.

- **HEVC on Linux** should play as it is with an Intel or AMD card and its VA-API driver, by [Chromium's documents](DECISION.md). Not tried.
- **HDR** on an HDR screen: not tried. On another one the engine maps the picture down.
- **The screen stays awake** while a film plays and no longer (seen on D-Bus, and in Windows' `powercfg /requests`: asked for with the picture, given back on pause).
  The system's media panel and keys work, and it shows the film's name. Both are Chromium's own; the app adds nothing.

## Safety

- The page runs in Chromium's sandbox, without Node, and there is nothing of the app in it: its bridge (`src/page-bridge.ts`) sends
  three words (`painted`, `controlsHidden`, `controlsShown`) and is told one: whether the window fills the screen.
- The window stays on the server's own scheme, name and port, through redirects too. Only `http`, `https` and `mailto` open
  outside. Frames in the page (a trailer) go where they like, as in a browser.
- A page may go full screen, copy and keep the screen awake. Camera, microphone, place, notices and all else are refused unasked.
  So notices of new episodes don't reach the app; the browser has them.
- The packaged program can't be made to run other code: Electron's fuses for that are off, and it loads only its own archive.
- **AppImage and the sandbox.** Ubuntu 24.04 and newer keep programs from making a sandbox unless the system knows them. The deb
  brings a profile for that. The AppImage can't: there it starts without the outer sandbox, so on Ubuntu take the deb.

## Tests

```bash
pnpm --filter desktop test                  # addresses, settings, keys, downloads: no window
xvfb-run dbus-run-session sh -c 'openbox & pnpm --filter desktop e2e'      # the app itself, from first start to crash
cd apps/desktop && sh e2e/media.sh /tmp/films && xvfb-run node e2e/playback.mjs /tmp/films
```

The second needs `xdotool`, and not to be root. `ZONTV_APP=/usr/bin/zontv` tests an installed one, `SHOTS=<folder>` keeps pictures.

## Layout

| | |
| --- | --- |
| `src/main.ts`, `src/window.ts` | The program: the window, the page in it, and what a browser would do around it |
| `src/server.ts` | Asking whether ZonTV is there |
| `src/page-bridge.ts` | What the page and the window tell each other |
| `src/cover/` | The app's own screens: welcome, server, loading, failures |
| `src/words.ts` | English and German, as the Mac's |
| `electron-builder.yml` | The packages |
| `scripts/icon.cjs` | Draws the icon from the mark: `pnpm exec electron scripts/icon.cjs` |

The typefaces in the packages are [Licht](https://zon.sh/licht), under the SIL Open Font License.
