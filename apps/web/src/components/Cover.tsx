import type { ComponentProps, ReactNode } from 'react'
import { Picture } from './Picture'

interface CoverProps extends Omit<ComponentProps<'div'>, 'children'> {
  src: string | undefined
  srcSet?: string
  sizes?: string
  /** The box's shape, e.g. aspect-video or aspect-[2/3]. */
  aspect: string
  /** The hover zoom, named by the group it belongs to (group-hover/card:scale-[1.03]). */
  zoom: string
  /** Shown when there is no picture, or it doesn't load: the title's name. */
  fallback: ReactNode
  /** Drawn over the picture: a badge, the watched mark, progress. */
  children?: ReactNode
}

/**
 * A title's picture as every cover is: round corners (--cover-radius), its own muted fill and a
 * soft shadow, no edge drawn round it. A picture
 * the server lists but can't serve (moved since the scan, a disk in trouble) shows the name, as
 * no picture does, rather than the browser's broken image.
 */
export function Cover({ src, srcSet, sizes, aspect, zoom, fallback, children, className, ...props }: CoverProps) {
  return (
    <div {...props} className={`relative ${aspect} overflow-hidden rounded-(--cover-radius) bg-muted shadow-[0_4px_14px_rgb(0_0_0/0.35)] ${className ?? ''}`}>
      <Picture
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        loading="lazy"
        className={`size-full object-cover transition-transform duration-(--duration) ease-(--ease) ${zoom}`}
        fallback={<div className="flex size-full items-center justify-center p-4 text-center text-sm text-muted-foreground">{fallback}</div>}
      />
      {children}
    </div>
  )
}
