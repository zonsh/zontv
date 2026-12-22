import { cn } from '@zonsh/ui'
import type { MouseEventHandler } from 'react'
import { Link } from 'react-router'

/*
 * ZonTV's own mark: the zon crescent cut level into four bands, each slid sideways like a
 * glitching signal. zon/ui keeps the plain crescent; this lockup is ZonTV's alone.
 */

/** The bands, in the crescent's 32-unit canvas, each with its sideways slide. */
const BANDS: [number, string][] = [
  [0.7, 'M26.334 9.9A12 12 0 0 0 16.207 4.002A9.312 9.312 0 0 1 24 9.9L26.334 9.9Z'],
  [0.7, 'M10.185 5.503A12 12 0 0 0 5.666 9.9L6.639 9.9A9.312 9.312 0 0 1 10.185 5.503Z'],
  [-0.9, 'M26.954 11.1A12 12 0 0 1 27.949 14.9L24.488 14.9A9.312 9.312 0 0 0 24.375 11.1L26.954 11.1Z'],
  [-0.9, 'M4.051 14.9A12 12 0 0 1 5.046 11.1L6.264 11.1A9.312 9.312 0 0 0 6.151 14.9L4.051 14.9Z'],
  [0.9, 'M28 16.1A12 12 0 0 1 27.349 19.9L21.86 19.9A9.312 9.312 0 0 0 24.192 16.1L28 16.1Z'],
  [0.9, 'M4.651 19.9A12 12 0 0 1 4 16.1L6.448 16.1A9.312 9.312 0 0 0 8.779 19.9L4.651 19.9Z'],
  [-0.3, 'M26.862 21.1A12 12 0 0 1 5.138 21.1L10.277 21.1A9.312 9.312 0 0 0 20.362 21.1L26.862 21.1Z'],
]
/** The box holds the moon (4–28) and its slides: 26 units where zon/ui's mark has 24. */
const BOX = 26 / 24
/** As zon/ui's Logo: the gap to the wordmark and the wordmark's size, as fractions of the moon. */
const GAP = 0.42
const WORDMARK = 1.12
/** The lockup's moon: the header's height, and the sign-in pages' too. */
const SIZE = 20

const px = (n: number) => Math.round(n * 1000) / 1000

/** The mark alone, in --logo like zon/ui's. `size` is the moon's height, as LogoMark's is. */
export function TvMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="3 3 26 26"
      width={px(size * BOX)}
      height={px(size * BOX)}
      fill="var(--logo)"
      focusable="false"
      aria-hidden
      className={cn('block shrink-0', className)}
    >
      {BANDS.map(([dx, d]) => (
        <path key={d} transform={`translate(${dx} 0)`} d={d} />
      ))}
    </svg>
  )
}

/**
 * The ZonTV lockup: zon/ui's Logo with this mark. The wordmark, its gap and size are Logo's, the
 * gap measured from the moon rather than the wider box. `to` makes it a link; `mark` shows the mark
 * alone, a little larger, with its name still read out.
 */
export function TvLogo({ to, className, mark, onClick }: { to?: string; className?: string; mark?: boolean; onClick?: MouseEventHandler }) {
  const body = (
    <>
      <TvMark size={mark ? 26 : SIZE} />
      <span
        data-slot="logo-wordmark"
        className={mark ? 'sr-only' : 'block font-heading leading-none font-light tracking-[-0.02em] whitespace-nowrap [text-box:trim-both_ex_alphabetic]'}
        style={{ fontSize: `${px(SIZE * WORDMARK)}px`, paddingInlineStart: `${px(SIZE * GAP - (SIZE * (BOX - 1)) / 2)}px` }}
      >
        ZonTV
      </span>
    </>
  )
  const classes = cn('inline-flex shrink-0 items-center text-foreground no-underline focus-ring select-none', className)
  return to ? (
    <Link to={to} data-slot="logo" onClick={onClick} className={cn('touch-target relative rounded-full', classes)}>
      {body}
    </Link>
  ) : (
    <span data-slot="logo" className={classes}>
      {body}
    </span>
  )
}
