# The ZonTV website

Five static pages: home, install guide, apps, FAQ, picture credits. No tracking, no cookies, nothing loaded from
anyone else.

```sh
pnpm --filter site dev        # http://127.0.0.1:42173
pnpm --filter site build:preview  # into apps/site/dist, checked by scripts/check.mjs
pnpm --filter site build      # the same, and refuses while something below is missing
pnpm --filter site preview    # what was built, http://127.0.0.1:42174
```

`dist` can be put on any static host, at a domain's root or in a folder: every link is relative.

## Before it goes public

`site.config.ts` holds everything that isn't decided in the pages. Three things are open, set there or in the
environment:

```sh
SITE_REPO_URL=https://github.com/<owner>/<name> \
SITE_URL=https://example.org/ \
SITE_RELEASED=1 \
pnpm --filter site build
```

The image's name follows from the repository, as `.github/workflows/release.yml` publishes it
(`ghcr.io/<owner>/<name>`), and the LG app is the `.ipk` of its latest release. Until `SITE_RELEASED` is set the pages
say that there is no release yet, and give out no Compose file. `<!--@if released-->` in a page marks what
changes.

## Where things are

- `*.html`: the pages, in plain HTML. `<!--@name words-->` is a shared part (`src/parts.ts`): head, menu, footer,
  the films, a command to copy, the Compose file, the credits.
- `src/films.ts`: the demo's films and their credits; `art/CREDITS.md` where each picture is from.
- `src/demo.ts`: the home page's screen, a re-creation of the app's TV layout. What it copies is named at the
  top of `src/style.css`; when `apps/web/src/tv` changes, look here too.
- `src/main.ts`: the menu's gliding focus, copy buttons, the guide's white shape and address, the recording.
- `scripts/check.mjs`: the first view's weight (450 kB at most), dead links, requests to others, private addresses, and that the
  Compose file agrees with the one at the root of the repository.
- `scripts/room.mjs`: draws the opening picture.

The site doesn't use `@zonsh/ui`: that is React, and these pages work without scripts. Its colours,
easing and shapes are followed by hand; the fonts and icons are `licht` and `licht-icons`.
