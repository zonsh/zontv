# Security

## Reporting a weakness

Please don't open a public issue. Use "Report a vulnerability" on the repository's Security tab: it reaches the
maintainers privately. Say what you did, what happened and which version it was (at the foot of Settings). Only the latest
release gets fixes.

A weakness in Jellyfin itself belongs with [the Jellyfin project](https://github.com/jellyfin/jellyfin/security).

## Before you put ZonTV on the internet

- **It opens Jellyfin's API.** `/jellyfin/` passes everything through, to anyone who reaches ZonTV; Jellyfin's own sign-in
  protects it. Exposing ZonTV is as serious as exposing Jellyfin: keep both up to date, give every account a password, and
  let Jellyfin lock accounts after wrong ones.
- **Everyone looks local to Jellyfin** unless it is told otherwise: an account that may only sign in at home can sign in
  through ZonTV from anywhere. [docs/install.md](docs/install.md#tell-jellyfin-who-is-asking) says how to have the
  difference back. Do this if your administrator account is limited to your home.
- **Always https**, through a reverse proxy; never forward ZonTV's port on the router. Set `PUBLIC_HOSTS`.
- **Only at home or among friends?** A VPN such as Tailscale or WireGuard is safer than any public address.
- **The API key** (`JELLYFIN_API_KEY`) can do everything in Jellyfin. ZonTV keeps it on the server; keep the compose file or
  `.env` it is in private, or use `JELLYFIN_API_KEY_FILE`. It can be revoked in Jellyfin's dashboard.
- **A profile's PIN** keeps children out of a profile on a shared screen. It is not a password.
- **ZonTV's own accounts** (`ZONTV_ACCOUNTS=on`, new, off by default) keep Jellyfin's keys out of browsers, limit wrong
  passwords and PINs, and close the way to a film for anyone who isn't signed in.
  [docs/accounts.md](docs/accounts.md) has the threat model, with what it doesn't protect from.
- **Films over the home network** (`ZONTV_HOME_URL`, off by default) open a second port at home that hands out films and
  nothing else, over https. [docs/at-home.md](docs/at-home.md#what-it-opens-and-what-it-doesnt) has the details.
- The media only needs mounting for preview clips, and then read-only.

## What leaves your server

Nothing to ZonTV's makers: no telemetry. Only what you turn on goes elsewhere: with a TMDB key, the ids of your titles to
themoviedb.org; with notices of new episodes, encrypted messages through your browser maker's push service; trailers play
from YouTube when someone opens one.
