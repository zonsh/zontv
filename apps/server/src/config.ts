import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readHome } from './homeSettings.ts'
import { jellyfinKey, jellyfinSetting, setting } from './settings.ts'

/** A setting that turns something on. */
const isOn = (name: string) => /^(on|true|yes|1)$/i.test(setting(name) ?? '')

/** The server's settings, from the environment (docs/configuration.md has them all). */
export const config = {
  host: process.env.HOST ?? '127.0.0.1',
  port: Number(process.env.PORT ?? 3019),
  /** The built web app: beside the bundled server, released (`pnpm --filter web release`), or built in this checkout. */
  webDir:
    setting('ZONTV_WEB_DIR') ??
    [fileURLToPath(new URL('./web', import.meta.url)), join(homedir(), '.local/share/zontv/web')].find((dir) => existsSync(dir)) ??
    fileURLToPath(new URL('../../web/dist', import.meta.url)),
  /** The Jellyfin server everything is passed through to; without a setting, one on this machine. */
  jellyfin: jellyfinSetting() ?? 'http://localhost:8096',
  /** Host names it answers to besides its own address (a domain routed to it); none: any. */
  publicHosts: (process.env.PUBLIC_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
  /** The nightly discovery file (apps/discover). */
  discoverFile: process.env.ZONTV_DISCOVER_FILE ?? join(homedir(), '.local/share/zontv/discover.json'),
  /** ZonTV's own copy of the library (catalog.ts). */
  catalogFile: process.env.ZONTV_CATALOG_FILE ?? join(homedir(), '.local/share/zontv/catalog.db'),
  /** Whether apps that can sign in to ZonTV's own accounts rather than to Jellyfin (accounts.ts). Off unless set. */
  accounts: isOn('ZONTV_ACCOUNTS'),
  /** ZonTV's own accounts (accounts.ts): devices, profiles, their keys. Its sealing key sits beside it. */
  accountsFile: process.env.ZONTV_ACCOUNTS_FILE ?? join(homedir(), '.local/share/zontv/accounts.db'),
  /** Whether titles' pictures come from ZonTV's own copies (pictures.ts). Off unless set. */
  pictures: isOn('ZONTV_PICTURES'),
  picturesDir: process.env.ZONTV_PICTURES_DIR ?? join(homedir(), '.local/share/zontv/pictures'),
  /** How much room they may take, in megabytes. */
  picturesMb: Number(setting('ZONTV_PICTURES_MB')) || 2000,
  /** What the server keeps of its own (store.ts). */
  stateFile: process.env.ZONTV_STATE_FILE ?? join(homedir(), '.local/share/zontv/server-state.json'),
  /** The address the apps are at, as push's contact; without it, the one a browser subscribed at. */
  publicUrl: setting('ZONTV_PUBLIC_URL'),
  /** This server's address on the home network (atHome.ts). Off unless set. */
  home: readHome(setting),
  /** The preview clips (apps/previews). */
  previewsDir: process.env.ZONTV_PREVIEWS_DIR ?? join(homedir(), '.local/share/zontv/previews'),
  /** Who's in each title, from the same nightly job: for the search only. */
  get peopleFile() {
    return this.discoverFile.replace(/\.json$/, '-people.json')
  },
}

/**
 * The Jellyfin API key, for what no viewer asks: the catalogue, the watch for new episodes.
 * Undefined where there's none: ZonTV then asks Jellyfin as each viewer only.
 */
export const adminKey = jellyfinKey
