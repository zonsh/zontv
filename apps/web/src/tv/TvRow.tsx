import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Progress, Skeleton } from '@zonsh/ui'
import { CheckIcon } from 'licht-icons/react'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Picture } from '../components/Picture'
import { displayTitle, episodeCode, isolated, progressPercent, runtime } from '../lib/format'
import { useT } from '../i18n'
import { landscapeImage, posterImage } from '../lib/images'
import { FLUSH_PROGRESS } from '../lib/page'
import { detailsPath, watchPath } from '../lib/routes'
import { focus, input } from './spatial'

/** A landscape card's width and the space between cards, at 1080 lines. */
export const CARD_W = 320
export const POSTER_W = 208
/** An episode's still is larger: its name and story are written on it. */
export const EPISODE_W = 440
/** A Top 10 place: its large number, and the poster leaning over its edge. */
const RANK_NUMBER_W = 150
export const RANKED_W = POSTER_W + RANK_NUMBER_W - 24
/** The tenth has two figures, and the room for them. */
const TENTH_NUMBER_W = 226
export const CARD_GAP = 24
/** How far a card with the focus grows to the right: 1.18 times, from a quarter in (tv.css). */
const GROWS = 0.18 * 0.75
/** Where a row's focused card sits: at the page's left edge, past the menu. */
const ANCHOR = 'var(--tv-gutter)'

/** `episode`: a still with the episode's code, name and length under it (a show's own page). */
export type CardShape = 'landscape' | 'poster' | 'episode'

interface TvRowProps {
  /** The row's name on its page, for coming back to a card in it (spatial.ts Spot). */
  name: string
  /** None: the row goes on from the one above (a grid's next line). */
  title?: string
  items: BaseItemDto[] | undefined
  loading?: boolean
  shape?: CardShape
  /** OK starts the title (Continue watching) rather than opening its page. */
  plays?: boolean
  /** A card took the focus: the page shows its title above. */
  onFocusItem?: (item: BaseItemDto) => void
  className?: string
  /** A Top 10: posters, each with its place large beside it. */
  ranked?: boolean
  /** Said before the row (a show's seasons above its episodes). */
  children?: React.ReactNode
}

/**
 * A row of cards for the remote. The focused card stays at the left edge and the row slides under
 * it, as on every TV: the eye stays put, the titles come to it. Under a pointer the row holds
 * still and slides only as far as a card needs to be whole. Up and Down go straight to the card
 * above or below, not to the one the row was left on.
 */
export function TvRow({ name, title, items, loading, shape: asked = 'landscape', ranked, plays, onFocusItem, className, children }: TvRowProps) {
  const shape = ranked ? 'poster' : asked
  const [offset, setOffset] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const width = ranked ? RANKED_W : shape === 'poster' ? POSTER_W : shape === 'episode' ? EPISODE_W : CARD_W
  const skeleton = shape === 'poster' ? 'aspect-[2/3]' : 'aspect-video'

  const place = useCallback(
    (index: number) => {
      const el = track.current
      if (!el) return
      const step = width + CARD_GAP
      const view = el.parentElement!.clientWidth
      const gutter = el.offsetLeft
      // As far as the row goes: the last card, grown under the focus, ends at the page's right edge.
      const grown = (shape === 'episode' || shape === 'landscape' ? width : POSTER_W) * GROWS
      const max = Math.max(0, el.scrollWidth + grown - (view - gutter * 2))
      setOffset((now) => {
        if (input === 'pointer') {
          const left = index * step
          if (left < now) return left
          if (left + width > now + view - gutter * 1.5) return Math.min(max, left + width - (view - gutter * 1.5))
          return now
        }
        return Math.min(max, index * step)
      })
    },
    [width, shape],
  )

  /** The card with the focus, until it goes elsewhere. */
  const held = useRef<{ id: string | undefined; index: number }>(undefined)
  const onFocusCard = useCallback(
    (item: BaseItemDto, index: number) => {
      held.current = { id: item.Id, index }
      onFocusItem?.(item)
      place(index)
    },
    [onFocusItem, place],
  )
  // The row's titles changed under the focus (an episode watched moves to the front of Continue
  // watching, a film seen to its end leaves it): the row follows its card, or the one in its place
  // takes the focus.
  useLayoutEffect(() => {
    const was = held.current
    const el = track.current
    if (!was || !el || !items?.length) return
    const index = items.findIndex((item) => item.Id === was.id)
    if (index >= 0 && index !== was.index && el.contains(document.activeElement)) {
      held.current = { id: was.id, index }
      place(index)
    } else if (index < 0 && document.activeElement === document.body) {
      focus(el.children[Math.min(was.index, items.length - 1)] as HTMLElement)
    }
  }, [items, place])

  if (!loading && !items?.length) return null
  return (
    <section data-tv-row data-tv-spots={name} className={`transition-opacity duration-200 ease-out ${className ?? ''}`}>
      {title && <h2 className="mb-4 pl-(--tv-gutter) text-26 text-foreground">{title}</h2>}
      {children}
      {/* The cards already passed fade out toward the edge of the screen, rather than being cut there. */}
      <div style={{ maskImage: 'linear-gradient(to right, transparent 40px, black calc(var(--tv-gutter) - 24px))' }}>
        <div
          ref={track}
          data-tv-group="row"
          data-tv-slide
          onBlur={(e) => {
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) held.current = undefined
          }}
          className="flex w-max items-start gap-6 py-8"
          style={{ marginLeft: ANCHOR, transform: `translateX(${-offset}px)` }}
        >
          {items
            ? items.map((item, i) => <TvCard key={item.Id} item={item} index={i} shape={shape} rank={ranked ? i + 1 : undefined} plays={plays} onFocusCard={onFocusCard} />)
            : Array.from({ length: 7 }, (_, i) => (
                <Skeleton key={i} shape="item" className={`shrink-0 rounded-(--cover-radius) ${skeleton}`} style={{ width }} />
              ))}
        </div>
      </div>
    </section>
  )
}

interface TvCardProps {
  item: BaseItemDto
  index: number
  shape: CardShape
  rank?: number
  plays?: boolean
  onFocusCard: (item: BaseItemDto, index: number) => void
}

/** A title's card: its picture alone, square, its name above the row while it has the focus. */
export const TvCard = memo(function TvCard({ item, index, shape, rank, plays, onFocusCard }: TvCardProps) {
  const t = useT()
  const poster = shape === 'poster'
  const episode = shape === 'episode'
  const src = poster ? posterImage(item, 360) : landscapeImage(item, 560)
  const progress = progressPercent(item)
  const to = (plays || episode) && item.Type !== 'Series' ? watchPath(item) : detailsPath(item)
  return (
    <Link
      to={to}
      data-tv-focus
      data-tv-card
      data-tv-spot={item.Id}
      aria-label={episode ? [episodeCode(item, t), item.Name].filter(Boolean).join(' ') : displayTitle(item)}
      onFocus={() => onFocusCard(item, index)}
      className={`relative shrink-0 ${rank ? 'flex items-end' : 'block'}`}
      style={{ width: rank ? (rank >= 10 ? POSTER_W + TENTH_NUMBER_W - 24 : RANKED_W) : poster ? POSTER_W : episode ? EPISODE_W : CARD_W }}
    >
      {rank && (
        <span
          aria-hidden
          className="-mr-6 flex shrink-0 translate-y-[0.08em] justify-end leading-none font-extrabold text-black [-webkit-text-stroke:4px_rgb(255_255_255/0.55)]"
          style={{ width: rank >= 10 ? TENTH_NUMBER_W : RANK_NUMBER_W, fontSize: rank >= 10 ? 204 : 220, letterSpacing: rank >= 10 ? '0.01em' : '-0.04em' }}
        >
          {rank}
        </span>
      )}
      <div data-tv-art className={`relative overflow-hidden rounded-(--cover-radius) bg-muted ${poster ? 'aspect-[2/3]' : 'aspect-video'} ${rank ? 'shrink-0' : ''}`} style={rank ? { width: POSTER_W } : undefined}>
        <Picture
          src={src}
          loading="lazy"
          className="size-full object-cover"
          fallback={<div className="flex size-full items-center justify-center p-4 text-center text-20 text-muted-foreground">{displayTitle(item)}</div>}
        />
        {item.UserData?.Played && !progress && (
          <span className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-black/70 text-foreground">
            <CheckIcon className="size-5" aria-hidden />
          </span>
        )}
        {episode && (
          // As Apple's: the episode's number, name, story and length on the still, over a fade.
          <div aria-hidden className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 via-black/60 to-transparent px-5 pt-16 pb-4">
            <p className="text-14 font-semibold tracking-[0.06em] text-white/70 uppercase">{t.title.episodeLabel(item.IndexNumber ?? 0)}</p>
            <p className="mt-0.5 truncate text-22 font-semibold text-white">{item.Name && isolated(item.Name)}</p>
            {item.Overview && <p className="mt-1 line-clamp-2 text-16 leading-snug text-white/75">{item.Overview}</p>}
            <p className="mt-1.5 text-15 font-medium text-white/70">{runtime(item.RunTimeTicks, t)}</p>
          </div>
        )}
        {progress != null && <Progress value={progress} aria-hidden className={FLUSH_PROGRESS} />}
      </div>
    </Link>
  )
})
