# Changelog

Versions are [semantic](https://semver.org): a new first number means an update needs something from you.

## Unreleased

The first version for everyone.

### Added

- A Docker image and compose file, and a bundle that runs with Node alone (`pnpm build`)
- A page that says what's missing while Jellyfin hasn't been found, and `/zontv/health`
- `JELLYFIN_API_KEY`, `TMDB_API_KEY` (and a `_FILE` of each), `ZONTV_LANGUAGE`, `ZONTV_PATH_MAP`
- The nightly jobs run by the server itself: `ZONTV_DISCOVER_AT`, `ZONTV_PREVIEWS_AT`
- The LG app asks for ZonTV's address on the TV and keeps it; ▼ while it opens changes it
- An app for Windows and Linux (`apps/desktop`): ZonTV in a window of its own
- TVs from 2022 on: LG's with webOS 22 to 24 and Samsung's browser, whose older engines get a build of their own; older TVs are told they are too old
- Notices of new episodes in the profile's language
- ZonTV's own accounts, off unless `ZONTV_ACCOUNTS=on` ([docs/accounts.md](docs/accounts.md))
- Films straight over the home network for devices at home, off until set up ([docs/at-home.md](docs/at-home.md))
- Titles' pictures from ZonTV's own copies, off unless `ZONTV_PICTURES=on`

### Fixed

- One request with a broken `Authorization` header, from anyone, stopped the server
- With an API key set, the server stopped when Jellyfin was away at its start, or for a few minutes later on
