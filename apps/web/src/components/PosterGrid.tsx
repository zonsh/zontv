import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Skeleton } from '@zonsh/ui'
import { memo, useEffect, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useT } from '../i18n'
import { useCardMenu } from '../lib/cardMenu'
import { displayTitle } from '../lib/format'
import { posterImage } from '../lib/images'
import { onGridKeyDown, settle } from '../lib/rovingFocus'
import { titlePath } from '../lib/routes'
import { Cover } from './Cover'
import { languageName } from '../lib/libraryTitle'
import { useTitleLanguages } from '../lib/titleLanguage'

/** "Englisch" for a title from a library in another language; nothing for the main libraries'. */
function languageOf(item: BaseItemDto, languages: Map<string, string>, locale: string) {
  const code = item.Id ? languages.get(item.Id) : undefined
  return code ? languageName(code, locale) : undefined
}

/** Asked at these two widths: the larger for the wide columns of a 2× laptop or desktop. */
const POSTER_WIDTH = 360
const LARGE_POSTER_WIDTH = 720
/** How wide a poster shows at each breakpoint (GRID's columns, less the gutters), for the browser's pick. */
const POSTER_SIZES = '(min-width: 1536px) 14vw, (min-width: 1280px) 16vw, (min-width: 1024px) 19vw, (min-width: 768px) 24vw, 32vw'
/**
 * Each poster off screen skips layout and paint (a Browse grid many pages long); the size it
 * holds meanwhile is the one it last had.
 */
const OFF_SCREEN = '[contain-intrinsic-size:auto_300px] [content-visibility:auto]'

/** Three to a row on a phone, as the posters carry their titles; more as the screen widens. */
const GRID = 'grid grid-cols-3 gap-x-2 gap-y-5 sm:gap-x-4 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7'

export function PosterGrid({ items, onEnd, loadingMore }: { items: BaseItemDto[]; onEnd?: () => void; loadingMore?: boolean }) {
  const t = useT()
  const languages = useTitleLanguages()
  const sentinel = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLUListElement>(null)
  // One tab stop for the grid; the arrow keys move inside it (lib/rovingFocus).
  useLayoutEffect(() => settle(grid.current), [items])

  // Load the next page a screen before the end is reached.
  useEffect(() => {
    const el = sentinel.current
    if (!el || !onEnd) return
    const io = new IntersectionObserver((entries) => entries[0]?.isIntersecting && onEnd(), { rootMargin: '100% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [onEnd])

  return (
    <>
      <ul ref={grid} data-roving-grid onKeyDown={onGridKeyDown} className={GRID}>
        {items.map((item) => (
          <li key={item.Id} className={OFF_SCREEN}>
            <Poster item={item} language={languageOf(item, languages, t.locale)} />
          </li>
        ))}
        {loadingMore && Array.from({ length: 6 }, (_, i) => <PosterSkeleton key={`s${i}`} />)}
      </ul>
      <div ref={sentinel} aria-hidden />
    </>
  )
}

export function PosterGridSkeleton() {
  return (
    <ul className={GRID} aria-busy>
      {Array.from({ length: 14 }, (_, i) => (
        <PosterSkeleton key={i} />
      ))}
    </ul>
  )
}

/** A poster while it loads, at the poster's exact size. */
function PosterSkeleton() {
  return (
    <li>
      <Skeleton shape="item" className="aspect-[2/3] rounded-(--cover-radius)" />
      <Skeleton className="mt-1.5 text-13 w-2/3 sm:mt-3 sm:text-15" />
      <Skeleton className="mt-0.5 font-mono text-12 w-1/3 max-sm:hidden" />
    </li>
  )
}

/**
 * A 2:3 poster. Like every cover, square with its own fill and a hairline edge. Its menu opens as
 * a card's does (a right click, the context-menu key, a long press), so a title comes off My list
 * or is marked watched from here.
 */
// Memoised: a long grid holds hundreds, and a new page of them builds only the new ones.
const Poster = memo(function Poster({ item, language }: { item: BaseItemDto; language?: string }) {
  const t = useT()
  const small = posterImage(item, POSTER_WIDTH)
  const large = posterImage(item, LARGE_POSTER_WIDTH)
  const menu = useCardMenu(item)
  const sub = [item.ProductionYear, item.Type === 'Series' ? t.title.series : undefined, language].filter(Boolean).join(' · ')
  return (
    <Link
      to={titlePath(item.Id)}
      {...menu}
      tabIndex={-1}
      data-roving-item
      className="group/poster focus-ring block select-none [-webkit-touch-callout:none]"
    >
      <Cover
        src={small}
        srcSet={small && `${small} ${POSTER_WIDTH}w, ${large} ${LARGE_POSTER_WIDTH}w`}
        sizes={POSTER_SIZES}
        aspect="aspect-[2/3]"
        zoom="group-hover/poster:scale-[1.03]"
        fallback={displayTitle(item)}
      />
      {/* On a phone one line: the name. */}
      <p dir="auto" className="mt-1.5 truncate text-13 sm:mt-3 sm:text-15">
        {displayTitle(item)}
      </p>
      {/* A line even when empty (a film with no year), so every tile is as tall as its neighbours. */}
      <p className="mt-0.5 min-h-[1lh] font-mono text-12 text-muted-foreground max-sm:hidden">{sub}</p>
    </Link>
  )
})
