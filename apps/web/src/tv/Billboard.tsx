import { FskTag } from '../components/Meta'
import { Preview } from '../components/Preview'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Display } from '@zonsh/ui'
import { StarIcon } from 'licht-icons/react'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { HeroArt } from '../components/Backdrop'
import { TitleLogo } from '../components/TitleLogo'
import { useT } from '../i18n'
import { canonicalGenre } from '../lib/genres'
import { episodeCode, genreName, titleFacts } from '../lib/format'
import { boxApp } from './detect'

/**
 * The art fills the whole screen, fading out only downwards, where the rows are; the words stand
 * on a dark oval around them (SHADE), the rest of the picture clear, still or playing alike.
 */
const ART_MASK: CSSProperties = {
  maskImage: 'linear-gradient(to bottom, black 55%, rgb(0 0 0 / 0.45) 80%, transparent)',
}

/**
 * The same fade as black drawn over the art, for Fire TV: its web view shows nothing of a video that
 * has round corners (seen on a Stick 4K Plus, Fire OS 8), and a mask cuts it in the same way.
 */
const ART_FADE = 'linear-gradient(to bottom, transparent 55%, rgb(0 0 0 / 0.55) 80%, black)'

/**
 * Dark only where the words are: a shadow round them alone, deepest at their height on the left
 * edge and fading out past them, so the rest of the picture shows clear (the menu along the top
 * has its own glass); the foot darkens a little into the rows, which have their own shade. Over the still and
 * the clip alike (a TV draws the clip on its own plane, past any mask: the shade is what it gets).
 */
const SHADE: CSSProperties = {
  backgroundImage: [
    'radial-gradient(ellipse 78% 72% at 0% 36%, rgb(0 0 0 / 0.88), rgb(0 0 0 / 0.82) 34%, rgb(0 0 0 / 0.66) 56%, rgb(0 0 0 / 0.36) 75%, rgb(0 0 0 / 0.12) 90%, transparent)',
    'linear-gradient(to bottom, transparent 62%, rgb(0 0 0 / 0.45) 88%, rgb(0 0 0 / 0.7))',
    ...(boxApp ? [ART_FADE] : []),
  ].join(', '),
}

/** The title the art is of: an episode shows its show's. */
const artOf = (item: BaseItemDto): BaseItemDto => (item.Type === 'Episode' && item.SeriesId ? ({ Id: item.SeriesId } as BaseItemDto) : item)

/**
 * The art behind the page, crossfading from one title to the next. The previous picture stays
 * under the new one until that has loaded, so the screen never goes black in between.
 */
export function BillboardArt({ item }: { item: BaseItemDto | undefined }) {
  const [layers, setLayers] = useState<BaseItemDto[]>([])
  const art = item && artOf(item)
  useEffect(() => {
    if (!art?.Id) return
    setLayers((now) => (now.at(-1)?.Id === art.Id ? now : [...now.filter((l) => l.Id !== art.Id).slice(-1), art]))
    // The art's id alone: the same title's data refreshed is the same picture.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [art?.Id])
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 aspect-video w-full" style={boxApp ? undefined : ART_MASK}>
        {layers.map((layer, i) => (
          <HeroArt key={layer.Id} item={layer} visible={i === layers.length - 1} />
        ))}
        {/* Rested on a moment, the title's clip, with its sound: a TV is watched with sound. */}
        <Preview key={art?.Id} itemId={art?.Id ?? undefined} delay={1000} loud />
      </div>
      {/* Outside the art's mask: the clip on a TV takes none, and the shade must cover it too. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 aspect-video w-full" style={SHADE} />
    </>
  )
}

/** Year, age rating, length, score and genres, in one quiet line. */
export function Facts({ item }: { item: BaseItemDto }) {
  const t = useT()
  const { year, fsk, officialRating, length, score } = titleFacts(item, t)
  const genres = [...new Set((item.Genres ?? []).map(canonicalGenre))].slice(0, 3).map((g) => genreName(g, t))
  const parts: ReactNode[] = [year, fsk != null ? <FskTag key="fsk" age={fsk} className="text-16" /> : officialRating, length]
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-20 font-medium text-foreground-soft">
      {parts.filter(Boolean).map((part, i) => (
        <span key={i}>{part}</span>
      ))}
      {score && (
        <span className="flex items-center gap-1.5">
          <StarIcon className="size-4 fill-current text-warning" aria-hidden />
          <span aria-label={t.title.rating}>{score}</span>
        </span>
      )}
      {!!genres.length && <span className="font-body text-20 text-muted-foreground">{genres.join(' · ')}</span>}
    </div>
  )
}

/**
 * A title told at a glance: its logo (or name), for an episode which one, the facts and the
 * overview, rising in as the focus reaches it. `children` (the hero's buttons) go under it.
 */
export function TitleInfo({ item, lines = 3, children }: { item: BaseItemDto; lines?: 2 | 3; children?: ReactNode }) {
  const t = useT()
  const episode = item.Type === 'Episode'
  const code = episode ? episodeCode(item, t) : undefined
  return (
    // A soft shadow under the words: readable over a bright picture without a box around them.
    <div key={item.Id} className="animate-[tv-rise_420ms_var(--ease)] [text-shadow:0_1px_3px_rgb(0_0_0/0.6),0_2px_18px_rgb(0_0_0/0.55)]">
      <TitleLogo
        item={item}
        as="h2"
        imgClassName="mb-7 max-h-[150px] max-w-[560px] object-contain object-left-bottom"
        fallback={
          <Display as="h2" dir="auto" className="mb-6 line-clamp-2 max-w-[880px]">
            {episode ? item.SeriesName : item.Name}
          </Display>
        }
      />
      {episode && (
        <p className="mb-3 text-24 text-foreground">
          {code && <span className="mr-3 text-20 font-semibold text-foreground-soft">{code}</span>}
          {item.Name}
        </p>
      )}
      <Facts item={item} />
      {item.Overview && (
        <p dir="auto" className={`mt-5 max-w-[760px] text-22 leading-snug text-foreground-soft ${lines === 2 ? 'line-clamp-2' : 'line-clamp-3'}`}>
          {item.Overview}
        </p>
      )}
      {children}
    </div>
  )
}
