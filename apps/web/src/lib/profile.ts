import type { Api } from '@jellyfin/sdk'
import type { UserConfiguration, UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useLanguage, type Language } from '../i18n'
import { DEFAULT_PREFERENCES, usePreferences, useTrackMemory, type Preferences } from './preferences'
import { deleteUserImage, IMAGE_QUALITY, keys, fetchProfilePrefs, meOptions, mergeTrackChoice, pinHash, profilePrefsOptions, type ProfilePrefs, rememberTrackChoice, prefChanges, type TrackChoice, userImageUrl, withTrackChoice, writeProfilePrefs } from '@zontv/core'
import { setOwnPin } from './accounts'
import { asker, clientFor, getApi, onAccounts, useSession, userId, viewer } from './session'
import { quietly } from './errors'
import { askNow, queryClient } from './queryClient'
import { store, stored } from './deviceStorage'

/** The signed-in user, as one query: for the page, and for the start of a play (the account's limit). */
export function meQuery(user: string | undefined) {
  return queryOptions({ ...meOptions(getApi, user), enabled: !!user })
}

/** The signed-in user: name, profile picture, server-side preferences. */
export function useMe() {
  return useQuery(meQuery(useSession((s) => s.session?.userId)))
}

/** The server's own name ("homeserver"), as its dashboard sets it. */
export function useServerName() {
  return useQuery({
    queryKey: keys.serverName(),
    staleTime: Infinity,
    queryFn: async () => (await getSystemApi(getApi()).getPublicSystemInfo()).data.ServerName ?? '',
  })
}

/** The profile picture at about this size, or nothing when the user has none (initials show). */
export function avatarUrl(user: UserDto | undefined, size: number, api?: Api): string | undefined {
  if (!user?.PrimaryImageTag) return undefined
  // Another profile's, or one before anyone is watching, through a client for that server.
  return userImageUrl(api ?? getApi(), user, { maxWidth: size, quality: IMAGE_QUALITY })
}

/** A picture as Jellyfin takes it: the bytes in base64 as the body, the type as Content-Type. */
async function base64(blob: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  return url.slice(url.indexOf(',') + 1)
}

export async function uploadAvatar(picture: Blob): Promise<void> {
  const api = getApi()
  await api.axiosInstance.post(`${api.basePath}/UserImage`, await base64(picture), {
    params: { userId: userId() },
    headers: { 'Content-Type': picture.type, Authorization: api.authorizationHeader },
  })
}

export async function removeAvatar(): Promise<void> {
  await deleteUserImage(getApi(), userId())
}

/** Refetch the user, so the new picture shows everywhere. */
export function useRefreshMe() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: keys.me.all() })
}

// ZonTV's own settings live in the user's display preferences on the server, under its own
// client name: they follow the profile to every device, and other Jellyfin apps leave them alone.
// What's stored there, and how it's written, is core's (profilePrefs.ts), shared with the app.

/**
 * The profile's stored settings, one query as on the phone: sign-in, the PIN and the player's
 * remembered tracks read the same answer. Current for a minute (the app's default), so a track
 * chosen on another device meanwhile shows with the next play after that, in a tab long open too.
 */
function profilePrefsQuery(user: string | undefined) {
  return queryOptions<ProfilePrefs>(profilePrefsOptions(viewer, user))
}

/** Whose settings this browser holds: another profile starts from its own, not these. */
const OWNER = 'zontv.settingsOwner'

function takeOver(user: string) {
  // Without storage nothing is kept between visits anyway.
  const owner = stored(OWNER)
  store(OWNER, user)
  if (owner === user) return
  usePreferences.getState().set(DEFAULT_PREFERENCES)
  useTrackMemory.setState({ shows: {} })
}

/**
 * Picks up ZonTV's settings from the profile when someone signs in (on another device, say), or
 * switches to another profile here: each has its own, never the last one's.
 */
export function useProfileSettings() {
  const user = useSession((s) => s.session?.userId)
  const qc = useQueryClient()
  useEffect(() => {
    if (!user) return
    takeOver(user)
    let current = true
    qc.fetchQuery(profilePrefsQuery(user))
      .then((prefs) => {
        if (!current) return
        if (prefs.language) useLanguage.getState().setLanguage(prefs.language)
        const changes: Partial<Preferences> = {}
        if (prefs.skipIntros !== undefined) changes.skipIntros = prefs.skipIntros
        if (prefs.subtitleSize) changes.subtitleSize = prefs.subtitleSize
        usePreferences.getState().set(changes)
        // Kept in this browser too: the player falls back on it when the profile can't be read.
        const memory = useTrackMemory.getState()
        for (const [show, choice] of Object.entries(prefs.tracks)) memory.set(show, choice)
      })
      .catch(quietly('reading the remembered tracks'))
    return () => {
      current = false
    }
  }, [user, qc])
}

function writePreferences(changes: Record<string, string>): Promise<void> {
  return writeProfilePrefs(viewer(), changes)
}

/** Changes the language here at once, and on the profile for the other devices. */
export async function saveLanguage(language: Language): Promise<void> {
  useLanguage.getState().setLanguage(language)
  await writePreferences(prefChanges.language(language))
}

/** Takes a show out of "Continue watching" until an episode of it is watched after now. */
export async function hideFromContinue(seriesId: string): Promise<void> {
  await writePreferences(prefChanges.hide(seriesId))
}

export { pinHash }

/** Sets this profile's PIN, or takes it away (null). */
export async function savePin(pin: string | null): Promise<void> {
  const { session } = useSession.getState()
  // On ZonTV's accounts the server keeps it, and checks it.
  if (session && onAccounts(session)) return setOwnPin(asker(session.accessToken), pin)
  await writePreferences(prefChanges.pin(pin ? pinHash(userId(), pin) : null))
}

/** This profile's PIN hash, if it has one (on ZonTV's accounts, only that it has). */
export function usePin() {
  const user = useSession((s) => s.session?.userId)
  return useQuery({ ...profilePrefsQuery(user), enabled: !!user, select: (prefs) => prefs.pin ?? null })
}

/** Another profile's PIN hash, read with that profile's own sign-in on this device. */
export async function pinOf(server: string, token: string, user: string): Promise<string | null> {
  return (await fetchProfilePrefs({ api: clientFor(server, token), userId: user })).pin ?? null
}

/**
 * The audio and subtitles remembered for a show, for the player's start: the profile's (the
 * cached answer, or asked again once it's a minute old; offline, the cached one), else this
 * browser's copy when the profile can't be read.
 */
export async function rememberedTracks(show: string | null | undefined): Promise<TrackChoice | undefined> {
  if (!show) return undefined
  try {
    return (await askNow(queryClient, profilePrefsQuery(userId()))).tracks[show]
  } catch {
    return useTrackMemory.getState().shows[show]
  }
}

/** Remembers what was chosen in a show, here and on the profile, for its next episodes on any device. */
export async function saveTrackChoice(show: string, change: TrackChoice): Promise<void> {
  // Here at once, for the next episode's start (the cached profile, and this browser's copy for
  // when it can't be read); on the profile, merged with what it holds then, not with this tab's
  // copy: another device may have chosen the subtitles meanwhile.
  useTrackMemory.getState().set(show, mergeTrackChoice(useTrackMemory.getState().shows[show], change))
  queryClient.setQueryData(profilePrefsQuery(userId()).queryKey, (prefs) => withTrackChoice(prefs, show, change))
  await rememberTrackChoice(viewer(), show, change)
}

/** How each playback setting is stored: core's, the one definition of what the profile holds. */
const preferenceChange: { [K in keyof Preferences]: (value: Preferences[K]) => Record<string, string> } = {
  skipIntros: prefChanges.skipIntros,
  subtitleSize: prefChanges.subtitleSize,
}

/** The same for ZonTV's playback settings. */
export async function savePreference<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void> {
  usePreferences.getState().set({ [key]: value })
  await writePreferences(preferenceChange[key](value))
}

/**
 * Configuration writes, one after another, as core's writeProfilePrefs does with ZonTV's own: each
 * reads what the server holds at that moment, so none sends a copy another write has outdated.
 */
let configuring: Promise<unknown> = Promise.resolve()

/**
 * Changes Jellyfin's own playback settings for the user (languages, subtitles, autoplay), which
 * every Jellyfin app follows. Shown at once; put back if the server says no.
 *
 * The server replaces the whole configuration with what it's sent, so the change is merged into
 * the configuration read fresh just before, not into this tab's cached copy: a setting changed in
 * another Jellyfin app since the page opened would otherwise be put back silently.
 */
export function useSaveConfiguration() {
  const qc = useQueryClient()
  return async (changes: Partial<UserConfiguration>) => {
    // The key useMe reads, from the builder rather than typed out again: a key of another shape
    // would change an entry nobody shows.
    const key = meQuery(userId()).queryKey
    const shown = qc.getQueryData<UserDto>(key)
    // Not loaded (or failed to): nothing to change it from. Said, rather than a change that
    // seems to go through and is gone.
    if (!shown) throw new Error('The profile is not loaded')
    // A refetch of the profile under way would land after the change shown here, and turn it back
    // on screen until the next one.
    await qc.cancelQueries({ queryKey: key })
    qc.setQueryData<UserDto>(key, (me) => me && { ...me, Configuration: { ...me.Configuration, ...changes } })
    let before = shown.Configuration ?? {}
    const write = configuring.then(async () => {
      const users = getUserApi(getApi())
      try {
        const fresh = (await users.getCurrentUser()).data.Configuration ?? {}
        before = fresh
        await users.updateUserConfiguration({ userId: userId(), userConfiguration: { ...fresh, ...changes } })
      } catch (error) {
        // Only this change's settings put back, as the server holds them: another change made
        // meanwhile stays on screen.
        const undo = Object.fromEntries(Object.keys(changes).map((name) => [name, before[name as keyof UserConfiguration]]))
        qc.setQueryData<UserDto>(key, (me) => me && { ...me, Configuration: { ...me.Configuration, ...undo } })
        throw error
      }
    })
    configuring = write.catch(() => undefined)
    await write
  }
}
