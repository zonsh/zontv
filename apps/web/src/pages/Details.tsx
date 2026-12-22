import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button, Display, Empty, EmptyMedia, EmptyTitle, Eyebrow, Heading, Progress, Skeleton, toast } from '@zonsh/ui'
import { useQueryClient } from '@tanstack/react-query'
import { CheckIcon, FilmIcon, PlusIcon } from 'licht-icons/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Backdrop, HeroArt } from '../components/Backdrop'
import { EpisodeStill } from '../components/EpisodeStill'
import { LoadError, QueryError } from '../components/ErrorBoundary'
import { Meta } from '../components/Meta'
import { Overview } from '../components/Overview'
import { PlayButton } from '../components/PlayButton'
import { Row } from '../components/Row'
import { SeasonPicker } from '../components/SeasonPicker'
import { TitleMenu } from '../components/TitleActions'
import { Preview, PreviewSound } from '../components/Preview'
import { TrailerButton } from '../components/Trailer'
import { TitleLogo } from '../components/TitleLogo'
import { WatchedMark } from '../components/WatchedMark'
import { useT } from '../i18n'
import { progressPercent, runtime } from '../lib/format'
import { setFavourite } from '../lib/actions'
import { FLUSH_PROGRESS, PAGE_FOOT } from '../lib/page'
import { refreshFavourites, useEpisodes, useItem, useSeasons, useSeriesNextUp, useSimilar } from '../lib/queries'
import { watchPath } from '../lib/routes'
import { onRowKeyDown, settle } from '../lib/rovingFocus'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { PORTRAIT_PHONE, useMediaQuery } from '../lib/useMediaQuery'
import { shownSeason } from '@zontv/core'

const GUTTER = 'px-6 sm:px-10 lg:px-16'

export function Details() {
  const t = useT()
  const { id } = useParams()
  const { data: item, error, refetch, isFetching } = useItem(id)
  const similar = useSimilar(id)
  const stacked = useMediaQuery(PORTRAIT_PHONE)
  const [previewing, setPreviewing] = useState(false)
  useDocumentTitle(item?.Name ?? undefined)

  // A refetch that fails (after the player, on a reconnect) keeps the page it had: ConnectionNotice
  // says the connection is down.
  if (error && !item) return <QueryError error={error} onRetry={() => refetch()} retrying={isFetching} />
  if (!item) return <DetailsSkeleton stacked={stacked} />
  const cast = peopleNamed(item.People, 'Actor').slice(0, 5)
  const directors = peopleNamed(item.People, 'Director')

  return (
    <main className={PAGE_FOOT}>
      {/* As Apple's: the picture fills the screen, and a compact block at its bottom left says what
          it is. The cast sits at the bottom right. */}
      <section className={`relative flex pb-14 ${stacked ? 'pt-[44vw]' : 'min-h-[88vh] items-end pt-32 short:pt-24'} ${GUTTER}`}>
        <Backdrop stacked={stacked}>
          <HeroArt item={item} />
          <Preview key={item.Id} itemId={item.Id ?? undefined} delay={2000} onPlaying={setPreviewing} />
        </Backdrop>
        <PreviewSound visible={previewing} className={`absolute right-6 sm:right-10 lg:right-16 ${stacked ? 'top-[calc(env(safe-area-inset-top)+4.5rem)]' : 'top-24'}`} />
        <div className="relative max-w-xl">
          <TitleHeading item={item} stacked={stacked} />
          <Meta item={item} />
          {item.Taglines?.[0] && <p className="mt-4 text-17 font-medium text-foreground short:hidden">{item.Taglines[0]}</p>}
          <Overview text={item.Overview} />
          {/* On a phone, Play across the row and My list in the "…" menu, which has it anyway. */}
          <div className="mt-7 flex items-center gap-3 max-sm:[&>:first-child]:grow sm:flex-wrap short:mt-5">
            <PlayButton item={item} />
            <MyListButton item={item} className="max-sm:hidden" />
            <TrailerButton item={item} />
            <TitleMenu item={item} large />
          </div>
          <dl className="mt-7 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-14 lg:hidden">
            {!!cast.length && <Credit label={t.title.cast} names={cast} />}
            {!!directors.length && <Credit label={t.title.director} names={directors} />}
          </dl>
        </div>
        {/* On a wide screen the people stand apart, at the picture's bottom right. */}
        <dl className="absolute right-16 bottom-14 hidden max-w-sm grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-14 lg:grid">
          {!!cast.length && <Credit label={t.title.cast} names={cast} />}
          {!!directors.length && <Credit label={t.title.director} names={directors} />}
        </dl>
      </section>

      <div className="space-y-16">
        {item.Type === 'Series' && <Episodes series={item} />}
        <Row title={t.title.moreLikeThis} items={similar.data} loading={similar.isPending} />
      </div>
    </main>
  )
}

/**
 * The page while its title loads, in the layout it will have: the wide hero's block, or on a phone
 * held upright the picture with the heading's box, the facts, the overview and Play below it, where
 * they will be, so nothing jumps when the title comes.
 */
function DetailsSkeleton({ stacked }: { stacked: boolean }) {
  if (!stacked) return <Skeleton shape="item" className="h-[75vh] min-h-120 rounded-none" />
  return (
    <main aria-busy className={PAGE_FOOT}>
      <section className={`relative pt-[44vw] pb-12 ${GUTTER}`}>
        <Skeleton shape="item" className="absolute inset-x-0 top-0 h-[44vw] rounded-none" />
        <div className="relative max-w-2xl">
          <Skeleton shape="item" className="mb-6 h-20 w-3/5 short:mb-4 short:h-16" />
          <Skeleton className="w-40 text-12" />
          <Skeleton lines={2} className="text-body mt-3" />
          <Skeleton shape="button" className="mt-8 min-h-(--control-h-lg) w-full short:mt-5" />
        </div>
      </section>
    </main>
  )
}

/** The names of a title's people of one kind, in the server's order; one without a name is left out. */
function peopleNamed(people: BaseItemDto['People'], kind: NonNullable<BaseItemDto['People']>[number]['Type']): string[] {
  return people?.flatMap((p) => (p.Type === kind && p.Name ? [p.Name] : [])) ?? []
}

function Credit({ label, names }: { label: string; names: string[] }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      {/* One line on a phone, the rest cut off. */}
      <dd className="min-w-0 text-foreground max-sm:truncate">{names.join(', ')}</dd>
    </>
  )
}

/**
 * The page's heading: the title's logo where it has one that loads, else its name. Stacked on a
 * phone the text flows down from the picture, so the logo's box is kept from the start and
 * nothing below it jumps when it arrives.
 */
function TitleHeading({ item, stacked }: { item: BaseItemDto; stacked: boolean }) {
  return (
    <TitleLogo
      item={item}
      as="h1"
      className={stacked ? 'mb-6 flex h-20 items-end short:mb-4 short:h-16' : undefined}
      imgClassName={
        stacked
          ? 'max-h-full max-w-[80%] object-contain object-bottom-left'
          : 'mb-5 max-h-28 max-w-[70%] object-contain object-left short:mb-4 short:max-h-16'
      }
      fallback={
        <Display dir="auto" className="mb-5">
          {item.Name}
        </Display>
      }
    />
  )
}

/** The same as the "…" menu's My list, as a button beside Play, its change shown at once. */
function MyListButton({ item, className }: { item: BaseItemDto; className?: string }) {
  const t = useT()
  const qc = useQueryClient()
  // The item says, so the "…" menu's change shows here too; a press shows at once until the
  // item has been read again.
  const [pressed, setPressed] = useState<boolean>()
  const saved = pressed ?? !!item.UserData?.IsFavorite

  const toggle = async () => {
    const next = !saved
    setPressed(next)
    try {
      await setFavourite(item, next)
    } catch {
      // Back to what the item says at once (offline a refresh would wait for the network), and
      // the item asked again in case the change went through after all.
      setPressed(undefined)
      toast.error(t.actions.failed)
      void refreshFavourites(qc)
      return
    }
    await refreshFavourites(qc)
    setPressed(undefined)
  }

  return (
    // A round button with its sign alone, as Apple's: its name is said, and shown on pointing.
    <Button variant="secondary" size="icon" onClick={toggle} aria-pressed={saved} aria-label={t.title.myList} title={t.title.myList} className={`size-(--control-h-lg) ${className ?? ''}`}>
      {saved ? <CheckIcon /> : <PlusIcon />}
    </Button>
  )
}

function Episodes({ series }: { series: BaseItemDto }) {
  const t = useT()
  const seasons = useSeasons(series.Id)
  const nextUp = useSeriesNextUp(series.Id)
  // The season is part of the page's address, so coming back (from the player, say) finds the
  // one that was open; without one, it's where the show is being watched.
  const [params, setParams] = useSearchParams()
  const chosen = params.get('season') ?? undefined
  // A show with one season (most anime) opens on it at once: Next Up can't point anywhere else.
  const activeSeason = shownSeason(seasons.data, chosen, { pending: nextUp.isPending, data: nextUp.data })
  const openSeason = (seasonId: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('season', seasonId)
        return next
      },
      { replace: true },
    )
  useEffect(() => {
    if (seasons.data && activeSeason && activeSeason !== chosen) openSeason(activeSeason)
  })
  const episodes = useEpisodes(series.Id, activeSeason)
  const season = seasons.data?.find((s) => s.Id === activeSeason)
  const list = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => settle(list.current), [episodes.data])
  const watched = episodes.data?.filter((e) => e.UserData?.Played).length ?? 0

  // Without seasons there's no season to ask for episodes: say why, rather than wait for ever.
  // Only with none at all: a background refetch that fails keeps the list it showed.
  if (seasons.isError && !seasons.data)
    return (
      <section className={GUTTER}>
        <Heading level={3} as="h2" className="mb-6">
          {t.title.episodes}
        </Heading>
        <LoadError error={seasons.error} onRetry={() => seasons.refetch()} retrying={seasons.isFetching} className="py-12" />
      </section>
    )
  if (seasons.data?.length === 0)
    return (
      <section className={GUTTER}>
        <Heading level={3} as="h2" className="mb-6">
          {t.title.episodes}
        </Heading>
        <Empty className="py-12">
          <EmptyMedia variant="icon">
            <FilmIcon />
          </EmptyMedia>
          <EmptyTitle>{t.title.noEpisodes}</EmptyTitle>
        </Empty>
      </section>
    )

  return (
    <section className={GUTTER}>
      {/* On a phone one row: the heading, and the season picker taking what's left (no count). */}
      <div className="mb-6 flex items-center justify-between gap-4 sm:flex-wrap sm:items-end">
        <div className="flex shrink-0 flex-col gap-2">
          <Heading level={3} as="h2">
            {t.title.episodes}
          </Heading>
          {episodes.isPending ? (
            <Eyebrow as="div" className="max-sm:hidden">
              <Skeleton className="w-28" />
            </Eyebrow>
          ) : (
            !!episodes.data?.length && <Eyebrow className="max-sm:hidden">{t.actions.watchedCount(watched, episodes.data.length)}</Eyebrow>
          )}
        </div>
        {/* The whole season at once: seen, or not. */}
        {(seasons.data?.length ?? 0) > 1 ? (
          <SeasonPicker seasons={seasons.data!} value={activeSeason} onChange={openSeason}>
            {season && <TitleMenu item={season} />}
          </SeasonPicker>
        ) : (
          season && <TitleMenu item={season} />
        )}
      </div>
      {/* Only where there's no list to keep: a failed refetch leaves the one shown. */}
      {episodes.isError && !episodes.data && <LoadError error={episodes.error} onRetry={() => episodes.refetch()} retrying={episodes.isFetching} className="py-12" />}
      {/* A season whose folder is in before its episodes are: said, not an empty list. */}
      {episodes.data?.length === 0 && (
        <Empty className="py-12">
          <EmptyMedia variant="icon">
            <FilmIcon />
          </EmptyMedia>
          <EmptyTitle>{t.title.noEpisodes}</EmptyTitle>
        </Empty>
      )}
      {/* A shelf, as Apple's: one tab stop, Left and Right move between the episodes (lib/rovingFocus). */}
      <ol
        ref={list}
        data-roving-row
        onKeyDown={onRowKeyDown}
        hidden={(episodes.isError && !episodes.data) || episodes.data?.length === 0}
        className="no-scrollbar -mx-6 flex snap-x gap-3 overflow-x-auto overflow-y-hidden scroll-px-6 px-6 py-2 sm:-mx-10 sm:gap-4 sm:scroll-px-10 sm:px-10 lg:-mx-16 lg:scroll-px-16 lg:px-16"
      >
        {episodes.data
          ? episodes.data.map((ep) => <EpisodeRow key={ep.Id} episode={ep} />)
          : // As many as the season has, so what follows the list is already where it will be.
            Array.from({ length: Math.min(season?.ChildCount || 4, 30) }, (_, i) => <EpisodeRowSkeleton key={i} />)}
      </ol>
    </section>
  )
}

/** An episode's card while it loads, at its size. */
function EpisodeRowSkeleton() {
  return (
    <li aria-hidden className={EPISODE_CARD}>
      <Skeleton shape="item" className="aspect-video w-full rounded-(--cover-radius)" />
    </li>
  )
}

/** An episode card's width: two and a peek on a phone, about four and a half on a laptop. */
const EPISODE_CARD = 'w-[78vw] shrink-0 snap-start sm:w-80 lg:w-88 2xl:w-96'

/**
 * An episode as Apple shows it: its still, and on it, over a fade, its number, name, story and
 * length. Its menu sits in the corner, beside the link rather than in it.
 */
function EpisodeRow({ episode }: { episode: BaseItemDto }) {
  const t = useT()
  const progress = progressPercent(episode)
  return (
    // A long season is hundreds of cards: those off screen skip layout and paint.
    <li className={`relative ${EPISODE_CARD} [contain-intrinsic-size:auto_200px] [content-visibility:auto]`}>
      <Link to={watchPath(episode)} tabIndex={-1} data-roving-item data-card="" className="group/ep block outline-none">
        <EpisodeStill episode={episode} play="size-6" className="w-full" data-card-art>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 via-black/60 to-transparent px-3.5 pt-12 pb-3 pr-11">
            <p className="text-11 font-semibold tracking-[0.06em] text-white/70 uppercase">{t.title.episodeLabel(episode.IndexNumber ?? 0)}</p>
            <p className="truncate text-15 font-semibold text-white">
              <bdi>{episode.Name}</bdi>
            </p>
            {episode.Overview && <p className="mt-0.5 line-clamp-2 text-13 leading-snug text-white/75">{episode.Overview}</p>}
            <p className="mt-1 text-12 font-medium text-white/70">{runtime(episode.RunTimeTicks, t)}</p>
          </div>
          {episode.UserData?.Played && <WatchedMark />}
          {/* Flush along the still's bottom edge, as on a title's card. */}
          {progress != null && <Progress value={progress} aria-label={t.title.watched} className={FLUSH_PROGRESS} />}
        </EpisodeStill>
      </Link>
      <div className="absolute right-1.5 bottom-1.5 text-white">
        <TitleMenu item={episode} />
      </div>
    </li>
  )
}
