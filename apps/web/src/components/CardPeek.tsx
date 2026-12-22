import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button, Eyebrow, Heading, Item, ItemContent, ItemTitle, Progress, Skeleton } from '@zonsh/ui'
import { ChevronRightIcon, PlayIcon } from 'licht-icons/react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { useT } from '../i18n'
import { cardLine, displayTitle, progressPercent, runtime, timeLeft } from '../lib/format'
import { landscapeImage } from '../lib/images'
import { usePlay } from '../lib/play'
import { useUpcomingEpisodes } from '../lib/queries'
import { FLUSH_PROGRESS } from '../lib/page'
import { detailsPath, watchPath } from '../lib/routes'
import { ART_WIDTH } from './Card'
import { EpisodeStill } from './EpisodeStill'
import { Picture } from './Picture'
import { PlayButton } from './PlayButton'
import { Preview, PreviewSound } from './Preview'
import { TitleMenu } from './TitleActions'

const MIN_WIDTH = 360
const MAX_WIDTH = 480
const GROWTH = 1.5
const EDGE = 16
const MOTION_MS = 220
/** How many of the next episodes it lists (the row loads as many ahead). */
const UPCOMING = 3

interface Props {
  item: BaseItemDto
  /** The card it opened from: it grows out of the card's picture and shrinks back into it. */
  card: HTMLElement
  /** Counts up when the card is clicked again: the panel goes back into it. */
  closeRequest: number
  onClose: () => void
}

/** The card's picture: what the panel grows out of and shrinks back into. */
function cardArt(card: HTMLElement) {
  return (card.querySelector('[data-card-art]') ?? card).getBoundingClientRect()
}

/** The panel's width and left edge (page coordinates): its picture centred over the card's. */
function horizontal(card: HTMLElement) {
  const art = cardArt(card)
  const width = Math.min(Math.max(art.width * GROWTH, MIN_WIDTH), MAX_WIDTH, window.innerWidth - EDGE * 2)
  const left = Math.min(Math.max(art.left + art.width / 2 - width / 2, EDGE), window.innerWidth - EDGE - width)
  return { left: left + window.scrollX, width }
}

/** The part of the window the panel may use: under the fixed header, above the bottom edge (or a phone's tabs). */
function band() {
  const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
  const tabs = document.querySelector<HTMLElement>('[data-tabbar]')
  const floor = tabs?.offsetHeight ? tabs.getBoundingClientRect().top : window.innerHeight
  return { top: Math.max(header, 0) + EDGE, bottom: floor - EDGE }
}

/**
 * Where the panel's top goes (page coordinates), for a panel this tall: its picture centred on
 * the card's, then moved into the window — all of it where it fits, otherwise its top, so it reads
 * from the start and the page scrolls to the rest. Rather than scroll the page away from the card
 * that was clicked, the panel grows upward from it.
 */
function vertical(card: HTMLElement, width: number, height: number) {
  const art = cardArt(card)
  const { top: bandTop, bottom: bandBottom } = band()
  let top = art.top + art.height / 2 - (width * 9) / 16 / 2
  if (top + height > bandBottom) top = bandBottom - height
  return Math.max(top, bandTop) + window.scrollY
}

/**
 * The transform that lays the panel over the card's picture, from the panel's layout box (page
 * coordinates). Measured from layout, not from the screen, so a panel caught mid-animation (React
 * runs effects twice in development) is placed the same way.
 */
function overCard(card: HTMLElement, box: { left: number; top: number; width: number }) {
  const art = cardArt(card)
  const dx = art.left - (box.left - window.scrollX)
  const dy = art.top - (box.top - window.scrollY)
  return `translate(${dx}px, ${dy}px) scale(${art.width / box.width})`
}

/**
 * While it moves, only the panel's picture shows: at the card it is exactly the card's picture,
 * and the rest of the panel unrolls beneath it (rolls up when closing). Generous on the other sides,
 * so the panel's shadow isn't cut off.
 */
function pictureOnly(panel: HTMLElement, width: number) {
  return `inset(-48px -48px ${panel.offsetHeight - (width * 9) / 16}px -48px)`
}
const WHOLE = 'inset(-48px)'

/**
 * A card opened in place: the picture grows, and under it the title, how far along it is, play,
 * and for an episode the next few, with the way to the rest. Not a dialog over the page: it sits
 * on the row, and a click elsewhere, Escape or scrolling the row puts it back.
 */
export function CardPeek({ item, card, closeRequest, onClose }: Props) {
  const t = useT()
  const panel = useRef<HTMLDivElement>(null)
  // Measured once, as it opens; the top once the panel's height is known (before it paints).
  const [{ left, width }] = useState(() => horizontal(card))
  const top = useRef(0)
  const closing = useRef(false)
  const upcoming = useUpcomingEpisodes(item, UPCOMING)
  const start = usePlay(item)
  const [previewing, setPreviewing] = useState(false)
  // The picture starts as exactly the card's, already loaded, so the growing panel never shows an
  // empty fill; the card's larger size takes its place once that has come (from the cache, often).
  const [art, setArt] = useState(() => card.querySelector<HTMLImageElement>('[data-card-art] img')?.currentSrc || landscapeImage(item, ART_WIDTH))
  useEffect(() => {
    const full = landscapeImage(item, ART_WIDTH)
    if (!full || full === art) return
    const loader = new Image()
    loader.onload = () => setArt(full)
    loader.src = full
    return () => {
      loader.onload = null
    }
    // Once, for the card it opened from.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [item])

  const progress = progressPercent(item)
  const facts = [cardLine(item, t), timeLeft(item, t) ?? runtime(item.RunTimeTicks, t)].filter(Boolean)
  const isEpisode = item.Type === 'Episode'

  // Placed before the first paint, then grows out of the card in one movement.
  useLayoutEffect(() => {
    const el = panel.current
    if (!el) return
    top.current = vertical(card, width, el.offsetHeight)
    el.style.top = `${top.current}px`
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const from = overCard(card, { left, top: top.current, width })
    const opening = el.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { transform: from, clipPath: pictureOnly(el, width) },
            { transform: 'none', clipPath: WHOLE },
          ],
      { duration: MOTION_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    )
    el.querySelector<HTMLElement>('[data-peek-play] button')?.focus({ preventScroll: true })

    // Should it grow later (episodes that took long to load), its bottom stays in view.
    const observer = new ResizeObserver(() => {
      const next = vertical(card, width, el.offsetHeight)
      if (next >= top.current) return
      el.style.transition = opening.playState === 'finished' ? `top ${MOTION_MS}ms cubic-bezier(0.2, 0, 0, 1)` : ''
      top.current = next
      el.style.top = `${next}px`
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      opening.cancel()
    }
  }, [card, left, width])

  const close = useRef<() => void>(undefined)
  useEffect(() => {
    if (closeRequest) close.current?.()
  }, [closeRequest])

  useEffect(() => {
    let gone = false
    // Shrink back into the card, then go; the card takes the focus again.
    const shut = () => {
      const el = panel.current
      if (!el || closing.current) return
      closing.current = true
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      const to = overCard(card, { left, top: top.current, width })
      const picture = pictureOnly(el, width)
      // It lands on the card's own picture, then hands over to it with a short fade.
      const back = el.animate(
        still
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { transform: 'none', clipPath: WHOLE, opacity: 1 },
              { transform: to, clipPath: picture, opacity: 1, offset: 0.85 },
              { transform: to, clipPath: picture, opacity: 0 },
            ],
        { duration: MOTION_MS, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' },
      )
      back.onfinish = () => !gone && onClose()
      if (el.contains(document.activeElement)) card.focus({ preventScroll: true })
    }
    close.current = shut
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      // Its own menu opens outside it (in a layer of its own): choosing there isn't leaving.
      if (target instanceof Element && target.closest('[role="menu"]')) return
      // A click on the card itself comes back through the row (closeRequest), keyboard ones too.
      if (!panel.current?.contains(target) && !card.contains(target)) shut()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && shut()
    // The row scrolling sideways leaves the panel behind; the page scrolling carries it along.
    const onScroll = (e: Event) => e.target !== document && shut()
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    document.addEventListener('scroll', onScroll, true)
    // A new width (a turned phone, a resized window) moves the card; a phone's browser bars
    // folding away while scrolling only change the height.
    const windowWidth = window.innerWidth
    const onResize = () => window.innerWidth !== windowWidth && shut()
    window.addEventListener('resize', onResize)
    return () => {
      gone = true
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [card, onClose, left, width])

  const style: CSSProperties = { left, width, transformOrigin: '0 0' }

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-label={displayTitle(item)}
      className="absolute z-40 overflow-hidden rounded-card material-menu"
      style={style}
    >
      {/* The picture plays, like the Play button under it (which keyboards reach first). */}
      <button type="button" tabIndex={-1} aria-label={start.label} onClick={start.play} className="group/art relative block aspect-video w-full cursor-pointer bg-muted">
        {/* One the server can't send: the muted fill. */}
        <Picture src={art} className="size-full object-cover" />
        {/* Rested on a moment, the show's or film's clip (an episode's card plays its show's). */}
        <Preview itemId={(item.Type === 'Episode' ? item.SeriesId : item.Id) ?? undefined} delay={900} onPlaying={setPreviewing} />
        <div className="absolute inset-0 flex items-center justify-center bg-background/40 opacity-0 transition-opacity duration-(--duration) group-hover/art:opacity-100">
          <PlayIcon className="size-10 fill-current" aria-hidden />
        </div>
        {/* Where it was on the card, flush along the picture's bottom edge, through the morph too. */}
        {progress != null && <Progress value={progress} aria-label={t.title.watched} className={FLUSH_PROGRESS} />}
      </button>
      <PreviewSound visible={previewing} className="absolute top-3 right-3 size-9" />

      <div className="space-y-4 p-5">
        <div className="min-w-0">
          <Heading level={4} as="h3" dir="auto" className="truncate">
            {displayTitle(item)}
          </Heading>
          {facts.length > 0 && <p className="mt-1 truncate font-mono text-12 text-muted-foreground">{facts.join(' · ')}</p>}
        </div>
        {item.Overview && <p className="line-clamp-3 text-sm text-foreground-soft">{item.Overview}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <span data-peek-play className="contents">
            <PlayButton item={item} size="default" />
          </span>
          <Button variant="secondary" nativeButton={false} render={<Link to={detailsPath(item)} />}>
            {isEpisode ? t.title.allEpisodes : t.title.moreInfo}
          </Button>
          <span className="ml-auto">
            <TitleMenu item={item} inContinue />
          </span>
        </div>

        {/* While they load, placeholders keep the panel at its size, so it doesn't grow out of view. */}
        {isEpisode && (upcoming.isPending || !!upcoming.data?.length) && (
          <section className="hairline -mx-5 px-5 pt-4">
            <Eyebrow as="p" className="mb-2">
              {t.title.nextEpisodes}
            </Eyebrow>
            <ul className="-mx-2">
              {/* Placeholders built like the rows they stand for, so nothing moves when those arrive. */}
              {upcoming.isPending &&
                Array.from({ length: UPCOMING }, (_, i) => (
                  <li key={i}>
                    <Item render={<div aria-hidden />} className="items-center gap-3 px-2 py-1.5">
                      <div className="aspect-video w-24 shrink-0 overflow-hidden border border-border">
                        <Skeleton shape="item" className="size-full rounded-none" />
                      </div>
                      <ItemContent className="min-w-0">
                        <ItemTitle className="w-full text-sm">
                          <Skeleton className="w-3/4" />
                        </ItemTitle>
                        <Skeleton className="font-mono text-12 w-1/3" />
                      </ItemContent>
                    </Item>
                  </li>
                ))}
              {upcoming.data?.map((e) => (
                <li key={e.Id}>
                  <Item render={<Link to={watchPath(e)} />} className="group/ep items-center gap-3 px-2 py-1.5">
                    <EpisodeStill episode={e} play="size-4" className="w-24" />
                    <ItemContent className="min-w-0">
                      <ItemTitle className="truncate text-sm">{e.Name}</ItemTitle>
                      <span className="font-mono text-12 text-muted-foreground">
                        {[e.IndexNumber != null ? t.title.episodeNumber(e.IndexNumber) : undefined, runtime(e.RunTimeTicks, t)].filter(Boolean).join(' · ')}
                      </span>
                    </ItemContent>
                  </Item>
                </li>
              ))}
            </ul>
            <Link
              to={detailsPath(item)}
              className="link mt-2 inline-flex items-center gap-1 font-mono text-12 text-muted-foreground hover:text-foreground"
            >
              {t.title.moreEpisodes}
              <ChevronRightIcon className="size-3.5" aria-hidden />
            </Link>
          </section>
        )}
      </div>
    </div>,
    document.body,
  )
}
