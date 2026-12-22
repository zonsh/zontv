import type { ActivityLogEntry } from '@jellyfin/sdk/lib/generated-client/models'
import { parseServerDate } from '@zontv/core'
import type { Messages } from '../i18n'

export type ActivityKind = keyof Messages['server']['events']
/** The names an entry's sentence is made of: who, what, and on which device (or from where). */
export type ActivityParts = Partial<Record<'user' | 'item' | 'device', string>>

/**
 * The server writes each entry as one English sentence, in its own language at the time. Of the
 * kinds it writes, these sentences are taken apart so ZonTV can say them in the interface language,
 * with who it was in bold. A title can hold " on ", so the device is what follows the last one.
 */
const SENTENCES: Record<string, [ActivityKind, RegExp]> = {
  VideoPlayback: ['playing', /^(?<user>.+?) is playing (?<item>.+) on (?<device>.+?)$/],
  VideoPlaybackStopped: ['finished', /^(?<user>.+?) has finished playing (?<item>.+) on (?<device>.+?)$/],
  SessionStarted: ['online', /^(?<user>.+?) is online from (?<device>.+)$/],
  SessionEnded: ['offline', /^(?<user>.+?) has disconnected from (?<device>.+)$/],
  AuthenticationSucceeded: ['signedIn', /^(?<user>.+?) successfully authenticated$/],
  AuthenticationFailed: ['signInFailed', /^Failed login attempt from (?<user>.+)$/],
  UserPasswordChanged: ['passwordChanged', /^Password has been changed for user (?<user>.+)$/],
  UserCreated: ['userCreated', /^User (?<user>.+) has been created$/],
  UserDeleted: ['userDeleted', /^User (?<user>.+) has been deleted$/],
  UserLockedOut: ['lockedOut', /^User (?<user>.+) has been locked out$/],
  PluginInstalled: ['pluginInstalled', /^(?<item>.+) was installed$/],
  PluginUninstalled: ['pluginUninstalled', /^(?<item>.+) was uninstalled$/],
  PluginUpdated: ['pluginUpdated', /^(?<item>.+) was updated$/],
  ScheduledTaskFailed: ['taskFailed', /^(?<item>.+) failed$/],
  SubtitleDownloadFailure: ['subtitlesFailed', /^Subtitles failed to download from (?<device>.+) for (?<item>.+)$/],
}

/** What an entry says, taken apart; nothing for a sentence of a kind (or language) not known here. */
export function readActivity(entry: ActivityLogEntry): { kind: ActivityKind; parts: ActivityParts } | undefined {
  const known = entry.Type ? SENTENCES[entry.Type] : undefined
  const parts = known && entry.Name?.match(known[1])?.groups
  return parts ? { kind: known[0], parts } : undefined
}

/** The short line under an entry ("IP address: …", "Version …") in the interface language. */
export function activityDetail(entry: ActivityLogEntry, t: Messages): string | undefined {
  const text = entry.ShortOverview ?? undefined
  const ip = text?.match(/^IP address: (.+)$/)
  return ip?.[1] ? t.server.ipAddress(ip[1]) : text
}

/** "now", "5 min ago", "yesterday", then the date: how long ago something happened, as people say it. */
export function timeAgo(date: string, t: Messages): string {
  const at = parseServerDate(date)
  // A date nobody can read: nothing, rather than Intl's RangeError taking the page down.
  if (Number.isNaN(at)) return ''
  const seconds = (Date.now() - at) / 1000
  const say = new Intl.RelativeTimeFormat(t.locale, { numeric: 'auto', style: 'short' })
  if (seconds < 45) return say.format(0, 'second')
  if (seconds < 3600) return say.format(-Math.max(1, Math.round(seconds / 60)), 'minute')
  if (seconds < 86400) return say.format(-Math.round(seconds / 3600), 'hour')
  if (seconds < 7 * 86400) return say.format(-Math.round(seconds / 86400), 'day')
  return new Intl.DateTimeFormat(t.locale, { day: 'numeric', month: 'short' }).format(at)
}
