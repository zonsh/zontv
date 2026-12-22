import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Tag, type TagTone } from '@zonsh/ui'
import { StarIcon } from 'licht-icons/react'
import { Link } from 'react-router'
import { hasGermanDub, useGermanDubEpisodes } from '../lib/dubs'
import { canonicalGenre } from '../lib/genres'
import { useT } from '../i18n'
import { type Fsk, genreName, titleFacts } from '../lib/format'
import { browsePath } from '../lib/routes'

/** The FSK's own colours: 0 white, 6 yellow, 12 green, 16 blue, 18 red. */
const FSK_TONE: Record<Fsk, TagTone | undefined> = { 0: undefined, 6: 'warning', 12: 'success', 16: 'blue', 18: 'destructive' }
/** White has no tint of its own: the foreground's ink, wash and edge, like the coloured ones. */
const FSK_0 = 'border-foreground/30 bg-foreground/10 text-foreground'

/** The FSK age as Germany colours it: 0 white, 6 yellow, 12 green, 16 blue, 18 red. */
export function FskTag({ age, className }: { age: Fsk; className?: string }) {
  return (
    <Tag variant={age === 0 ? 'outline' : undefined} tone={FSK_TONE[age]} className={`${age === 0 ? FSK_0 : ''} ${className ?? ''}`}>
      FSK {age}
    </Tag>
  )
}

/**
 * One calm line, as the streaming apps set it: year, FSK, length, rating, then the genres as
 * links, all in the body face at reading size. `compact`: the facts alone on a phone held
 * upright (Home's hero).
 */
export function Meta({ item, compact }: { item: BaseItemDto; compact?: boolean }) {
  const t = useT()
  // Core's facts, shared with the app; the FSK age as its coloured badge.
  const { year, fsk: age, officialRating, length, score } = titleFacts(item, t)
  const genres = [...new Set((item.Genres ?? []).map(canonicalGenre))].slice(0, 3)
  const facts = [
    year,
    age == null ? officialRating : <FskTag key="fsk" age={age} />,
    length,
    score && (
      <span key="score" className="inline-flex items-center gap-1">
        <StarIcon className="size-3.5 fill-current text-warning" aria-hidden />
        <span aria-label={t.title.rating}>{score}</span>
      </span>
    ),
  ].filter(Boolean)

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-15 font-medium text-foreground-soft">
      {facts.map((f, i) => (
        <span key={i} className="inline-flex items-center">
          {f}
        </span>
      ))}
      {!!genres.length && (
        <span className={`inline-flex flex-wrap items-center gap-x-2 ${compact ? 'phone:hidden' : ''}`}>
          <span aria-hidden className="text-muted-foreground">·</span>
          {genres.map((g, i) => (
            <span key={g} className="inline-flex items-center gap-x-2">
              {i > 0 && <span aria-hidden className="text-muted-foreground">·</span>}
              <Link to={browsePath({ genre: g })} className="focus-ring rounded-item transition-colors duration-(--duration) hover:text-foreground">
                {genreName(g, t)}
              </Link>
            </span>
          ))}
        </span>
      )}
      <GermanDub item={item} className={compact ? 'phone:hidden' : undefined} />
    </div>
  )
}

/**
 * A show with German audio: on all its episodes, or on how many. Leads to the others that have it.
 * Shown with the show (its tag says so), the count added once it's in: nothing moves.
 */
function GermanDub({ item, className }: { item: BaseItemDto; className?: string }) {
  const t = useT()
  const { data } = useGermanDubEpisodes(item)
  if (!hasGermanDub(item)) return null
  return (
    <Link to={browsePath({ type: 'series', dub: 'de' })} className={`touch-target focus-ring rounded-item ${className ?? ''}`}>
      <Tag variant="outline" className="transition-colors duration-(--duration) hover:text-foreground">
        {data && data.german < data.total ? t.title.germanDubSome(data.german, data.total) : t.title.germanDub}
      </Tag>
    </Link>
  )
}
