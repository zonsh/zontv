# Contributing

Issues and pull requests are welcome. For anything bigger than a fix, open an issue first, so nobody works on
something that won't go in.

## Layout

- `apps/web`: the React web app; the TV layout is in `src/tv`
- `apps/server`: the Node server: serves the web app, passes Jellyfin through, answers what Jellyfin can't
- `apps/mobile`: the Expo app for Android and iOS, playing files with libVLC ([README](apps/mobile/README.md))
- `apps/webos`: the LG TV app, which opens ZonTV ([README](apps/webos/README.md))
- `apps/desktop`: the app for Windows and Linux, a window around the web app ([README](apps/desktop/README.md))
- `apps/discover`, `apps/previews`: the nightly jobs
- `packages/core`: `@zontv/core`, the logic the clients share: track names and choice, delivery, search, Continue
  watching, the profile's stored settings, query keys, errors, and the words those say in English and German. Nothing in
  it touches the DOM, storage or a UI library.

The web app's components are [zon/ui](https://github.com/zonsh/ui) (`@zonsh/ui`), its icons `licht-icons`, its font
`licht`, all from npm.

## Running it

Node.js 22.18 or newer and pnpm (`corepack enable`).

```sh
pnpm install
cp apps/web/.env.example apps/web/.env.local   # and set JELLYFIN_URL
pnpm dev                                       # http://localhost:5173
```

The dev server passes `/jellyfin` through by itself. What the ZonTV server adds (`/zontv/…`) is missing there and the app
does without. To work on the server, build the web app once and run it with that:

```sh
pnpm --filter web build
JELLYFIN_URL=http://localhost:8096 pnpm --filter @zontv/server dev   # http://localhost:3019
```

Use a Jellyfin with test files, not the one your household watches on.

## Checks

What CI runs, from the root:

```sh
pnpm typecheck
pnpm test
pnpm lint                   # a warning fails it too
pnpm --filter web build
pnpm --filter web size      # the first page load, gzipped, against its budget
```

CI checks the mobile app only where the repository variable `UI_NATIVE_REPO` and the secret `UI_NATIVE_TOKEN` are set.

## Style

As the code around yours. Comments say why, in plain words. New text goes into both languages
(`apps/web/src/i18n`). Nothing of a particular household belongs in the code: no addresses, names or paths; what differs is
a setting, off or neutral by default, in [docs/configuration.md](docs/configuration.md).

By contributing you agree that your work is under the [Mozilla Public License 2.0](LICENSE).

## Releases

1. Move the changelog's "Unreleased" part under the new version, and set the version in `apps/web/package.json` (the
   LG app has its own, in `apps/webos/appinfo.json`).
2. Tag it: `v1.2.3`. `.github/workflows/release.yml` tests it, publishes the image to GitHub's registry and makes a release
   with the Node bundle and the LG app. It does nothing until the repository variable `RELEASES` is `on`.

`pnpm --filter web release` is another way for a server run from a checkout: it puts a new web app live in
`~/.local/share/zontv/web` (or `$ZONTV_LIVE_DIR`) without a gap, and `--rollback` puts an earlier one back
(`apps/web/scripts/release.sh`).
