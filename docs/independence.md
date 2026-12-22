# Without Jellyfin: how far, and in what order

ZonTV is meant to do, bit by bit, what it still leaves to Jellyfin. This says what that is, what taking each part over
costs, and an order of steps that are each of use by themselves and can each be taken back. Jellyfin's own apps stay
right all the way: people in a household go on using them.

The words: *ZonTV* is the server in `apps/server`. *Kept in step* means what one side changes shows on the other.

## What each app asks Jellyfin for today

Read from the sources (every SDK call and hand-made address), and counted in a browser against a small test library with
ZonTV's catalogue on, Jellyfin 10.11, all settings of this page off.

**The web app and its TV layout**

| Opening | to Jellyfin | to ZonTV | What still goes to Jellyfin |
| --- | --- | --- | --- |
| Home | 9 | 3 | 7 pictures, who I am, the profile's settings |
| A film | 6 | 4 | 3 pictures, the title, who I am, settings |
| A show | 8 | 7 | 5 pictures, the title, who I am, settings |
| Movies (browse) | 7 | 1 | 3 pictures, 2 lists, who I am, settings |
| Search | 4 | 2 | on the web an episode search, a picture, who I am, settings |
| Playing a file as it is | 15 | 1 | the title, 3 playback decisions, 3 ranges of the file, 2 speed tests, intro marks, pictures, reports |
| Playing a converted one | 18 | 3 | the same, the playlist and its pieces, the show's episodes |

The profile's settings are at Jellyfin's address but answered by ZonTV. With a real library the pictures are most of it.

**Phones and tablets, Apple TV: everything.** Neither asks a single `/zontv/` address yet. What ZonTV has already taken
over, it has taken over for the web and the TVs that show the web app (LG, Fire TV, Android TV, Vega) and for the Mac app.

**Every route**, by what it is for. W web and TV layout, M phones and tablets, A Apple TV; *(core)* is shared, and M and A
use it for all their lists.

| For | Routes under `/jellyfin` | Who |
| --- | --- | --- |
| Signing in | `POST Users/AuthenticateByName`, `QuickConnect/Initiate`, `Connect`, `Authorize`, `POST Users/AuthenticateWithQuickConnect`, `Users/Public`, `POST Sessions/Logout` | W M A (Authorize, Public: W) |
| Who I am | `Users/Me`, `POST Users/Configuration`, `UserImage`, `Users/{id}/Images/Primary` | W M A |
| ZonTV's settings | `DisplayPreferences/zontv` (answered by ZonTV) | W M A |
| Lists | `Items`, `Items/Latest`, `Items/{id}/Similar`, `UserViews`, `UserItems/Resume`, `Shows/NextUp`, `Shows/{id}/Seasons`, `Shows/{id}/Episodes` | (core) M A; W only where ZonTV can't answer, for browsing and for the player's episodes |
| A title | `Items/{id}`, `Items/{id}/Images` | W M A |
| Pictures | `Items/{id}/Images/{kind}` | W M A |
| Marks | `UserPlayedItems/{id}`, `UserFavoriteItems/{id}`, `UserItems/{id}/UserData` | W M, A (favourites) |
| Playing | `POST Items/{id}/PlaybackInfo`, `Playback/BitrateTest`, `MediaSegments/{id}`, `Videos/{id}/stream`, `videos/{id}/master.m3u8`, `main.m3u8`, `hls1/…`, `Videos/{id}/{source}/Subtitles/…`, `Attachments/…`, `Trickplay/…` | W M A (attachments, trickplay: W) |
| Reports | `POST Sessions/Playing`, `/Progress`, `/Stopped` | W M A |
| Watching together | `SyncPlay/*` (New, Join, Leave, Ready, Buffering, Ping, Pause, Unpause, Seek, SetNewQueue), `GetUtcTime`, `/socket` | W |
| Languages | `Localization/Cultures`, `System/Info/Public` | W |
| Managing | `Sessions`, `ScheduledTasks`, `System/ActivityLog/Entries`, `Items/Counts`, `Library/Refresh`, `Library/VirtualFolders`, `Items/{id}/Refresh`, `RemoteImages`, `Items/RemoteSearch/*`, `Items/{id}/Ancestors` | W, admins |

**The ZonTV server itself** asks Jellyfin for the library (the catalogue), who may see what, everyone's marks every few
minutes, who somebody is every ten minutes, and new episodes. The nightly jobs ask for the folders and paths.

## What taking each over takes

| Part | What it takes | What must go back to Jellyfin | Risk | Verdict |
| --- | --- | --- | --- | --- |
| **Sign-in, profiles, PINs** | Built, off by default: [accounts.md](accounts.md). Passwords are still checked by Jellyfin | Nothing: the passwords are Jellyfin's | High if wrong, so tested most | Take |
| Passwords of ZonTV's own | A slow-hashed copy taken at the next sign-in, a way to change it | A changed password, both ways; Jellyfin doesn't say when one changed there | Two passwords drifting apart | Last, with the switch-off |
| **Who may see what** | Ratings, libraries and blocked tags worked out from the policy | Nothing | A mistake shows a child an adult film | Keep asking Jellyfin until everything else is done |
| **Pictures** | Built, off by default (`ZONTV_PICTURES`) | A picture changed here | Low | Take |
| The title itself | The catalogue has nearly all of it; the media streams (tracks, chapters) are missing. The player reads the same item | Nothing | Low | Take next |
| Phones and Apple TV on `/zontv/` | The web's `homeFeed` moved to core, with its fallback | Nothing | Low | Take soon: they gain what the web has |
| Marks and progress | ZonTV has its record already; writing it first, then telling Jellyfin with a queue that survives an outage | Every mark, in order, within seconds | A conflict: the later one wins, by time | Take, after the title |
| **Files as they are** | A range server (`previews.ts` has one), the path map, the right types | "Playing now" and progress: the reports go on as today | Needs the media mounted | Take |
| Subtitles, fonts, chapters | ffmpeg takes them out of the file; a cache beside the pictures. Text to WebVTT; styled and picture subtitles go to the app as they are | Nothing | Broken files; the first time is slow for a remux | Take after files |
| Intro and credit marks | Jellyfin's come from a plugin. Copied, they are a small table | Nothing | Low | Copy; don't detect |
| Stills on the timeline | A sprite sheet per film from ffmpeg, at night, as the preview clips are | Nothing | Disk, hours of work the first time | Borrow Jellyfin's; make them later |
| **The playback decision** | Which file, which tracks, copy or convert: core's `delivery.ts` knows the app's side, the server's has to be written | Nothing | Every odd file and every TV's quirks | With conversion, not before |
| **Converting** | See below | "Playing now" | The biggest | Last, or never |
| Watching together | A room of ZonTV's own over its own socket: small and better suited than SyncPlay | Nobody in Jellyfin's apps could join | Losing rooms shared with Jellyfin's apps | Take when a second ZonTV app wants it |
| Sessions, remote control | ZonTV knows who plays through it | Reports go on, so Jellyfin's dashboard stays right | Low | With the marks |
| Finding out what a film is | See below | – | – | Leave |
| Managing (`/server`) | Nothing until the parts it manages are ZonTV's | – | – | Leave |

### The big ones, honestly

**Converting video.** Jellyfin's part here is not ffmpeg but the ten years around it: which hardware takes which format,
at which level, with which driver; starting again at a seek without a jump in the sound; pieces that line up with key
frames; stopping when nobody watches. ffmpeg itself can be borrowed, best in Jellyfin's own build (`jellyfin-ffmpeg`, GPL,
run as a program of its own, which is fine beside MPL code).
- *Copying the picture into HLS* (an MKV the browser can decode but not open) is the most common case, needs no
  hardware and is within reach: a few hundred lines, and the keyframe trouble to get right.
- *Hardware encoding* means one path each for NVENC, Quick Sync, VAAPI, AMF and VideoToolbox. Realistic for one of them,
  the household's own; not for everyone who installs ZonTV.
- *HDR to SDR*: ffmpeg's `libplacebo` (Vulkan) does it well, also Dolby Vision profile 5. Without a graphics card it is
  too slow for 4K. The preview clips use this already, but at night and without a hurry.
- *Subtitles burnt into the picture*: ffmpeg does it. Better to need it less: the web app draws styled and picture
  subtitles itself, so only native players are left.

So: leave conversion with Jellyfin, need it less often, and ask Jellyfin for it as one service among others (its
`PlaybackInfo`, with the server's key and the file). That is also how it could be replaced one day without an app noticing.

**Finding out what a film is.** Matching names, artwork, translations, a dozen sources and the hand corrections of years.
Whoever keeps files with another tool already has this outside of Jellyfin (`ZONTV_LIBRARY_INDEX` is the way in). For
everyone else Jellyfin stays the one that knows. ZonTV should not scrape.

**Watching together with Jellyfin's apps.** SyncPlay is a protocol of Jellyfin's server. Rooms of ZonTV's own can be
better; they can't include Jellyfin's apps. Both side by side is possible: a room started in ZonTV is ZonTV's.

## What has to stay in step while Jellyfin's apps are used

1. **Watched, progress, the list.** Jellyfin keeps being written to, first today, later from a queue. Its *resume* list
   reads a title only under its own id, a title's page also under old TMDB and IMDb keys: positions are compared with
   `IsResumable`, as `userData.ts` does.
2. **What is playing now**, so Jellyfin's dashboard, its limits and "stop at the library scan" see it.
3. **The playback settings of a profile** (languages, subtitles, autoplay): Jellyfin's `Configuration`, which its apps follow.
4. **Passwords, who may see what, who is locked out**: read from Jellyfin, never decided here, until the very end.
5. **The PIN**: only ZonTV's, but shared between its apps through `DisplayPreferences` until all are on ZonTV's accounts.
6. **Artwork and names changed in ZonTV**: written to Jellyfin as now.

## The order

Each step has a setting or a fallback, and leaving it again loses nothing.

1. **Accounts** (built, `ZONTV_ACCOUNTS`). Of use alone: no Jellyfin key in a browser, PINs a child can't get around,
   a lost device signed out. Then the phone and Apple TV apps; the older apps go on beside it.
   *Back:* unset it; everyone types their password once.
2. **Pictures** (built, `ZONTV_PICTURES`). Pages seen before keep their pictures while Jellyfin restarts or is busy.
   *Back:* unset it, delete the folder.
3. **The phone and Apple TV apps on `/zontv/`** for Home, search and a title's lists: the web's client moved into core.
   *Back:* they ask Jellyfin where ZonTV says 404, as the web app does.
4. **The title itself from the catalogue**, with its streams and chapters; browsing too. After this a page needs no
   Jellyfin at all. *Back:* the same fallback.
5. **Marks written here first**, Jellyfin told from a queue. Watching goes on through an outage. *Back:* the queue emptied,
   the old order.
6. **Files as they are, from the disk**, where ZonTV can read them (the path map). Subtitles and fonts with them.
   This is where most plays stop needing Jellyfin. *Back:* the address in the playback answer.
7. **Copying into HLS** without converting. *Back:* the same.
8. **Rooms** of ZonTV's own.
9. Only then a decision about **converting**, for the household's own graphics card first, and about **passwords** and
   **who may see what**. Until then Jellyfin is what ZonTV asks for those three.

After step 7, on a library mostly in formats the TVs know, Jellyfin does the odd conversion, the metadata and its own apps.
That is a good place to stay.

## Measured

**Pictures** (16 of a test library, posters and backdrops of 2000×3000 and 3840×2160 pixels, Jellyfin on the same machine):

| | median | longest |
| --- | --- | --- |
| Today, passed on from Jellyfin, which has the size ready | 1.9 ms | 2.6 ms |
| ZonTV's own copy | 1.2 ms | 2.0 ms |
| Jellyfin making a size for the first time | 51 ms | 174 ms |
| ZonTV making it from the original with ffmpeg | 189 ms | 276 ms |

So on a fast home network a copy of ZonTV's own is not noticeably faster; what it brings is that **all 16 still came with
Jellyfin stopped**. Making the sizes here was built, measured and taken out again: three to four times slower the first
time, for pictures the eye can't tell apart (44 to 54 dB). It makes sense once the originals are read from the disk.
