import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button, Skeleton, toast } from '@zonsh/ui'
import { useQueryClient } from '@tanstack/react-query'
import { shownSeason } from '@zontv/core'
import { CheckIcon, PlusIcon } from 'licht-icons/react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { useT } from '../i18n'
import { setFavourite } from '../lib/actions'
import { seasonName } from '../lib/format'
import { refreshFavourites, useEpisodes, useItem, useSeasons, useSeriesNextUp, useSimilar } from '../lib/queries'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { BillboardArt, TitleInfo } from './Billboard'
import { focus, useBack, useInitialFocus, useSpot } from './spatial'
import { PlayTitle } from './PlayTitle'
import { TrailerButton } from '../components/Trailer'
import { TvRow } from './TvRow'
import { useSettled } from './useSettled'

/** Where the parts under the title start, and where the one in view stands once it has the focus. */
const PARTS_TOP = 760
const PART_AT = 590

/**
 * A title on a TV: its art and story at the top with Play, and under it a show's episodes, season by
 * season, then what is like it. The story at the top follows the focus onto an episode.
 */
export function TvDetails() {
  const t = useT()
  const { id } = useParams()
  const { data: item, error, refetch } = useItem(id)
  const similar = useSimilar(id)
  useDocumentTitle(item?.Name ?? undefined)
  // -1: the buttons; else the part of the page below them that has the focus.
  const [part, setPart] = useState(-1)
  const [episode, setEpisode] = useState<BaseItemDto>()
  const play = useRef<HTMLButtonElement>(null)
  useInitialFocus(!!item, useSpot())

  // The parts' own element, as state: they mount only once the title is in, after a placeholder.
  const [partsEl, setPartsEl] = useState<HTMLDivElement | null>(null)
  const [tops, setTops] = useState<number[]>([])
  useLayoutEffect(() => {
    const el = partsEl
    if (!el) return
    const measure = () => setTops([...el.querySelectorAll<HTMLElement>(':scope > [data-tv-part]')].map((p) => p.offsetTop))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [partsEl])

  useBack(useCallback(() => part >= 0 && (focus(play.current) || false), [part]))

  const shown = useSettled(part >= 0 && episode ? episode : item, 160)
  if (error && !item)
    return (
      <main className="absolute inset-0 flex flex-col items-start justify-center gap-6 pl-(--tv-gutter)">
        <p className="text-26">{t.errors.title}</p>
        <Button size="lg" data-tv-focus data-tv-default onClick={() => refetch()}>
          {t.errors.retry}
        </Button>
      </main>
    )
  if (!item || !shown)
    return (
      <main className="absolute inset-0">
        <div className="absolute top-[calc(132px+var(--tv-top))] left-(--tv-gutter)">
          <Skeleton shape="item" className="mb-7 h-[140px] w-[480px]" />
          <Skeleton className="w-96 text-18" />
          <Skeleton lines={3} className="mt-5 w-[720px] text-22" />
        </div>
      </main>
    )

  const top = part < 0 ? 0 : PART_AT - PARTS_TOP - (tops[part] ?? 0)
  const series = item.Type === 'Series'
  return (
    <main className="absolute inset-0">
      <BillboardArt item={item} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-linear-to-t from-black via-black/85 to-transparent" />

      <section
        className="absolute top-[calc(132px+var(--tv-top))] left-(--tv-gutter) w-[900px]"
        // Back up on the buttons (Up from the seasons, or Back): the top as it was.
        onFocusCapture={() => {
          setPart(-1)
          setEpisode(undefined)
        }}
      >
        <h1 className="sr-only">{item.Name}</h1>
        <TitleInfo item={shown} lines={part < 0 ? 3 : 2} />
        {/* Beside the story rather than in it: the story is drawn anew for each episode, and the
            buttons in it would lose the focus. Unseen while a part below has the focus, which slides
            up over their place; Up still reaches them, and they come back. */}
        <div data-tv-group="row" className={`mt-9 flex gap-4 transition-opacity duration-(--duration-glide) ${part < 0 ? '' : 'pointer-events-none opacity-0'}`}>
          <PlayTitle item={item} buttonRef={play} />
          <MyList item={item} />
          <TrailerButton item={item} tv />
        </div>
      </section>

      <div ref={setPartsEl} data-tv-slide className="absolute inset-x-0 flex flex-col gap-10" style={{ top: PARTS_TOP, transform: `translateY(${top}px)` }}>
        {series && (
          <div data-tv-part onFocusCapture={() => setPart(0)} className={part > 0 ? 'opacity-0 transition-opacity' : 'transition-opacity'}>
            <Episodes series={item} onFocusEpisode={setEpisode} />
          </div>
        )}
        <div
          data-tv-part
          onFocusCapture={() => {
            setPart(series ? 1 : 0)
            setEpisode(undefined)
          }}
        >
          <TvRow name="similar" title={t.title.moreLikeThis} items={similar.data} loading={similar.isPending} />
        </div>
      </div>
    </main>
  )
}

/** My list, its change shown at once. */
function MyList({ item }: { item: BaseItemDto }) {
  const t = useT()
  const qc = useQueryClient()
  const [pressed, setPressed] = useState<boolean>()
  const saved = pressed ?? !!item.UserData?.IsFavorite
  const toggle = async () => {
    const next = !saved
    setPressed(next)
    try {
      await setFavourite(item, next)
    } catch {
      setPressed(undefined)
      toast.error(t.actions.failed)
      return
    } finally {
      void refreshFavourites(qc)
    }
  }
  return (
    <Button size="lg" variant="secondary" data-tv-focus aria-pressed={saved} onClick={toggle}>
      {saved ? <CheckIcon /> : <PlusIcon />}
      {t.title.myList}
    </Button>
  )
}

/** A show's seasons, one to pick, and the chosen season's episodes as a row. */
function Episodes({ series, onFocusEpisode }: { series: BaseItemDto; onFocusEpisode: (episode: BaseItemDto) => void }) {
  const t = useT()
  const seasons = useSeasons(series.Id ?? undefined)
  const nextUp = useSeriesNextUp(series.Id ?? undefined)
  const [params, setParams] = useSearchParams()
  const chosen = shownSeason(seasons.data, params.get('season') ?? undefined, { pending: nextUp.isPending, data: nextUp.data })
  const episodes = useEpisodes(series.Id ?? undefined, chosen)
  const pick = (seasonId: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('season', seasonId)
        return next
      },
      { replace: true },
    )
  const many = (seasons.data?.length ?? 0) > 1
  return (
    <TvRow name="episodes" title={t.title.episodes} items={episodes.data} loading={episodes.isPending || seasons.isPending} shape="episode" onFocusItem={onFocusEpisode}>
      {many && (
        <div data-tv-group="row" data-tv-remember data-tv-start='[aria-pressed="true"]' className="mb-2 flex gap-3 pl-(--tv-gutter)">
          {seasons.data!.map((season) => {
            const current = season.Id === chosen
            return (
              <Button
                key={season.Id}
                variant={current ? 'secondary' : 'ghost'}
                data-tv-focus
                data-tv-default={current ? '' : undefined}
                aria-pressed={current}
                onClick={() => season.Id && pick(season.Id)}
              >
                {seasonName(season, t)}
              </Button>
            )
          })}
        </div>
      )}
    </TvRow>
  )
}
