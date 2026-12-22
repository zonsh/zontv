/**
 * Everything about the site that isn't decided in its pages. Two addresses are open: until both are
 * set and `released` is true, `pnpm build` refuses, and the pages say that there is no release yet
 * instead of handing out a file that can't work. `pnpm build:preview` builds it all the same, to look at.
 */

/** The public repository: "https://github.com/<owner>/<name>". In GitHub's own builds it can come from there. */
const repoUrl = (process.env.SITE_REPO_URL ?? 'https://github.com/zonsh/zontv').replace(/\/+$/, '')
/** Whether a release is out: the image can be pulled, and the LG app is attached to it. */
const released = process.env.SITE_RELEASED === '1'
const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/.exec(repoUrl)?.[1]

export const site = {
  name: 'ZonTV',
  /** Where the site will be, with a slash at the end: "https://example.org/". Only social cards need it. */
  siteUrl: process.env.SITE_URL ?? 'https://zon.sh/tv/',
  repoUrl,
  released: released && !!repo,
  /** Where .github/workflows/release.yml puts the image: GitHub's registry, under the repository's name. */
  image: repo ? `ghcr.io/${repo.toLowerCase()}` : 'zontv',
  version: 'latest',
  /** The release's page: the LG app is attached to it. */
  releaseUrl: repo ? `${repoUrl}/releases/latest` : '',
  /** As in the repository's docker-compose.yml; scripts/check.mjs compares them where it is there. */
  port: 3019,
  jellyfinSetting: 'JELLYFIN_URL',
  dataVolume: 'zontv:/data',
  /** An address to show; the visitor types their own over it. */
  jellyfinExample: 'http://192.168.1.10:8096',
}

/** What still has to be decided or done before the site can be public. */
export const missing = [
  !site.repoUrl && 'the repository (SITE_REPO_URL)',
  !site.siteUrl && 'the site’s address (SITE_URL)',
  !site.released && 'a release (SITE_RELEASED=1)',
].filter((what) => typeof what === 'string')

/** The Compose file the install guide gives out: the smallest one that runs. */
export const compose = `services:
  zontv:
    image: ${site.image}:${site.version}
    restart: unless-stopped
    ports:
      - "${site.port}:${site.port}"
    environment:
      ${site.jellyfinSetting}: "${site.jellyfinExample}"
    volumes:
      - ${site.dataVolume}

volumes:
  ${site.dataVolume.split(':')[0]}:
`
