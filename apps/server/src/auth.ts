import type { IncomingMessage } from 'node:http'
import { Jellyfin, type Api } from '@jellyfin/sdk'
import { askWho, isProfileKey, notePerson, profileOf } from './accounts.ts'
import { clientFields, forwarded } from './clientHeader.ts'
import { config } from './config.ts'

/** Who is asking: a Jellyfin user, and an Api that asks Jellyfin as their own app does. */
export interface Viewer {
  userId: string
  name: string
  api: Api
}

/** How long a sign-in Jellyfin has confirmed is taken on trust. */
const TRUSTED_MS = 10 * 60_000
const trusted = new Map<string, { viewer: Viewer; until: number }>()

/**
 * The asking app as Jellyfin knows it: its client, device and token, so what the server asks on
 * its behalf comes from the same device (no extra device in the server's list).
 */
function apiFor(req: IncomingMessage): { api: Api; token: string } | undefined {
  const f = clientFields(req)
  // A video element sends no header: its address carries the token, as Jellyfin's streams' do.
  const inAddress = [...new URLSearchParams(req.url?.split(/\?(.*)/s)[1])].find(([name]) => /^api_?key$/i.test(name))?.[1]
  const token = f.Token ?? (req.headers['x-emby-token'] ? String(req.headers['x-emby-token']) : inAddress)
  if (!token) return undefined
  const jellyfin = new Jellyfin({
    clientInfo: { name: f.Client ?? 'ZonTV', version: f.Version ?? '0' },
    deviceInfo: { name: f.Device ?? 'ZonTV', id: f.DeviceId ?? 'zontv-server' },
  })
  return { api: jellyfin.createApi(config.jellyfin, token), token }
}

/** The request's user, if their sign-in was confirmed lately: at once, without asking Jellyfin. */
export function knownViewer(req: IncomingMessage): string | undefined {
  const token = apiFor(req)?.token
  const known = token ? trusted.get(token) : undefined
  return known && known.until > Date.now() ? known.viewer.userId : undefined
}

/** Profile keys' sign-ins Jellyfin confirmed lately, by their Jellyfin key and where they were asked from. */
const confirmed = new Map<string, number>()

/**
 * Whether the profile a ZonTV key opens may still in: Jellyfin is asked now and then, as with a
 * Jellyfin key, so a password changed there or a user switched off ends it here too. While Jellyfin
 * doesn't answer, what ZonTV has by itself goes on.
 */
async function stillIn(req: IncomingMessage, token: string): Promise<boolean> {
  const key = `${token} ${forwarded(req)['x-forwarded-for'] ?? ''}`
  const now = Date.now()
  if ((confirmed.get(key) ?? 0) > now) return true
  const user = await askWho(req, token)
  if (user === 'away') return true
  if (typeof user === 'string') return (confirmed.delete(key), false)
  await notePerson(user)
  if (confirmed.size > 5_000) for (const [k, until] of confirmed) if (until <= now) confirmed.delete(k)
  confirmed.set(key, now + TRUSTED_MS)
  return true
}

/**
 * The signed-in user making the request, as Jellyfin knows them (Users/Me with their own sign-in),
 * or undefined. With a ZonTV profile key (accounts.ts) the profile it opens; with a Jellyfin key
 * (an app not on ZonTV's accounts), whoever Jellyfin says it is.
 */
export async function viewerOf(req: IncomingMessage): Promise<Viewer | undefined> {
  const asked = apiFor(req)
  if (!asked) return undefined
  // A ZonTV profile key: the profile it opens, asking Jellyfin with that profile's own key.
  if (isProfileKey(asked.token)) {
    const profile = await profileOf(asked.token)
    if (!profile || !(await stillIn(req, profile.jellyfin))) return undefined
    const api = new Jellyfin({ clientInfo: asked.api.clientInfo, deviceInfo: asked.api.deviceInfo }).createApi(config.jellyfin, profile.jellyfin)
    const viewer = { userId: profile.person, name: profile.name, api }
    // The request goes on to Jellyfin with the Jellyfin key: known by that one (userData's passedOn).
    trusted.set(profile.jellyfin, { viewer, until: Date.now() + TRUSTED_MS })
    return viewer
  }
  const known = trusted.get(asked.token)
  if (known && known.until > Date.now()) return { ...known.viewer, api: asked.api }
  try {
    const res = await fetch(new URL('/Users/Me', config.jellyfin), {
      headers: { Authorization: asked.api.authorizationHeader },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return undefined
    const me = (await res.json()) as { Id: string; Name: string }
    const viewer = { userId: me.Id, name: me.Name, api: asked.api }
    trusted.set(asked.token, { viewer, until: Date.now() + TRUSTED_MS })
    return viewer
  } catch {
    return undefined
  }
}
