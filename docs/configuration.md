# Settings

All of them are environment variables: under `environment:` in `docker-compose.yml`, or in `.env` without
Docker. Only `JELLYFIN_URL` is needed.

| Setting | |
| --- | --- |
| `JELLYFIN_URL` | Your Jellyfin server, `http://192.168.1.10:8096`, as seen from where ZonTV runs. Without it, `http://localhost:8096` |
| `HOST`, `PORT` | Where ZonTV listens: `127.0.0.1` (in Docker `0.0.0.0`) and `3019` |
| `PUBLIC_HOSTS` | The only host names it answers to, with commas between: `tv.example.com`. Empty: any |
| `ZONTV_PUBLIC_URL` | `https://tv.example.com`, given to the browsers' push services as the contact. Without it, the address each browser subscribed at |
| `ZONTV_LANGUAGE` | The household's language, `en-US` or `de-DE`: names and trailers from TMDB, the sound of preview clips, notices to profiles that chose none |
| `TZ` | The time zone the times below are in, `Europe/London` (Docker) |

## Jellyfin API key

`JELLYFIN_API_KEY`, or `JELLYFIN_API_KEY_FILE` with the path of a file that has it (a Docker secret). Made in
Jellyfin under Dashboard, API Keys. With it, ZonTV keeps an index of the library (Home and search answer from
it), can send notices of new episodes, and can run the two jobs below.

The key can do anything in Jellyfin. It stays on the server: ZonTV never hands it to an app.

## Discovery (TMDB)

Once a day ZonTV looks up your titles on [TMDB](https://www.themoviedb.org) and keeps what points back into your
library: "Because you watched", what's popular, franchises, themes, trailers. Off without a TMDB key.

| Setting | |
| --- | --- |
| `TMDB_API_KEY` (or `TMDB_API_KEY_FILE`) | Your own, free: themoviedb.org, Settings, API. The v3 key or the v4 token |
| `ZONTV_DISCOVER_AT` | When, `04:00` in Docker. Elsewhere it is off until set. The first run is at once |

TMDB is asked for the ids of your films and shows, from your address, and nothing else is sent.

## Films over the home network

Devices at home get the films straight from the server rather than over the internet. Off until set:
[at-home.md](at-home.md) says how, step by step.

| Setting | |
| --- | --- |
| `ZONTV_HOME_URL` | The server's address at home, https and a name of its own: `https://home.example.com` |
| `ZONTV_HOME_CERT`, `ZONTV_HOME_KEY` | The certificate for it, as files; read again when renewed |
| `ZONTV_HOME_LISTEN` | Where to listen for it, if not on all addresses and that port: `127.0.0.1:3443` |

## Preview clips

Half a minute of each film and show, cut from your own files at night, plays muted when a title is rested on. Off
until set.

| Setting | |
| --- | --- |
| `ZONTV_PREVIEWS_AT` | When to start, `01:00` |
| `ZONTV_PREVIEWS_UNTIL` | When to stop, `06:00`; the rest is made the next night |
| `ZONTV_PATH_MAP` | Where the media is here, if not where Jellyfin has it: `/data/media=/media`. Several with `;` between; Windows paths work: `D:\Films=/films` |

ZonTV has to be able to read the files: mount the media, read-only. Each clip takes a few minutes of one or two
processor cores and about 20 MB, and none is made while someone is watching. The clips are picked by machine: nobody
checks what they show.

## Taking over from Jellyfin

Both off unless set to `on`, and both can be turned off again. [independence.md](independence.md) says where this leads.

| Setting | |
| --- | --- |
| `ZONTV_ACCOUNTS` | Devices, profiles and PINs kept by ZonTV: no Jellyfin key in a browser, a limit on wrong PINs, signing a lost device out. Whoever is signed in stays so. [accounts.md](accounts.md) |
| `ZONTV_TRUSTED_PROXIES` | With the above: reverse proxies on other machines or in other containers, by address or range with commas between (`172.18.0.0/16`), whose `X-Forwarded-For` is believed. This machine's own always is |
| `ZONTV_PICTURES` | Titles' pictures from ZonTV's own copies, kept from the first time each is asked for. Needs `JELLYFIN_API_KEY` |
| `ZONTV_PICTURES_MB` | How much room they may take, `2000` |

## Files

In Docker everything is under `/data`, elsewhere under `~/.local/share/zontv`. Each can be moved:
`ZONTV_ACCOUNTS_FILE`, `ZONTV_CATALOG_FILE`, `ZONTV_PICTURES_DIR`, `ZONTV_STATE_FILE`, `ZONTV_DISCOVER_FILE`, `ZONTV_PREVIEWS_DIR`, `ZONTV_WEB_DIR`.

## For library managers

Two settings for those whose files are kept by another tool:

- `ZONTV_KEYS_TOML`: a TOML file that already has the keys, as `url` and `api_key` under `[jellyfin]` and
  `tmdb_api_key` under `[metadata]`. The settings above come first.
- `ZONTV_LIBRARY_INDEX`: a SQLite file listing what is really on disk, so titles whose files are gone aren't shown
  though Jellyfin still lists them. ZonTV only reads it. It needs the tables `files (path, root)`,
  `changes (seq, at, kind, key, op)` with `kind = 'file'` and `op = 'delete'` for one that went, and `meta (key, value)`
  with `min_seq` and `refreshed_at` or `built_at`. Paths are as ZonTV sees them, after `ZONTV_PATH_MAP`.

## Older names

`JELLYFIN_PROXY_TARGET` (now `JELLYFIN_URL`) and `TMDB_LANGUAGE` (now `ZONTV_LANGUAGE`) still work.
