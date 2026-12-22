import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button, Heading } from '@zonsh/ui'
import { ChevronLeftIcon, ChevronRightIcon } from 'licht-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router'
import { useT } from '../i18n'
import { describeProblem } from '../lib/errors'
import { upcomingEpisodesQuery } from '../lib/queries'
import { serverName } from '../lib/session'
import { onRowKeyDown, settle } from '../lib/rovingFocus'
import { useDragScroll } from '../lib/useDragScroll'
import { useFailures, useFocusHeadingOnLeave } from '../lib/useLoadFailure'
import { useRowMemory } from '../lib/useScrollMemory'
import { Card, CardSkeleton, RankedCard } from './Card'
import { lazyPart } from './LazyPart'

// A card's panel, with its menu: loaded as the pointer first reaches a card that opens one.
const { Part: CardPeek, preload: loadPeek } = lazyPart(() => import('./CardPeek').then((m) => m.CardPeek))

/** What a card's panel lists, and how long a click waits for it. */
const PEEK_EPISODES = 3
const PEEK_WAIT_MS = 250
/** How close to an end of the row counts as there (a snapped row can stop a fraction short). */
const END_PX = 2

interface RowProps {
  title: string
  items: BaseItemDto[] | undefined
  loading?: boolean
  href?: string
  /** A click opens the card in place, with play and what comes next, instead of the title's page. */
  peek?: boolean
  /** What a library has just added: an episode in it is a new one, and its card says so. */
  fresh?: boolean
  /** The row's own request failed: with nothing to show, it says so in a line and offers another try. */
  error?: unknown
  onRetry?: () => void
  /** The failed request is being asked again (the query's isFetching). */
  retrying?: boolean
  /** A Top 10: each title with its place, large, beside its poster. */
  ranked?: boolean
}

/**
 * Whether the row is scrolled all the way to either end, for its arrows: the one pointing past an
 * end is off. `size` changes as the cards arrive (the row can mount only then).
 */
function useScrollEnds(row: RefObject<HTMLElement | null>, size: number | undefined) {
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(true)
  useEffect(() => {
    const el = row.current
    if (!el) return
    const update = () => {
      setAtStart(el.scrollLeft <= END_PX)
      setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - END_PX)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    // A wider window can fit the whole row.
    const resize = new ResizeObserver(update)
    resize.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      resize.disconnect()
    }
  }, [row, size])
  return { atStart, atEnd }
}

export function Row({ title, items, loading, href, peek, fresh, error, onRetry, retrying, ranked }: RowProps) {
  const t = useT()
  const scroller = useRef<HTMLDivElement>(null)
  const rowRef = useDragScroll(scroller)
  useRowMemory(title, scroller, !!items?.length)
  const { atStart, atEnd } = useScrollEnds(scroller, items?.length)
  const [open, setOpen] = useState<{ item: BaseItemDto; card: HTMLElement }>()
  // A second click on the open card asks the panel to go back into it, animated.
  const [closeRequest, setCloseRequest] = useState(0)
  const qc = useQueryClient()
  // The row's one tab stop, kept on a card that is still there as the cards change.
  useLayoutEffect(() => settle(scroller.current), [items])

  // The panel opens at its full size in one movement: what it lists is loaded as the pointer
  // reaches the card, and a click waits a moment for it (no longer: then placeholders hold the space).
  // One handler each for all the row's cards, so scrolling the row (its arrows' state) builds none again.
  const prefetch = useCallback(
    (item: BaseItemDto) => {
      void loadPeek().catch(() => undefined)
      void qc.prefetchQuery(upcomingEpisodesQuery(item, PEEK_EPISODES))
    },
    [qc],
  )
  const openId = open?.item.Id
  // Each click counted: a click's wait that ends after a later click (whose card was quicker to
  // load, or which closed the panel) opens nothing over the card the viewer moved on to.
  const clicks = useRef(0)
  const toggle = useCallback(
    async (item: BaseItemDto, card: HTMLElement) => {
      const mine = ++clicks.current
      if (openId === item.Id) return setCloseRequest((n) => n + 1)
      const ready = Promise.all([loadPeek(), item.Type === 'Episode' && qc.prefetchQuery(upcomingEpisodesQuery(item, PEEK_EPISODES))])
      await Promise.race([ready.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, PEEK_WAIT_MS))])
      if (mine === clicks.current) setOpen({ item, card })
    },
    [openId, qc],
  )
  if (error && !items?.length) return <RowError title={title} error={error} onRetry={onRetry} retrying={retrying} />
  if (!loading && !items?.length) return null

  const scroll = (dir: 1 | -1) => {
    const el = scroller.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' })
  }

  return (
    <section data-row={title} className="group/row">
      <div className="mb-2 px-6 sm:mb-3 sm:px-10 lg:px-16">
        <Heading level={4} as="h2">
          {href ? (
            // As Apple's: the row's name leads to all of it, a chevron after it saying so.
            <Link to={href} className="group/see focus-ring inline-flex items-center gap-1 rounded-item">
              {title}
              <ChevronRightIcon className="size-5 text-muted-foreground transition-transform duration-(--duration) group-hover/see:translate-x-0.5 group-hover/see:text-foreground" aria-hidden />
              <span className="sr-only">, {t.rows.seeAll}</span>
            </Link>
          ) : (
            title
          )}
        </Heading>
      </div>
      <div className="relative">
        <div
          ref={rowRef}
          data-roving-row
          onKeyDown={onRowKeyDown}
          // Room above and below for a card lifted by the pointer, which the scrolling box would clip.
          className="no-scrollbar flex snap-x gap-2 overflow-x-auto overflow-y-hidden py-4 -my-4 sm:gap-2.5 scroll-px-6 px-6 sm:scroll-px-10 sm:px-10 lg:scroll-px-16 lg:px-16"
        >
          {items && ranked
            ? items.map((item, i) => <RankedCard key={item.Id} item={item} rank={i + 1} />)
            : items
            ? items.map((item) => (
                <Card
                  key={item.Id}
                  item={item}
                  open={open?.item.Id === item.Id}
                  onOpen={peek ? toggle : undefined}
                  inContinue={peek}
                  newEpisode={fresh && item.Type === 'Episode'}
                  onPrefetch={peek ? prefetch : undefined}
                />
              ))
            : Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />)}
        </div>
        {/* For a mouse, at the row's edges as it is pointed at: the keyboard has the arrow keys on the cards. */}
        <RowArrow side="left" label={t.rows.scrollLeft(title)} hidden={atStart} onClick={() => scroll(-1)} />
        <RowArrow side="right" label={t.rows.scrollRight(title)} hidden={atEnd} onClick={() => scroll(1)} />
      </div>
      {open && (
        <CardPeek
          key={open.item.Id}
          item={open.item}
          card={open.card}
          closeRequest={closeRequest}
          // Only this card's panel: another may have opened while this one was closing.
          onClose={() => setOpen((now) => (now?.item.Id === open.item.Id ? undefined : now))}
          onFail={() => setOpen(undefined)}
        />
      )}
    </section>
  )
}

/** A strip over a row's edge, the width of the page's margin, that scrolls it a screen on. */
function RowArrow({ side, label, hidden, onClick }: { side: 'left' | 'right'; label: string; hidden: boolean; onClick: () => void }) {
  const Icon = side === 'left' ? ChevronLeftIcon : ChevronRightIcon
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      disabled={hidden}
      onClick={onClick}
      className={`absolute inset-y-0 z-3 hidden w-10 items-center justify-center text-white opacity-0 transition-opacity duration-(--duration) disabled:invisible mouse:flex mouse:group-hover/row:opacity-100 lg:w-16 ${
        side === 'left' ? 'left-0 bg-gradient-to-r' : 'right-0 bg-gradient-to-l'
      } from-black/80 to-transparent hover:from-black/95`}
    >
      {/* The drawing grows inside its box: the box scaled, it hopped a fraction of a pixel at the end. */}
      <Icon className="size-8 overflow-visible *:origin-center *:transition-[scale] *:duration-(--duration) *:[transform-box:view-box] hover:*:scale-125" aria-hidden />
    </button>
  )
}

/**
 * A row that didn't load: its heading, why in a line, and another try, rather than vanishing. As
 * LoadError: `retrying` shows the try under way, a second failure is said again, and one that works
 * puts the focus on the row's heading, which the row with its titles keeps.
 */
function RowError({ title, error, onRetry, retrying }: { title: string; error: unknown; onRetry?: () => void; retrying?: boolean }) {
  const t = useT()
  const root = useRef<HTMLDivElement>(null)
  const failures = useFailures(retrying)
  // The row's own heading, the one in its place once the titles are in (a row that came back empty
  // has none, and the focus is left be).
  useFocusHeadingOnLeave(root, () => document.querySelector<HTMLElement>(`section[data-row="${CSS.escape(title)}"] h2`), { later: true })
  return (
    <section className="px-6 sm:px-10 lg:px-16">
      <Heading level={4} as="h2" className="mb-3 sm:mb-4">
        {title}
      </Heading>
      <div ref={root} role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <p key={failures}>{describeProblem(error, t, { server: serverName() })}</p>
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry} loading={retrying} loadingLabel={t.errors.retry}>
            {t.errors.retry}
          </Button>
        )}
      </div>
    </section>
  )
}
