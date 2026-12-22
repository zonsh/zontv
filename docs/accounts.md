# ZonTV's own accounts

Off unless `ZONTV_ACCOUNTS=on`. Without it, the apps sign in to Jellyfin through ZonTV, as they always have.

## What changes

- The web app and the TVs that show it hold **keys of ZonTV's**, never one of Jellyfin's. The Jellyfin keys stay on the
  server, sealed. Names and passwords are still Jellyfin's.
- **A PIN is checked by the server.** Five wrong ones and the profile waits on that device: a minute, then two, four, up to
  a day. The password always opens it, and ends the wait.
- **Each visit asks who's watching** on a device with several profiles, also for the one that was open last. Before, that
  one opened again without its PIN.
- **Settings, Signed-in devices**: where a profile is signed in, and signing a device out from anywhere. An admin sees
  every device.
- **Films go only to who may see them.** Jellyfin itself gives a film to anyone who knows its id, signed in or not;
  through ZonTV it now needs a key, and a profile that may see the title.

**Turning it on**: set it and restart. Whoever is signed in stays signed in: each browser hands in its Jellyfin key the
next time it is opened, and gets ZonTV's. The phone and Apple TV apps, and anything else that uses `/jellyfin/`, go on
with Jellyfin's keys beside it, and check PINs themselves as before.

**Turning it off**: unset it and restart. Browsers that had moved ask for each profile's password once. PINs stay.

**Behind a proxy on another machine or in another container**, name it in `ZONTV_TRUSTED_PROXIES`, or everyone away from
home shares one count of wrong passwords.

## How it works

| | |
| --- | --- |
| Device key `ztvd_…` | Made at the first sign-in. Lists the device's profiles and opens them. Ends with the last profile on it, or after 400 days unused |
| Profile key `ztv_…` | Made when a profile is opened; sent where a Jellyfin key was. Ends when another profile is chosen, on signing out, or after 90 days unused |
| `accounts.db` | Both only as SHA-256 of 256 random bits. The Jellyfin key of each profile on each device, sealed with AES-256-GCM for that row |
| `accounts.db.key` | The sealing key. Both files are readable by the server's user alone |

On the way to Jellyfin a profile key is swapped for the Jellyfin key, in the header or the address; in every answer that
is text (JSON, playlists), and in every header, the Jellyfin key is swapped back.

```
POST /jellyfin/Users/AuthenticateByName            with X-ZonTV-Accounts: 1 (and X-ZonTV-Device): ZonTV's keys
POST /jellyfin/Users/AuthenticateWithQuickConnect  the same
GET  /zontv/account/profiles      device key       who is on the device, and what each asks for
POST /zontv/account/open          device key       { profile, pin? } → a profile key; 403 { needs }, 429 { waitMs }
POST /zontv/account/remove        device key       { profile } off this device
POST /zontv/account/close         profile key      puts the profile down
POST /zontv/account/signout       profile key      signs it out here
POST /zontv/account/pin           profile key      { pin: "1234" | null }
GET  /zontv/account/devices       profile key
POST /zontv/account/devices/end   profile key      { device }
POST /zontv/account/move-in       a Jellyfin key   { open } → ZonTV's keys
```

`/zontv/health` says `accounts: true` where they are on.

## Threat model

**Worth protecting**: what a child mustn't see, each person's watching, the admin account, Jellyfin's keys and API key.

| Who | What they try | What stops it |
| --- | --- | --- |
| A child at the TV | Opening a parent's profile | The PIN, on the server; the key of the last profile isn't kept in the browser |
| | Trying PINs, also many at once | Each try is counted before it is looked at: of 200 at once, 5 are. About 55 tries in the first day, fewer after |
| | Naming a hidden title, or a parent's id, with its own key | Jellyfin refuses both; ZonTV's own answers and the film's address check the profile too |
| Someone on the internet | Trying passwords | 8 wrong ones in 15 minutes for a name from one address, 40 from one address, 60 for one name; then Jellyfin's own lock |
| | Pretending to come from elsewhere | `X-Forwarded-For` counts only from this machine or a named proxy, and only its last entry |
| | An admin account kept to the home | Where a request comes from is passed on to Jellyfin with every question asked for someone |
| | Making ZonTV ask another server, or crash | Only Jellyfin's address is ever asked; one answer going wrong ends that answer |
| Someone with a stolen browser profile, or a script in the page | The key | Opens that one profile, until it is signed out from another device. It isn't a Jellyfin key, and can't read Jellyfin's API keys |
| Someone with a copy of `accounts.db` | The keys | Hashes and sealed text |
| Someone who left the household | Going on watching | Ended in ZonTV: at once. Ended in Jellyfin, or the password changed: at once for Jellyfin's part, within ten minutes for ZonTV's |

**Not protected, and good to know**

- *Whoever can read the server's disk as its user* has both files, and so the Jellyfin keys. A backup should hold them
  apart, or be encrypted.
- *Four digits are four digits.* The PIN's hash is also in Jellyfin's profile settings, in the weak form the phone and
  Apple TV apps still check. It no longer reaches a browser on ZonTV's accounts, but the profile's own Jellyfin sign-in
  can read it. That form goes when those apps have moved.
- *Older apps* on a shared tablet check the PIN themselves, without a limit.
- *A key that was in a browser before moving over* goes on being valid in Jellyfin, as it is the one ZonTV now keeps. If it
  may have been seen, sign that profile out and in again.
- *A script in the page* could use an open profile to approve a Quick Connect code, and so sign in a device elsewhere, to
  Jellyfin. It shows in Jellyfin's devices, not in ZonTV's. Turn Quick Connect off if nobody uses it.
- *Keys are in the addresses of films*, as Jellyfin's were: a reverse proxy that logs addresses logs them.
- *Someone wrong 60 times about one name* keeps that name from signing in anew for up to 15 minutes. Who is signed in
  notices nothing.
- *What `/discover.json` lists* (ids of the library's titles, from TMDB) isn't filtered by profile, as before. The titles
  can't be opened, but a child's profile could learn that they are there.
- *A socket or a film already open* when a device is signed out ends when Jellyfin ends it, not at that instant.
- *The counts of wrong passwords* are in memory: a restart forgives them. Those of PINs are on disk.
