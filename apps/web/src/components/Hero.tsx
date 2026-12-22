import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button, Heading, Skeleton } from '@zonsh/ui'
import { InfoIcon, PauseIcon, PlayIcon } from 'licht-icons/react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '../i18n'
import { titlePath } from '../lib/routes'
import { onAboveKeyDown } from '../lib/rovingFocus'
import { Backdrop, HeroArt } from './Backdrop'
import { Meta } from './Meta'
import { PlayButton } from './PlayButton'
import { Preview, PreviewSound } from './Preview'
import { TitleLogo } from './TitleLogo'

const ROTATE_MS = 12_000
/** How far a finger moves sideways before the hero changes title. */
const SWIPE_PX = 50
/** After a finger lets go, the title stays this much longer: time to finish reading its overview. */
const TOUCH_HOLD_MS = 6000
/**
 * Most of the window; on a phone held upright about half, without the overview and genres, so
 * Continue watching starts on the first screen.
 */
const HEIGHT = 'h-[80vh] min-h-[520px] short:h-svh short:min-h-[340px] phone:h-[52svh] phone:min-h-[400px]'

export function Hero({ items }: { items: BaseItemDto[] | undefined }) {
  const t = useT()
  const navigate = useNavigate()
  const [index, setIndex] = useState(0)
  const count = items?.length ?? 0
  const touchX = useRef<number>(undefined)
  // Held while the pointer is over it or focus is in it (reading, or about to press Play), or a
  // finger on it and a while after, and stopped for good with its pause button.
  const [held, setHeld] = useState(false)
  const [paused, setPaused] = useState(false)
  // A clip playing holds the title too: the next comes once it's over.
  const [previewing, setPreviewing] = useState(false)
  const release = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(release.current), [])

  // Each title gets its full time, also after a swipe or a tick chose it.
  useEffect(() => {
    if (count < 2 || held || paused || previewing || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), ROTATE_MS)
    return () => clearTimeout(timer)
  }, [count, index, held, paused, previewing])

  // The art of the title showing, and of those shown before; the next one's halfway through its
  // time. On a slow line the first picture doesn't share it with all the others.
  const next = count ? (index + 1) % count : 0
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(() => {
    const add = (i: number) => setShown((s) => (s.has(i) ? s : new Set([...s, i])))
    add(index)
    const timer = setTimeout(() => add(next), ROTATE_MS / 2)
    return () => clearTimeout(timer)
  }, [index, next])

  const item = items?.[index]
  // Nothing to feature (no backdrops anywhere, or it didn't load): the rows start below the header.
  if (!item) return items ? <div className="h-48" /> : <Skeleton shape="item" className={`rounded-none ${HEIGHT}`} />

  return (
    <section
      className={`relative w-full overflow-hidden ${HEIGHT}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
      // On a phone the ticks make way for the buttons: a swipe moves between titles instead.
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX
        clearTimeout(release.current)
        setHeld(true)
      }}
      onTouchEnd={(e) => {
        const dx = (e.changedTouches[0]?.clientX ?? 0) - (touchX.current ?? 0)
        touchX.current = undefined
        release.current = setTimeout(() => setHeld(false), TOUCH_HOLD_MS)
        if (count > 1 && Math.abs(dx) > SWIPE_PX) setIndex((i) => (i + (dx < 0 ? 1 : -1) + count) % count)
      }}
    >
      <Backdrop>
        {items!.map(
          (it, i) => (i === index || shown.has(i)) && <HeroArt key={it.Id} item={it} visible={i === index} />,
        )}
        <Preview key={item.Id} itemId={item.Id ?? undefined} delay={2500} active={!paused} onPlaying={setPreviewing} />
      </Backdrop>

      {/* Clear of the rows laid over the hero's foot (Home's -mt-24), on a short phone too. */}
      <div key={item.Id} className="absolute right-6 bottom-[max(18%,8rem)] left-6 max-w-xl short:bottom-28 sm:right-auto animate-[fade-up_700ms_var(--ease)] sm:left-10 lg:left-16">
        {/* The featured title is a heading under Home's own (h1, Home.tsx), shown as its logo. */}
        <TitleLogo
          item={item}
          as="h2"
          imgClassName="mb-5 max-h-24 max-w-[70%] object-contain object-left sm:max-h-28 short:mb-3 short:max-h-14 phone:mb-4 phone:max-h-20"
          fallback={
            <Heading level={2} as="h2" className="mb-5">
              {item.Name}
            </Heading>
          }
        />
        <Meta item={item} compact />
        <p className="mt-4 phone:hidden line-clamp-2 text-15 text-foreground-soft sm:line-clamp-3 sm:text-body short:mt-3 short:line-clamp-1">{item.Overview}</p>
        {/* Down from here goes into the rows, and Up from the first row comes back. */}
        <div data-roving-above onKeyDown={onAboveKeyDown} className="mt-8 flex flex-wrap gap-3 short:mt-5 phone:mt-6">
          <PlayButton item={item} />
          <Button variant="secondary" size="lg" onClick={() => navigate(titlePath(item.Id))}>
            <InfoIcon />
            {t.title.moreInfo}
          </Button>
        </div>
      </div>

      {/* Below md the ticks make way: the pause alone, in the corner, so a phone can stop the change too. */}
      {count > 1 && (
        <Button
          variant="secondary"
          size="icon-sm"
          aria-label={paused ? t.title.playHero : t.title.pauseHero}
          onClick={() => setPaused((p) => !p)}
          className="absolute top-[calc(env(safe-area-inset-top)+4.5rem)] right-4 md:hidden"
        >
          {paused ? <PlayIcon className="fill-current" /> : <PauseIcon className="fill-current" />}
        </Button>
      )}

      {/* Beside the buttons, never over them: with many titles the ticks narrow to fit. */}
      {count > 1 && (
        <div className="absolute right-6 bottom-[max(18%,8rem)] hidden short:bottom-28 max-w-[calc(100%-27rem)] items-center gap-3 sm:right-10 md:flex lg:right-16">
          <PreviewSound visible={previewing} className="size-9" />
          {/* On the menu's glass: they show over a bright picture too. */}
          <div className="nav-glass flex min-w-0 items-center gap-1 rounded-full py-1 pr-2.5 pl-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={paused ? t.title.playHero : t.title.pauseHero}
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? <PlayIcon className="fill-current" /> : <PauseIcon className="fill-current" />}
            </Button>
            {/* One tab stop: the current title's tick, and the arrow keys to the others. */}
            <div
              className="flex min-w-0 items-center gap-1"
              onKeyDown={(e) => {
                const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                if (!step) return
                e.preventDefault()
                const to = (index + step + count) % count
                setIndex(to)
                ;(e.currentTarget.children[to] as HTMLElement | undefined)?.focus()
              }}
            >
              {items!.map((it, i) => (
                <button
                  key={it.Id}
                  type="button"
                  tabIndex={i === index ? 0 : -1}
                  aria-label={t.title.showInHero(it.Name ?? '')}
                  aria-current={i === index}
                  onClick={() => setIndex(i)}
                  className="group/tick focus-ring rounded-full p-1"
                >
                  {/* Apple's dots: the title showing a little larger and white. */}
                  <span
                    className={`block rounded-full transition-[background-color,width,height] duration-(--duration) ${
                      i === index ? 'size-2 bg-foreground' : 'size-1.5 bg-foreground/35 group-hover/tick:bg-foreground/70'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
