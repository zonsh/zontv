import type { IncomingMessage, ServerResponse } from 'node:http'
import * as webpush from 'web-push'
import { viewerOf } from './auth.ts'
import { adminKey, config } from './config.ts'
import { admin } from './jellyfinAdmin.ts'
import { profilePrefsOf } from './profiles.ts'
import { language } from './settings.ts'
import { load, save, type Subscription } from './store.ts'

/**
 * "New episode" on the phone and the computer: web push. A profile turns it on in Settings (the
 * browser's subscription comes here); every few minutes the server looks for episodes added to
 * Jellyfin, and tells each profile of those of the shows it watches (has seen an episode of, or
 * keeps on its list) and may see. Several of one show at once are one notice.
 */

const CHECK_MS = Number(process.env.ZONTV_PUSH_CHECK_MS ?? 10 * 60_000)
const LOOK_BACK = 200
const SEEN_KEPT = 5000

function keys() {
  const state = load()
  if (!state.vapid) {
    state.vapid = webpush.generateVAPIDKeys()
    save()
  }
  return state.vapid
}

async function body(req: IncomingMessage): Promise<unknown> {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 10_000) throw new Error('too long')
  }
  return JSON.parse(raw)
}

const json = (res: ServerResponse, status: number, value?: unknown) => {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  if (value === undefined) return void res.end()
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(value))
}

/** /zontv/push/key: the server's public key, which a browser subscribes with. */
export function servePushKey(_req: IncomingMessage, res: ServerResponse): void {
  if (!adminKey()) return json(res, 404)
  json(res, 200, { key: keys().publicKey })
}

/** /zontv/push/subscribe and /unsubscribe: this browser's subscription, for the signed-in profile. */
export async function servePushChange(req: IncomingMessage, res: ServerResponse, on: boolean): Promise<void> {
  const who = await viewerOf(req)
  if (!who) return json(res, 401)
  let sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  try {
    sub = (await body(req)) as typeof sub
  } catch {
    return json(res, 400)
  }
  const endpoint = typeof sub.endpoint === 'string' && /^https:\/\//.test(sub.endpoint) ? sub.endpoint : undefined
  if (!endpoint) return json(res, 400)
  const state = load()
  state.subscriptions = state.subscriptions.filter((s) => s.endpoint !== endpoint)
  if (on) {
    const { p256dh, auth } = sub.keys ?? {}
    if (typeof p256dh !== 'string' || typeof auth !== 'string') return json(res, 400)
    state.subscriptions.push({ userId: who.userId, endpoint, keys: { p256dh, auth }, added: new Date().toISOString(), ...(/^https:\/\//.test(req.headers.origin ?? '') && { origin: req.headers.origin }) })
  }
  save()
  json(res, 204)
}

/** /zontv/push/status?endpoint=…: whether this browser is subscribed for this profile. */
export async function servePushStatus(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const who = await viewerOf(req)
  if (!who) return json(res, 401)
  const endpoint = new URL(req.url ?? '/', 'http://x').searchParams.get('endpoint')
  json(res, 200, { on: load().subscriptions.some((s) => s.endpoint === endpoint && s.userId === who.userId) })
}


interface Episode {
  Id: string
  Name?: string
  SeriesId?: string
  SeriesName?: string
  ParentIndexNumber?: number
  IndexNumber?: number
}

/** Whether a profile follows a show: has watched an episode of it, or keeps it on its list. */
async function follows(userId: string, seriesId: string): Promise<boolean> {
  const series = await admin<{ UserData?: { IsFavorite?: boolean } }>(`Items/${seriesId}?userId=${userId}`).catch(() => undefined)
  if (!series) return false
  if (series.UserData?.IsFavorite) return true
  const played = await admin<{ TotalRecordCount?: number }>(`Items?userId=${userId}&ParentId=${seriesId}&Recursive=true&IncludeItemTypes=Episode&IsPlayed=true&Limit=1&EnableImages=false`)
  return (played.TotalRecordCount ?? 0) > 0
}

/** Of these episodes, the ones the profile may see (a child's profile sees fewer). */
async function visible(userId: string, ids: string[]): Promise<Set<string>> {
  const { Items } = await admin<{ Items?: { Id: string }[] }>(`Items?userId=${userId}&Ids=${ids.join(',')}&EnableImages=false`)
  return new Set((Items ?? []).map((i) => i.Id))
}

const WORDS = {
  en: { episode: 'E', one: 'New episode', many: (n: number, from: string, to: string) => `${n} new episodes · ${from} to ${to}` },
  de: { episode: 'F', one: 'Neue Folge', many: (n: number, from: string, to: string) => `${n} neue Folgen · ${from} bis ${to}` },
}

/** The profile's own language, else the household's. */
async function wordsFor(userId: string) {
  const chosen = (await profilePrefsOf(userId).catch(() => undefined))?.language
  return WORDS[chosen ?? (language().startsWith('de') ? 'de' : 'en')]
}

const code = (e: Episode, letter: string) => (e.ParentIndexNumber != null && e.IndexNumber != null ? `S${e.ParentIndexNumber}:${letter}${e.IndexNumber}` : '')

async function send(sub: Subscription, payload: object): Promise<boolean> {
  const { publicKey, privateKey } = keys()
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), {
      // The push services want a contact; one is only made up where no address was ever known.
      vapidDetails: { subject: config.publicUrl ?? sub.origin ?? 'mailto:zontv@example.com', publicKey, privateKey },
      TTL: 24 * 60 * 60,
      urgency: 'normal',
    })
    return true
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode
    // The browser has dropped it (signed out, notifications turned off): forget it.
    if (status === 404 || status === 410) return false
    console.error('push:', status ?? (err as Error).message)
    return true
  }
}

let checking = false

/** One look for new episodes, and the notices for them. */
export async function checkNewEpisodes(): Promise<void> {
  if (checking || !adminKey()) return
  checking = true
  try {
    const state = load()
    const { Items } = await admin<{ Items?: Episode[] }>(
      `Items?Recursive=true&IncludeItemTypes=Episode&SortBy=DateCreated&SortOrder=Descending&Limit=${LOOK_BACK}&EnableImages=false&EnableUserData=false&IsVirtualItem=false`,
    )
    const seen = new Set(state.seenEpisodes)
    // The first look only learns what's there: nothing old is announced.
    const first = state.seenEpisodes.length === 0
    const fresh = (Items ?? []).filter((e) => !seen.has(e.Id) && e.SeriesId)
    state.seenEpisodes = [...state.seenEpisodes, ...fresh.map((e) => e.Id)].slice(-SEEN_KEPT)
    save()
    if (first || !fresh.length || !state.subscriptions.length) return

    const bySeries = new Map<string, Episode[]>()
    for (const e of fresh) bySeries.set(e.SeriesId!, [...(bySeries.get(e.SeriesId!) ?? []), e])
    const users = [...new Set(state.subscriptions.map((s) => s.userId))]
    const gone = new Set<string>()
    for (const userId of users) {
      const words = await wordsFor(userId)
      for (const [seriesId, episodes] of bySeries) {
        if (!(await follows(userId, seriesId))) continue
        const shown = await visible(userId, episodes.map((e) => e.Id))
        const theirs = episodes.filter((e) => shown.has(e.Id)).sort((a, b) => (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) || (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0))
        if (!theirs.length) continue
        const one = theirs.length === 1 ? theirs[0] : undefined
        const payload = {
          title: theirs[0]!.SeriesName ?? '',
          body: one ? [words.one, code(one, words.episode), one.Name].filter(Boolean).join(' · ') : words.many(theirs.length, code(theirs[0]!, words.episode), code(theirs.at(-1)!, words.episode)),
          image: `/jellyfin/Items/${seriesId}/Images/Thumb?maxWidth=720&quality=85`,
          url: `/title/${seriesId}`,
          tag: `series-${seriesId}`,
        }
        for (const sub of state.subscriptions.filter((s) => s.userId === userId)) if (!(await send(sub, payload))) gone.add(sub.endpoint)
      }
    }
    if (gone.size) {
      state.subscriptions = state.subscriptions.filter((s) => !gone.has(s.endpoint))
      save()
    }
  } catch (err) {
    console.error('push: check:', (err as Error).message)
  } finally {
    checking = false
  }
}

/** The watch: a first look a minute after start, then every few minutes. */
export function watchNewEpisodes(): void {
  if (!adminKey()) return console.log('push: no JELLYFIN_API_KEY, no notices of new episodes')
  setTimeout(() => void checkNewEpisodes(), Math.min(60_000, CHECK_MS))
  setInterval(() => void checkNewEpisodes(), CHECK_MS).unref()
}
