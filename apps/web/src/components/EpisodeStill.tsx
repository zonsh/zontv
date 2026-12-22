import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { PlayIcon } from 'licht-icons/react'
import type { ReactNode } from 'react'
import { EPISODE_STILL_WIDTH, landscapeImage } from '../lib/images'
import { Cover } from './Cover'

/**
 * An episode's still in a list of episodes: a Cover, so one without a picture, or whose picture
 * doesn't load, shows its name. `play` puts the play icon over it on hovering the row (group/ep),
 * at that size; `children` are drawn over it too (the watched mark, progress).
 */
export function EpisodeStill({
  episode,
  className,
  play,
  children,
  ...rest
}: {
  episode: BaseItemDto
  /** Its width, which sets its height. */
  className: string
  play?: 'size-4' | 'size-6'
  children?: ReactNode
  /** Marks it as a card's picture, for the card's focus (index.css). */
  'data-card-art'?: boolean
}) {
  return (
    <Cover
      {...rest}
      aspect="aspect-video"
      zoom=""
      src={landscapeImage(episode, EPISODE_STILL_WIDTH)}
      fallback={<span className="line-clamp-2 text-xs">{episode.Name}</span>}
      className={`shrink-0 ${className}`}
    >
      {play && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/40 opacity-0 transition-opacity duration-(--duration) group-hover/ep:opacity-100">
          <PlayIcon className={`${play} fill-current`} aria-hidden />
        </div>
      )}
      {children}
    </Cover>
  )
}
