import type { ActivityLogEntry, ItemCounts, SessionInfoDto, TaskInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import {
  Avatar,
  Button,
  Empty,
  EmptyDescription,
  Heading,
  Item,
  ItemContent,
  ItemTitle,
  Progress,
  Section,
  Skeleton,
  Tag,
  Timeline,
  TimelineContent,
  TimelineItem,
  TimelineTime,
  TimelineTitle,
  toast,
} from '@zonsh/ui'
import { CaptionsOffIcon, ArrowUpRightIcon, HomeIcon, KeyIcon, XCircleIcon, LockIcon, LogInIcon, MonitorIcon, VideoOffIcon, PlayIcon, PlugIcon, ShieldAlertIcon, StopIcon, UserMinusIcon, UserPlusIcon } from 'licht-icons/react'
import { Fragment, useState } from 'react'
import { Navigate } from 'react-router'
import { LoadError } from '../components/ErrorBoundary'
import { Picture } from '../components/Picture'
import { useT, type Messages } from '../i18n'
import { activityDetail, readActivity, timeAgo, type ActivityParts } from '../lib/activity'
import { scanLibraries, stopTask, useActivity, useIsAdmin, useLibraryCounts, useRunningTasks, useSessions } from '../lib/admin'
import { clock, displayTitle, episodeLabel, reasonWord, TICKS_PER_SECOND } from '../lib/format'
import { backdropImage, landscapeImage } from '../lib/images'
import { avatarUrl, useMe, useServerName } from '../lib/profile'
import { FLUSH_PROGRESS, PAGE_FOOT, PAGE_TOP } from '../lib/page'
import { useSession } from '../lib/session'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { keys, parseServerDate } from '@zontv/core'

const SECTION = 'mt-12'
/** The playbacks' grid: two to a row, one beside the activity, more on a wide screen. */
const SESSIONS = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3'
/** Wide enough for a tile across half the page on a 2× screen, or across a phone. */
const ART_WIDTH = 960

/**
 * For whoever runs the server: who is watching what and how it reaches them, what the server is
 * busy with (and a way to stop it), and a fresh look through the libraries.
 */
export function Server() {
  const t = useT()
  const admin = useIsAdmin()
  const me = useMe()
  const name = useServerName().data
  const server = useSession((s) => s.session?.serverUrl)
  // The server's name and what its libraries hold, on one small line: the page stays dense.
  const line = [name, countsLine(useLibraryCounts().data, t)].filter(Boolean).join(' · ')
  useDocumentTitle(t.server.title)
  if (me.data && !admin) return <Navigate to="/" replace />

  return (
    <main className={`mx-auto max-w-3xl px-6 ${PAGE_TOP} sm:px-10 lg:max-w-none lg:px-16 ${PAGE_FOOT}`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Heading level={2} as="h1">
            {t.server.title}
          </Heading>
          {line && <p className="mt-1 font-mono text-12 text-muted-foreground">{line}</p>}
        </div>
        {server && (
          <Button variant="secondary" nativeButton={false} render={<a href={`${server}/web/#/dashboard`} target="_blank" rel="noopener" />}>
            <ArrowUpRightIcon />
            {t.server.dashboard}
          </Button>
        )}
      </div>
      {/* Side by side on a wide screen: what is happening now on the left, the log beside it. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-x-16">
        <div className="min-w-0">
          <Watching />
          <Tasks />
        </div>
        <Activity />
      </div>
    </main>
  )
}

/** What the libraries hold, for the header's small line: "422 Filme · 243 Serien · 8.328 Folgen". */
function countsLine(counts: ItemCounts | undefined, t: Messages): string | undefined {
  if (!counts) return undefined
  const number = new Intl.NumberFormat(t.locale)
  const entries: [string, number | null | undefined][] = [
    [t.server.movies, counts.MovieCount],
    [t.server.series, counts.SeriesCount],
    [t.server.episodes, counts.EpisodeCount],
  ]
  return entries.map(([label, value]) => `${number.format(value ?? 0)} ${label}`).join(' · ')
}

function Watching() {
  const t = useT()
  const sessions = useSessions()
  return (
    <Section label={t.server.watching} className={SECTION}>
      {sessions.isError && !sessions.data ? (
        <LoadError error={sessions.error} onRetry={() => sessions.refetch()} retrying={sessions.isFetching} className="py-10" />
      ) : !sessions.data ? (
        // One tile's room in the grid the playbacks fill.
        <ul aria-hidden className={SESSIONS}>
          <li>
            <Skeleton shape="card" className="aspect-video" />
          </li>
        </ul>
      ) : sessions.data.length === 0 ? (
        <Empty className="py-10">
          <EmptyDescription>{t.server.nobody}</EmptyDescription>
        </Empty>
      ) : (
        <ul className={SESSIONS}>
          {sessions.data.map((s) => (
            <li key={s.Id}>
              <Playback session={s} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/** "ZonTV Web", not "ZonTV · ZonTV Web": the app only where the device's name doesn't say it. */
function device(session: SessionInfoDto): string {
  const { Client: app, DeviceName: name } = session
  if (app && name?.includes(app)) return name
  return [app, name].filter(Boolean).join(' · ')
}

/**
 * One playback as a tile on the title's backdrop, as the server's own dashboard shows it: who and
 * on what at the top, what and how it reaches them at the bottom, and how far they are along the
 * edge.
 */
function Playback({ session }: { session: SessionInfoDto }) {
  const t = useT()
  const item = session.NowPlayingItem!
  const state = session.PlayState
  const position = (state?.PositionTicks ?? 0) / TICKS_PER_SECOND
  const length = (item.RunTimeTicks ?? 0) / TICKS_PER_SECOND
  const art = backdropImage(item, ART_WIDTH) ?? landscapeImage(item, ART_WIDTH)
  const how = session.TranscodingInfo
  const method = state?.PlayMethod === 'Transcode' ? (how?.IsVideoDirect ? t.server.remux : t.server.transcode) : t.server.direct
  const reasons = how?.TranscodeReasons?.map((r) => reasonWord(r, t))
  const user = { Id: session.UserId, PrimaryImageTag: session.UserPrimaryImageTag }
  return (
    <div className="relative isolate flex aspect-video flex-col justify-between gap-4 overflow-hidden rounded-card bg-black p-4 text-foreground">
      {/* One the server can't send: the black tile. */}
      <Picture src={art} className="absolute inset-0 -z-10 size-full object-cover" />
      {/* Dark enough at both ends for the type, the picture left clear between. */}
      <div className="absolute inset-0 -z-10 bg-linear-to-b from-black/70 via-black/20 to-black/85" />
      <div className="flex min-w-0 items-center gap-2">
        <Avatar size="sm" name={session.UserName ?? ''} src={avatarUrl(user, 48)} />
        {/* Each name set apart (bdi): a right-to-left one keeps the " · " from being drawn into it. */}
        <span className="truncate text-13">
          <bdi className="font-medium">{session.UserName}</bdi>
          <span className="text-muted-foreground">
            {' · '}
            <bdi>{device(session)}</bdi>
          </span>
        </span>
      </div>
      <div className="min-w-0">
        <p dir="auto" className="truncate text-15 font-medium">
          {displayTitle(item)}
        </p>
        {item.Type === 'Episode' && <p className="truncate text-13 text-muted-foreground">{episodeLabel(item, t)}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Tag>{state?.IsPaused ? t.server.paused : method}</Tag>
          {how?.Bitrate ? <Tag>{t.server.bitrate(how.Bitrate)}</Tag> : null}
          {length > 0 && (
            <span className="ml-auto font-mono text-12 text-muted-foreground tabular-nums">
              {clock(position * 1000)} / {clock(length * 1000)}
            </span>
          )}
        </div>
        {reasons?.length ? <p className="mt-1.5 truncate font-mono text-12 text-muted-foreground">{reasons.join(', ')}</p> : null}
      </div>
      {length > 0 && (
        // Flush along the bottom edge, as on a title's tile.
        <Progress
          value={Math.min(100, (position / length) * 100)}
          aria-label={t.title.watched}
          className={FLUSH_PROGRESS}
        />
      )}
    </div>
  )
}

function Tasks() {
  const t = useT()
  const qc = useQueryClient()
  const tasks = useRunningTasks()
  const [scanning, setScanning] = useState(false)

  const stop = async (task: TaskInfo) => {
    try {
      await stopTask(task)
      toast.success(t.server.stopped(task.Name ?? ''))
    } catch {
      toast.error(t.actions.failed)
    }
    void qc.invalidateQueries({ queryKey: keys.admin('tasks') })
  }
  const scan = async () => {
    setScanning(true)
    try {
      await scanLibraries()
      toast.success(t.server.scanning)
    } catch {
      toast.error(t.actions.failed)
    }
    setScanning(false)
    void qc.invalidateQueries({ queryKey: keys.admin('tasks') })
  }

  return (
    <Section label={t.server.tasks} className={SECTION}>
      {tasks.isError && !tasks.data ? (
        <LoadError error={tasks.error} onRetry={() => tasks.refetch()} retrying={tasks.isFetching} className="py-10" />
      ) : !tasks.data ? (
        // Mostly nothing runs: the line that says so.
        <Skeleton className="text-15 w-40" />
      ) : tasks.data.length === 0 ? (
        <p className="text-15 text-muted-foreground">{t.server.noTasks}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {tasks.data.map((task) => (
            <li key={task.Id}>
              <Item variant="outline" className="gap-4">
                <ItemContent className="min-w-0 gap-2">
                  <ItemTitle>{task.Name}</ItemTitle>
                  <Progress value={task.CurrentProgressPercentage ?? 0} aria-label={task.Name ?? ''} />
                </ItemContent>
                <span className="font-mono text-12 text-muted-foreground tabular-nums">{Math.round(task.CurrentProgressPercentage ?? 0)} %</span>
                <Button variant="secondary" size="sm" disabled={task.State === 'Cancelling'} onClick={() => stop(task)}>
                  {t.server.stop}
                </Button>
              </Item>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <Button variant="secondary" onClick={scan} disabled={scanning}>
          {t.server.scan}
        </Button>
        <p className="mt-2 text-13 text-muted-foreground">{t.server.scanDescription}</p>
      </div>
    </Section>
  )
}

/** How many entries of the server's log show at first, and how many more each time. */
const ACTIVITY_PAGE = 25

/** The kind of each entry, as the key on the line. */
const ACTIVITY_ICONS: Record<string, typeof HomeIcon> = {
  VideoPlayback: PlayIcon,
  VideoPlaybackStopped: StopIcon,
  SessionStarted: MonitorIcon,
  SessionEnded: VideoOffIcon,
  AuthenticationSucceeded: LogInIcon,
  AuthenticationFailed: ShieldAlertIcon,
  UserLockedOut: LockIcon,
  UserPasswordChanged: KeyIcon,
  UserCreated: UserPlusIcon,
  UserDeleted: UserMinusIcon,
  PluginInstalled: PlugIcon,
  PluginUninstalled: PlugIcon,
  PluginUpdated: PlugIcon,
  ScheduledTaskFailed: XCircleIcon,
  SubtitleDownloadFailure: CaptionsOffIcon,
}

/** What happened on the server, the newest first, as its dashboard lists it. */
function Activity() {
  const t = useT()
  const [limit, setLimit] = useState(ACTIVITY_PAGE)
  const activity = useActivity(limit)
  const entries = activity.data?.Items ?? []
  const total = activity.data?.TotalRecordCount ?? 0
  return (
    <Section label={t.server.activity} className={SECTION}>
      {activity.isError && !activity.data ? (
        <LoadError error={activity.error} onRetry={() => activity.refetch()} retrying={activity.isFetching} className="py-10" />
      ) : !activity.data ? (
        <Timeline aria-hidden aria-label={t.server.activity}>
          {Array.from({ length: ACTIVITY_PAGE }, (_, i) => (
            <TimelineItem key={i}>
              <TimelineTitle render={<div />}>
                <Skeleton className={i % 3 ? 'w-3/4' : 'w-1/2'} />
              </TimelineTitle>
              <Skeleton className="text-xs leading-6 w-10" />
            </TimelineItem>
          ))}
        </Timeline>
      ) : entries.length === 0 ? (
        <p className="text-15 text-muted-foreground">{t.server.noActivity}</p>
      ) : (
        <Timeline aria-label={t.server.activity}>
          {entries.map((entry) => (
            <ActivityEntry key={entry.Id} entry={entry} />
          ))}
        </Timeline>
      )}
      {total > entries.length && (
        <Button variant="secondary" className="mt-6" disabled={activity.isFetching} onClick={() => setLimit(limit + ACTIVITY_PAGE)}>
          {t.server.more}
        </Button>
      )}
    </Section>
  )
}

function ActivityEntry({ entry }: { entry: ActivityLogEntry }) {
  const t = useT()
  const Icon = ACTIVITY_ICONS[entry.Type ?? '']
  const severity = entry.Severity === 'Error' || entry.Severity === 'Critical' ? 'destructive' : entry.Severity === 'Warning' ? 'warning' : undefined
  const detail = activityDetail(entry, t)
  // Seven decimals not every browser reads (core's parseServerDate); unreadable, no tooltip.
  const at = parseServerDate(entry.Date)
  return (
    <TimelineItem icon={Icon ? <Icon /> : undefined} status={severity}>
      <TimelineTitle>
        <ActivitySentence entry={entry} />
      </TimelineTitle>
      {entry.Date && (
        <TimelineTime dateTime={entry.Date} title={Number.isNaN(at) ? undefined : new Date(at).toLocaleString(t.locale)}>
          {timeAgo(entry.Date, t)}
        </TimelineTime>
      )}
      {detail && (
        <TimelineContent>
          <p className="m-0 font-mono text-12 text-muted-foreground">{detail}</p>
        </TimelineContent>
      )}
    </TimelineItem>
  )
}

/** The entry in the interface language with who it was in bold; else the server's sentence as it is. */
function ActivitySentence({ entry }: { entry: ActivityLogEntry }) {
  const t = useT()
  const read = readActivity(entry)
  if (!read) return <>{entry.Name}</>
  return (
    <>
      {t.server.events[read.kind].split(/(\{\w+\})/).map((piece, i) => {
        const name = piece.match(/^\{(\w+)\}$/)?.[1] as keyof ActivityParts | undefined
        if (!name) return piece
        return name === 'user' ? <strong key={i}>{read.parts.user}</strong> : <Fragment key={i}>{read.parts[name]}</Fragment>
      })}
    </>
  )
}
