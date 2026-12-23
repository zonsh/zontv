import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Badge, Progress, Skeleton } from '@zonsh/ui'
import { memo, useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link } from 'react-router'
import { landscapeImage, posterImage } from '../lib/images'
import { detailsPath, titlePath } from '../lib/routes'
import { useT } from '../i18n'
import { cardLine, displayTitle, progressPercent } from '../lib/format'
import { useCardMenu } from '../lib/cardMenu'
import { FLUSH_PROGRESS } from '../lib/page'
import { Cover } from './Cover'
import { HoverPop } from './HoverPop'
import { Preview } from './Preview'
import { WatchedMark } from './WatchedMark'

/** A tile's width: five and a peek of the next to a row on a laptop, two and a peek on a phone. */
const TILE = 'w-[42vw] shrink-0 snap-start sm:w-64 lg:w-56 xl:w-60 2xl:w-72'
/** Wide enough for the largest tile on a 2× screen. */
export const ART_WIDTH = 800
/** Half that, for phones and small tiles: a screen takes the smallest that's still sharp on it. */
const SMALL_ART_WIDTH = 400
/** How wide a tile shows at each breakpoint (TILE), so the browser can pick between the two. */
const ART_SIZES = '(min-width: 1536px) 18rem, (min-width: 1280px) 15rem, (min-width: 1024px) 14rem, (min-width: 640px) 16rem, 42vw'

interface CardProps {
  item: BaseItemDto
  /** Open the card in place (CardPeek) instead of going to the title's page. One handler for every card of a row, told which. */
  onOpen?: (item: BaseItemDto, card: HTMLElement) => void
  /** Load what opening shows, as the pointer or focus reaches the card. */
  onPrefetch?: (item: BaseItemDto) => void
  open?: boolean
  /** It sits in "Continue watching": its menu can take it out. */
  inContinue?: boolean
  /** An episode just added: its own picture alone would pass for any episode's. */
  newEpisode?: boolean
}

/**
 * A 16:9 media tile. Artwork is a cover: square, its own fill, a hairline edge. Memoised: a row
 * holds dozens, and a page builds them again only where a card's own props changed.
 */
export const Card = memo(function Card({ item, onOpen, onPrefetch, open, inContinue, newEpisode }: CardProps) {
  const t = useT()
  const img = landscapeImage(item, ART_WIDTH)
  const small = landscapeImage(item, SMALL_ART_WIDTH)
  const progress = progressPercent(item)
  const sub = cardLine(item, t)
  const menu = useCardMenu(item, inContinue)
  // Its focus is the card's own (index.css, data-card): seen from a sofa. No text selection or
  // callout on a long press, which opens its menu instead.
  // With a mouse, a card in a row of titles carries no text under it: the picture speaks, and
  // pointing at it lifts it and shows its name and line (index.css, data-card-lift). Continue
  // watching keeps its lines: which episode, how far.
  const lift = !inContinue
  // A mouse resting on it a moment: the picture turns into the title's clip, as on Netflix.
  const [resting, setResting] = useState(false)
  const rest = {
    onPointerEnter: (e: PointerEvent) => e.pointerType === 'mouse' && setResting(true),
    onPointerLeave: () => setResting(false),
  }
  const className = `group/card relative block text-left outline-none select-none [-webkit-touch-callout:none] ${TILE}`

  const body = (
    <>
      <Cover
        data-card-art
        src={img}
        srcSet={small && `${small} ${SMALL_ART_WIDTH}w, ${img} ${ART_WIDTH}w`}
        sizes={ART_SIZES}
        aspect="aspect-video"
        zoom="group-hover/card:scale-[1.03]"
        fallback={displayTitle(item)}
      >
        {newEpisode && <Badge className="absolute top-2 left-2 h-5.5 rounded-full px-2.5 text-12 font-semibold shadow-sm sm:h-6.5 sm:px-3 sm:text-13">{t.rows.newEpisode}</Badge>}
        {item.UserData?.Played && <WatchedMark />}
        {progress != null && (
          // Flush along the picture's bottom edge (FLUSH_PROGRESS).
          // Shown only: the card's name ends with how far it is (below), not starts with it.
          <Progress
            value={progress}
            aria-hidden
            className={FLUSH_PROGRESS}
          />
        )}
        {lift && resting && <Preview itemId={(item.Type === 'Episode' ? item.SeriesId : item.Id) ?? undefined} delay={1200} />}
        {lift && (
          <span aria-hidden data-card-info className="pointer-events-none absolute inset-x-0 bottom-0 hidden flex-col bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pt-10 pb-2.5 mouse:flex">
            <span dir="auto" className="truncate text-15 font-semibold text-white">
              {displayTitle(item)}
            </span>
            {sub && <span className="truncate text-13 text-white/75">{sub}</span>}
          </span>
        )}
      </Cover>
      <p dir="auto" className={`mt-2 truncate text-sm text-foreground sm:mt-3 sm:text-15 ${lift ? 'mouse:sr-only' : ''}`}>
        {displayTitle(item)}
      </p>
      {/* Always there, a line high even when empty (a film with no year), as in CardSkeleton and beside it. */}
      <p className={`mt-0.5 min-h-[1lh] truncate text-13 text-muted-foreground ${lift ? 'mouse:sr-only' : ''}`}>
        {/* Read as "Paprika, 2006", not "Paprika 2006". */}
        {sub && <span className="sr-only">, </span>}
        {sub}
      </p>
      {progress != null && <span className="sr-only">, {t.title.percentWatched(Math.round(progress))}</span>}
    </>
  )
  // One tab stop per row (Row, lib/rovingFocus): the arrow keys move between its cards.
  const shared = { ...menu, tabIndex: -1, 'data-roving-item': '', 'data-card': '', 'data-card-lift': lift ? '' : undefined, className }

  // Right click, the context-menu key or a long press: what can be done with it, without
  // opening it (the page's one menu, CardMenu).
  return onOpen ? (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(e) => onOpen(item, e.currentTarget)}
      onPointerEnter={(e) => {
        rest.onPointerEnter(e)
        onPrefetch?.(item)
      }}
      onPointerLeave={rest.onPointerLeave}
      onFocus={() => onPrefetch?.(item)}
      {...shared}
      onPointerDown={(e) => {
        onPrefetch?.(item)
        menu.onPointerDown(e)
      }}
    >
      {body}
    </button>
  ) : (
    <Link to={detailsPath(item)} {...shared} {...rest}>
      {body}
    </Link>
  )
})

/** A card while it loads, at the card's exact size: picture, title, the line under it. */
export function CardSkeleton() {
  return (
    <div className={TILE}>
      <Skeleton shape="item" className="aspect-video rounded-(--cover-radius)" />
      <Skeleton className="mt-2 text-sm sm:mt-3 sm:text-15 w-3/4" />
      <Skeleton className="mt-0.5 text-13 w-1/4" />
    </div>
  )
}

/**
 * A place in a Top 10: its number, large and drawn in outline, with the title's poster leaning on
 * it. Lifted by the pointer like the other cards.
 */
/** How long a pointer rests on a poster before the panel grows out of it, and lingers after it leaves. */
const POP_MS = 550
const LINGER_MS = 120

export const RankedCard = memo(function RankedCard({ item, rank }: { item: BaseItemDto; rank: number }) {
  const t = useT()
  const menu = useCardMenu(item)
  // Netflix's: rested on, a landscape panel with the title's clip grows over the poster (HoverPop).
  const [anchor, setAnchor] = useState<HTMLElement>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const enter = (el: HTMLElement) => {
    clearTimeout(timer.current)
    if (!anchor) timer.current = setTimeout(() => setAnchor(el), POP_MS)
  }
  const keep = () => clearTimeout(timer.current)
  const leave = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setAnchor(undefined), LINGER_MS)
  }
  const close = useCallback(() => {
    clearTimeout(timer.current)
    setAnchor(undefined)
  }, [])
  const small = posterImage(item, 240)
  const large = posterImage(item, 480)
  // The panel beside the link, not in it: what's pressed in it is its own, not the poster's.
  return (
    <>
      <Link
        to={titlePath(item.Id)}
        {...menu}
        tabIndex={-1}
        data-roving-item=""
        data-card=""
        data-card-lift=""
        aria-label={`${t.rows.rank(rank)}: ${displayTitle(item)}`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && enter(e.currentTarget.querySelector<HTMLElement>('[data-card-art]') ?? e.currentTarget)}
        onPointerLeave={leave}
        className={`group/card relative flex shrink-0 snap-start items-end outline-none select-none [-webkit-touch-callout:none] ${rank >= 10 ? 'w-[62vw] sm:w-[17.75rem] xl:w-[19rem]' : 'w-[48vw] sm:w-56 xl:w-60'}`}
      >
        {/* The number in a box of its own, right against the poster, which leans over its edge. The
            tenth's has two figures: a wider card for it, the poster as large as the others'. */}
        <span
          aria-hidden
          className={`relative flex shrink-0 translate-y-[0.08em] justify-end font-body leading-none font-extrabold text-background [-webkit-text-stroke:3px_rgb(255_255_255/0.5)] ${
            rank >= 10 ? '-mr-[4%] w-[54.3%] text-[7.25rem] tracking-[0.01em] sm:text-[8.75rem] xl:text-[9.5rem]' : '-mr-[5%] w-[42%] text-[8rem] tracking-[-0.04em] sm:text-[10.5rem]'
          }`}
        >
          {rank}
        </span>
        <Cover
          data-card-art
          src={small}
          srcSet={small && `${small} 240w, ${large} 480w`}
          sizes="(min-width: 640px) 10rem, 28vw"
          aspect="aspect-[2/3]"
          zoom=""
          className={`shrink-0 ${rank >= 10 ? 'w-[49.7%]' : 'w-[63%]'}`}
          fallback={displayTitle(item)}
        />
      </Link>
      {anchor && <HoverPop item={item} anchor={anchor} onEnter={keep} onLeave={leave} onClose={close} />}
    </>
  )
})
