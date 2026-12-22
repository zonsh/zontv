# ZonTV

A calm, fast, streaming-service-like way to watch your own [Jellyfin](https://jellyfin.org) library:
in the browser, on the TV and on the phone. Jellyfin stays the server, with your films, shows, users
and transcoding; ZonTV is what you look at.

![Home on a TV: a film's artwork across the screen, its story and Play, rows of films below](docs/images/tv-home.jpg)

| A film's page in the browser | Audio and subtitles in the player |
| --- | --- |
| ![](docs/images/web-title.jpg) | ![](docs/images/player.jpg) |

*The films shown are Blender's open movies, CC BY ([credits](apps/site/art/CREDITS.md)).*

More pictures, and what runs on which device: [zon.sh/tv](https://zon.sh/tv/)

ZonTV is an independent project. It is not part of, affiliated with or endorsed by the Jellyfin
project. It talks to Jellyfin through its public API and changes nothing in it.

## What it does

- A home page like the streaming services': continue watching, rows by genre, what's new
- Films and shows as the files are where the browser can play them, converted by Jellyfin where not,
  with styled subtitles (ASS), picture subtitles (PGS), chapters and intro skipping
- Profiles with a PIN, watching together, Quick Connect, English and German
- A layout of its own for TVs, moved through with the remote, with an app for LG TVs
- Optional: suggestions, franchises and trailers from TMDB, short preview clips made from your own
  files, notices of new episodes

## Install it in 5 minutes

You need a running Jellyfin server and [Docker](https://docs.docker.com/get-docker/) on any machine
that reaches it.

1. Get the files: `git clone` this repository, or download it as a zip, and open a terminal in it.
2. In `docker-compose.yml`, set `JELLYFIN_URL` to your server's address, such as
   `http://192.168.1.10:8096`. Not `localhost`: in a container that is the container itself.
3. Start it (the first time it builds for a few minutes):

   ```sh
   docker compose up -d
   ```

4. Open `http://<the machine's address>:3019` and sign in with your Jellyfin name and password.

If something is missing, the page says what, and so does `docker compose logs`.

Worth doing next: make a key in Jellyfin (Dashboard, API Keys) and set it as `JELLYFIN_API_KEY`. ZonTV
then keeps its own index of the library, and Home and search get much faster.

More: [without Docker](docs/install.md#without-docker) ·
[behind a domain (Caddy, nginx, Cloudflare)](docs/install.md#behind-a-domain) ·
[updating](docs/install.md#updating) · [backing up](docs/install.md#backing-up) ·
[all settings](docs/configuration.md) · [LG TVs](apps/webos/README.md) ·
[Fire TV and Android TV](apps/androidtv/README.md) ·
[Fire TV with Vega OS](apps/vega/README.md) · [which TVs work](docs/devices.md) ·
[Apple TV](apps/appletv/README.md) · [Mac](apps/macos/README.md) ·
[Windows and Linux](apps/desktop/README.md) · [phones and tablets](apps/mobile/README.md)

## What it can't do

- Work without Jellyfin, or manage it: libraries, users and server settings stay in Jellyfin's
  dashboard.
- Music, books, photos and live TV.
- Reach a Jellyfin with a base URL (`http://host:8096/jellyfin`): Jellyfin has to be at the root of
  its address.
- Be served from a folder of a domain (`example.com/tv/`): it needs an address of its own.
- Other languages than English and German, yet.
- The phone app isn't in the app stores; it has to be built.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) says how the code is laid out and how to run it;
[SECURITY.md](SECURITY.md) how to report a weakness, and what to know before putting ZonTV on the
internet. Changes are in the [changelog](CHANGELOG.md).

## License

[Mozilla Public License 2.0](LICENSE). You can use, change and ship ZonTV; changes to ZonTV's own
files stay open under the same license. The packages it is built with have their own licenses, listed
in `THIRD-PARTY-LICENSES.txt` in every build; the Docker image also contains Alpine Linux's packages,
among them ffmpeg (GPL).

This product uses the TMDB API but is not endorsed or certified by TMDB (only where you set a TMDB
key).
