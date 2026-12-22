import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button, Skeleton } from '@zonsh/ui'
import { InfoIcon } from 'licht-icons/react'
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '../i18n'
import { titlePath } from '../lib/routes'
import { BillboardArt, TitleInfo } from './Billboard'
import { PlayTitle } from './PlayTitle'
import { focus, useBack, useInitialFocus, useSpot } from './spatial'
import { TvRow, type CardShape } from './TvRow'
import { useSettled } from './useSettled'

/** Where the rows start under a featured title, and where the row in view stands once one has the focus. */
const ROWS_TOP = 780
const ROW_AT = 600

export interface RowSpec {
  key: string
  /** A row without a title continues the one above it (a grid's next line). */
  title?: string
  items: BaseItemDto[] | undefined
  loading: boolean
  shape?: CardShape
  /** A Top 10: each poster with its place beside it. */
  ranked?: boolean
  plays?: boolean
}

/**
 * A page of rows on a TV (Home, Films, Shows, My list): one title large at the top, the rows under
 * it. In the rows the title at the top is the one with the focus, and the row in view stands just
 * under it while those above slide away. With a `featured` title, the page opens on it and its
 * Play; Up from the first row comes back to it, and so does Back.
 */
export function TvRowsPage({
  title,
  featured,
  featuredPending,
  rows,
  empty,
}: {
  title: string
  featured?: BaseItemDto
  /** The featured title is still on its way: the page waits for it before taking the focus. */
  featuredPending?: boolean
  rows: RowSpec[]
  empty?: ReactNode
}) {
  const shownRows = rows.filter((r) => r.loading || r.items?.length)
  const spot = useSpot()
  // Coming back: the title the page was left on, where its row is there at once (still cached).
  const [focused, setFocused] = useState(() => shownRows.find((r) => r.key === spot?.row)?.items?.find((item) => item.Id === spot?.item))
  // The row in view, by name (rows can still come in above it) and where it was; null: the featured
  // title has the focus. Until the focus moves, the featured title where there is one, as it comes
  // in, or the row the page was left in.
  const [moved, setMoved] = useState<{ key: string; index: number } | null | undefined>(() =>
    focused && spot ? { key: spot.row, index: shownRows.findIndex((r) => r.key === spot.row) } : undefined,
  )
  const found = moved ? shownRows.findIndex((r) => r.key === moved.key) : -1
  const row = !moved ? (featured ? -1 : 0) : found < 0 ? Math.min(moved.index, shownRows.length - 1) : found

  const [listEl, setListEl] = useState<HTMLDivElement | null>(null)
  const [tops, setTops] = useState<number[]>([])
  useLayoutEffect(() => {
    if (!listEl) return
    const measure = () => setTops([...listEl.querySelectorAll<HTMLElement>(':scope > [data-tv-row]')].map((r) => r.offsetTop))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(listEl)
    return () => watch.disconnect()
  }, [listEl])

  const hero = row < 0 && !!featured
  // The title shown at the top, settled a moment after the focus stops: a quick run along a row
  // doesn't load every picture on the way.
  const shown = useSettled(hero ? featured : (focused ?? featured ?? shownRows.find((r) => r.items?.length)?.items?.[0]), 160)
  const play = useRef<HTMLButtonElement>(null)
  // With a featured title, once it's drawn (`shown` settles a moment after it arrives): before, its
  // Play isn't there yet and the first row's card took the focus.
  const ready = !featuredPending && (featured ? !!shown : shownRows.some((r) => r.items?.length))
  useInitialFocus(ready, spot)

  // Back to the featured title (Up from the first row, or Back from any): its buttons come back
  // with it, and Play takes the focus once they're there.
  const toHero = useRef(false)
  const backToHero = useCallback(() => {
    if (!featured || row < 0) return false
    toHero.current = true
    setMoved(null)
    return true
  }, [featured, row])
  useLayoutEffect(() => {
    if (!toHero.current || !hero) return
    toHero.current = false
    focus(play.current)
  }, [hero])
  useBack(backToHero)

  // The row with the focus left the page (Because you watched, once something else was watched):
  // the one in its place takes it.
  const gone = !!moved && found < 0
  useLayoutEffect(() => {
    if (gone && document.activeElement === document.body) focus(listEl?.querySelectorAll('[data-tv-row]')[row]?.querySelector<HTMLElement>('[data-tv-card]'))
  }, [gone, row, listEl])

  const slide = hero ? 0 : ROW_AT - ROWS_TOP - (tops[Math.max(0, row)] ?? 0)
  const nothing = !shownRows.length && rows.every((r) => !r.loading)

  return (
    <main
      className="absolute inset-0"
      data-tv-wait={ready || nothing ? undefined : ''}
      onKeyDown={(e) => {
        // Up from the first row: the featured title above it.
        if (e.key !== 'ArrowUp' || row !== 0 || !featured) return
        const first = listEl?.querySelector('[data-tv-row]')
        if (!first?.contains(document.activeElement)) return
        e.preventDefault()
        backToHero()
      }}
    >
      <h1 className="sr-only">{title}</h1>
      <BillboardArt item={shown} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-linear-to-t from-black via-black/80 to-transparent" />

      <section className="absolute top-[calc(132px+var(--tv-top))] left-(--tv-gutter) w-[900px]">
        {shown ? (
          // Each new title rises in softly over the last, rather than swapping in place.
          <>
            <div key={shown.Id} className="animate-[tv-info-in_420ms_var(--ease-glide)]">
              <TitleInfo item={shown} lines={hero ? 3 : 2} />
            </div>
            {/* Outside the title that changes: the focus on Play survives the title settling. */}
            {hero && featured && <HeroButtons item={featured} playRef={play} />}
          </>
        ) : nothing ? (
          empty
        ) : (
          <div>
            <Skeleton shape="item" className="mb-7 h-[120px] w-[460px]" />
            <Skeleton className="w-80 text-18" />
            <Skeleton lines={3} className="mt-5 w-[700px] text-22" />
          </div>
        )}
      </section>

      <div ref={setListEl} data-tv-slide className="absolute inset-x-0 flex flex-col gap-8" style={{ top: ROWS_TOP, transform: `translateY(${slide}px)` }}>
        {shownRows.map((spec, i) => (
          <TvRow
            key={spec.key}
            name={spec.key}
            title={spec.title}
            items={spec.items}
            loading={spec.loading}
            shape={spec.shape}
            ranked={spec.ranked}
            plays={spec.plays}
            onFocusItem={(item) => {
              setMoved({ key: spec.key, index: i })
              setFocused(item)
            }}
            // The rows above the one in view make way for the title at the top.
            className={!hero && i < row ? 'opacity-0' : ''}
          />
        ))}
      </div>
    </main>
  )
}

/** Play and More info under the featured title. */
function HeroButtons({ item, playRef }: { item: BaseItemDto; playRef: React.RefObject<HTMLButtonElement | null> }) {
  const t = useT()
  const navigate = useNavigate()
  return (
    <div data-tv-group="row" className="mt-9 flex gap-4">
      <PlayTitle item={item} buttonRef={playRef} />
      <Button size="lg" variant="secondary" data-tv-focus onClick={() => navigate(titlePath(item.Id))}>
        <InfoIcon />
        {t.title.moreInfo}
      </Button>
    </div>
  )
}
