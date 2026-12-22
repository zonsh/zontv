import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Heading, Skeleton } from '@zonsh/ui'
import { SEARCH_MIN_LENGTH } from '@zontv/core'
import { CloseIcon, EraserIcon } from 'licht-icons/react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { HeroArt } from '../components/Backdrop'
import { Picture } from '../components/Picture'
import { useT } from '../i18n'
import { displayTitle } from '../lib/format'
import { posterImage } from '../lib/images'
import { useSearch } from '../lib/queries'
import { detailsPath } from '../lib/routes'
import { useInitialFocus, useSpot } from './spatial'
import { useSettled } from './useSettled'

/** The letters, six to a line, as on every TV's search: umlauts and digits included. */
const KEYS = ['abcdef', 'ghijkl', 'mnopqr', 'stuvwx', 'yzäöüß', '123456', '7890-\''].map((line) => [...line])
const POSTER = 'w-[188px]'

/**
 * One step of a blur that fades out to the right: `px` of blur, whole up to `solidTo`% across,
 * gone at `goneAt`%. Several, each stronger and shorter, make one smooth fade.
 */
function blurStep(px: number, solidTo: number, goneAt: number): CSSProperties {
  const mask = `linear-gradient(to right, black ${solidTo}%, transparent ${goneAt}%)`
  return { backdropFilter: `blur(${px}px)`, WebkitBackdropFilter: `blur(${px}px)`, maskImage: mask, WebkitMaskImage: mask }
}

/**
 * The ground: the result in view's picture, blurred and darkened where the letters are, fading
 * out toward the posters, and darker at the foot.
 */
const GROUND: CSSProperties[] = [
  blurStep(10, 30, 80),
  blurStep(24, 25, 60),
  blurStep(48, 20, 45),
  {
    backgroundImage: [
      'linear-gradient(to right, rgb(0 0 0 / 0.82), rgb(0 0 0 / 0.72) 28%, rgb(0 0 0 / 0.5) 45%, rgb(0 0 0 / 0.38) 70%, rgb(0 0 0 / 0.45))',
      'linear-gradient(to bottom, transparent 50%, rgb(0 0 0 / 0.7))',
    ].join(', '),
  },
]

/**
 * Search on a TV: letters to pick with the remote on the left, posters of what matches on the
 * right, updating as the term grows. A keyboard (or a remote with one) types straight in.
 */
export function TvSearch() {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const [term, setTerm] = useState(params.get('q') ?? '')
  // The address keeps the term, so Back from a title comes back to the same results.
  useEffect(() => {
    setParams(term ? { q: term } : {}, { replace: true })
  }, [term, setParams])
  const asked = useSettled(term.trim(), 250)
  const search = useSearch(asked)
  const found = [...(search.data ?? []), ...(search.related ?? [])]
  // The picture behind: the result with the focus, else the first; the last one stays while typing.
  const [picked, setPicked] = useState<BaseItemDto>()
  const first = found[0]
  const [ground, setGround] = useState<BaseItemDto>()
  const wanted = useSettled(picked && found.some((f) => f.Id === picked.Id) ? picked : first, 200)
  // Kept while nothing is wanted (the term changing): set as it changes, during the render.
  if (wanted && wanted.Id !== ground?.Id) setGround(wanted)
  useInitialFocus(true, useSpot())

  // Typed on a keyboard: straight into the term, wherever the focus is on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      if (e.key.length === 1 && /[\p{L}\p{N} '-]/u.test(e.key)) {
        e.preventDefault()
        setTerm((now) => now + e.key.toLowerCase())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const add = (letter: string) => setTerm((now) => now + letter)
  const short = asked.length < SEARCH_MIN_LENGTH
  return (
    <main className="absolute inset-0">
      <h1 className="sr-only">{t.nav.search}</h1>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {ground && <HeroArt key={ground.Id} item={ground} />}
        {GROUND.map((style, i) => (
          <div key={i} className="absolute inset-0" style={style} />
        ))}
      </div>
      <div className="relative flex h-full gap-20 pt-[calc(104px+var(--tv-top))] pr-[72px] pl-(--tv-gutter)">
        <section className="w-[468px] shrink-0">
          {/* The term large, in the headings' letters, the caret after it (before its first letter while
              there is none, as in any field): no box around it. */}
          <p aria-live="polite" className="relative mb-10 flex h-[84px] items-center gap-1 font-heading text-[64px] leading-none text-foreground">
            {term ? <span className="truncate">{term}</span> : <span className="truncate text-foreground/35">{t.nav.search}</span>}
            <span aria-hidden className={`h-14 w-[3px] shrink-0 animate-pulse rounded-full bg-foreground ${term ? '' : 'absolute -left-2'}`} />
          </p>
          <div data-tv-group="grid" className="grid grid-cols-6 gap-x-3 gap-y-2">
            {KEYS.flat().map((letter, i) => (
              <Key key={letter} label={letter} onPress={() => add(letter)} first={i === 0}>
                <span className="text-28 font-medium">{letter}</span>
              </Key>
            ))}
            <Key label={t.tv.space} onPress={() => add(' ')} wide>
              <span className="text-17 font-medium">{t.tv.space}</span>
            </Key>
            <Key label={t.tv.deleteLetter} onPress={() => setTerm((now) => now.slice(0, -1))} wide>
              <EraserIcon className="size-6" aria-hidden />
              <span className="text-18 font-medium">{t.tv.deleteLetter}</span>
            </Key>
            <Key label={t.tv.clearAll} onPress={() => setTerm('')} wide>
              <CloseIcon className="size-6" aria-hidden />
              <span className="text-18 font-medium">{t.tv.clearAll}</span>
            </Key>
          </div>
        </section>

        <section className="min-w-0 flex-1">
          {short ? (
            <Hint title={t.search.startTitle}>{t.tv.searchHint}</Hint>
          ) : search.isPending && !search.data ? (
            <div className="flex flex-wrap gap-5">
              {Array.from({ length: 10 }, (_, i) => (
                <Skeleton key={i} shape="item" className={`aspect-[2/3] rounded-(--cover-radius) ${POSTER}`} />
              ))}
            </div>
          ) : !found.length ? (
            <Hint title={t.search.nothing(asked)}>{t.search.nothingHint}</Hint>
          ) : (
            <Results items={found} label={t.search.foundFor(found.length, asked)} onPick={setPicked} />
          )}
        </section>
      </div>
    </main>
  )
}

/** One key of the letters: a square, or three across for space, delete and clear. */
function Key({ label, onPress, wide, first, children }: { label: string; onPress: () => void; wide?: boolean; first?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      data-tv-focus
      data-tv-grows
      data-tv-default={first ? '' : undefined}
      aria-label={label}
      onClick={onPress}
      // A letter is just the letter, white on a round of its own under the focus (as the page's
      // buttons are); space, delete and clear are glass capsules, as the page's other buttons.
      className={`flex h-[66px] items-center justify-center gap-2.5 rounded-full outline-none focus:bg-foreground focus:text-background ${
        wide ? 'col-span-2 mt-4 bg-white/10 text-foreground/85 shadow-[inset_0_1px_0_rgb(255_255_255/0.14),inset_0_0_0_1px_rgb(255_255_255/0.05)]' : 'text-foreground/70'
      }`}
    >
      {children}
    </button>
  )
}

function Hint({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pt-24">
      <Heading level={3} as="p">
        {title}
      </Heading>
      <p className="mt-4 text-22 text-muted-foreground">{children}</p>
    </div>
  )
}

/**
 * The posters found, line after line; the lines slide up as the focus goes down them, so the one
 * with the focus stays in view.
 */
function Results({ items, label, onPick }: { items: BaseItemDto[]; label: string; onPick: (item: BaseItemDto) => void }) {
  const [slide, setSlide] = useState(0)
  const grid = useRef<HTMLDivElement>(null)
  return (
    // The lines passed fade out at the top rather than end in a hard cut.
    // Room around the posters for the one with the focus to grow into, the frame drawn back by as
    // much so they still line up with the label.
    <div
      className="-mx-6 h-full overflow-hidden px-6"
      style={{
        maskImage: slide ? 'linear-gradient(to bottom, transparent, black 72px)' : undefined,
      }}
    >
      <p className="mb-6 flex h-[84px] items-end pb-2 text-20 font-medium text-foreground/60">{label}</p>
      <div
        ref={grid}
        data-tv-group="grid"
        data-tv-spots="results"
        data-tv-slide
        className="flex flex-wrap content-start gap-x-5 gap-y-8 pt-5"
        style={{ transform: `translateY(${-slide}px)` }}
        onFocus={(e) => {
          const card = e.target as HTMLElement
          // The line with the focus starts where the first one does.
          setSlide(Math.max(0, card.offsetTop - 20))
        }}
      >
        {items.map((item) => (
          <Link key={item.Id} to={detailsPath(item)} onFocus={() => onPick(item)} data-tv-focus data-tv-card data-tv-spot={item.Id} aria-label={displayTitle(item)} className={`relative block shrink-0 ${POSTER}`}>
            <div data-tv-art className="relative aspect-[2/3] overflow-hidden rounded-(--cover-radius) bg-muted">
              <Picture
                src={posterImage(item, 360)}
                loading="lazy"
                className="size-full object-cover"
                fallback={<div className="flex size-full items-center justify-center p-3 text-center text-18 text-muted-foreground">{displayTitle(item)}</div>}
              />
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
