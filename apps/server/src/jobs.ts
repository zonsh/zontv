import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { config } from './config.ts'
import { jellyfinKey, setting, tmdbKey } from './settings.ts'

/**
 * The nightly jobs, run by the server itself where a time is set for them (ZONTV_DISCOVER_AT,
 * ZONTV_PREVIEWS_AT), each as a process of its own. Without a time nothing runs here: they can
 * as well be started by cron or a systemd timer.
 */

/** The jobs' scripts: beside the bundled server in the image, in their own folders in a checkout. */
const script = (name: string) => [`./${name}.mjs`, `../../${name}/${name}.mjs`].map((path) => fileURLToPath(new URL(path, import.meta.url))).find(existsSync)

/** Milliseconds until the clock next says `HH:MM`, or undefined where that isn't a time. */
export function untilTime(at: string, now = new Date()): number | undefined {
  const m = at.match(/^([01]?\d|2[0-3]):([0-5]\d)$/)
  if (!m) return undefined
  const next = new Date(now)
  next.setHours(Number(m[1]), Number(m[2]), 0, 0)
  // Within a minute counts as now: a timer can fire a little early, and would run twice.
  if (next.getTime() - now.getTime() < 60_000) next.setDate(next.getDate() + 1)
  return next.getTime() - now.getTime()
}

const running = new Set<string>()

function run(name: string, args: string[] = []) {
  const file = script(name)
  if (!file) return console.error(`${name}: the job isn't part of this install`)
  // Clips can take longer than a night: the next one starts when this one is done.
  if (running.has(name)) return
  running.add(name)
  const job = spawn(process.execPath, [file, ...args], { stdio: 'inherit' })
  const done = () => running.delete(name)
  job.on('exit', done)
  job.on('error', (err) => {
    done()
    console.error(`${name}:`, err.message)
  })
}

function daily(name: string, at: string, args?: string[]) {
  const wait = untilTime(at)
  if (wait === undefined) return console.error(`${name}: "${at}" isn't a time like 03:30, the job is off`)
  setTimeout(() => {
    run(name, args)
    daily(name, at, args)
  }, wait).unref()
}

export function runJobs(): void {
  const discoverAt = setting('ZONTV_DISCOVER_AT')
  if (discoverAt) {
    if (!tmdbKey() || !jellyfinKey()) console.log('discover: off (it needs TMDB_API_KEY and JELLYFIN_API_KEY)')
    else {
      console.log(`discover: every day at ${discoverAt}`)
      daily('discover', discoverAt)
      // The first file at once, not only after the first night.
      if (!existsSync(config.discoverFile)) run('discover')
    }
  }
  const previewsAt = setting('ZONTV_PREVIEWS_AT')
  if (previewsAt) {
    if (!jellyfinKey()) console.log('previews: off (they need JELLYFIN_API_KEY)')
    else {
      const until = setting('ZONTV_PREVIEWS_UNTIL')
      console.log(`previews: every day at ${previewsAt}${until ? `, until ${until}` : ''}`)
      daily('previews', previewsAt, until ? [`--until=${until}`] : [])
    }
  }
}
