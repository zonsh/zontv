import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button } from '@zonsh/ui'
import { idOf } from '@zontv/core'
import { CloseIcon, FilmIcon } from 'licht-icons/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../i18n'
import { useDiscover } from '../lib/discover'
import { isTv } from '../tv/detect'
import { useBack } from '../tv/spatial'

/**
 * Trailer, beside Play: the trailer over the whole screen, with sound (the press allows it).
 * Nothing where the title has none.
 */
export function TrailerButton({ item, className, tv = false }: { item: BaseItemDto; className?: string; tv?: boolean }) {
  const t = useT()
  // From the discovery file: TMDB's, German where there's one.
  const key = useDiscover().data?.trailer(idOf(item))
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => {
    setOpen(false)
    requestAnimationFrame(() => button.current?.focus())
  }, [])
  if (!key) return null
  return (
    <>
      {tv ? (
        <Button ref={button} size="lg" variant="secondary" data-tv-focus onClick={() => setOpen(true)}>
          <FilmIcon />
          {t.title.trailer}
        </Button>
      ) : (
        // Round, its sign alone, as My list beside it: its name said and shown on pointing.
        <Button ref={button} variant="secondary" size="icon" onClick={() => setOpen(true)} aria-label={t.title.trailer} title={t.title.trailer} className={`size-(--control-h-lg) ${className ?? ''}`}>
          <FilmIcon />
        </Button>
      )}
      {open && <TrailerPlayer youtube={key} title={item.Name ?? ''} onClose={close} />}
    </>
  )
}

function TrailerPlayer({ youtube, title, onClose }: { youtube: string; title: string; onClose: () => void }) {
  const t = useT()
  const closeButton = useRef<HTMLButtonElement>(null)
  const tv = isTv
  useEffect(() => {
    closeButton.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const scroll = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.documentElement.style.overflow = scroll
    }
  }, [onClose])
  useBack(
    useCallback(() => {
      onClose()
      return true
    }, [onClose]),
  )
  const lang = document.documentElement.lang || 'de'
  const src = `https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1&rel=0&playsinline=1&hl=${lang}&cc_lang_pref=${lang}${tv ? '&controls=0' : ''}`
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${t.title.trailer}: ${title}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black">
      {/* On the TV the remote stays with the page (its Back closes), so the player takes no focus. */}
      <iframe
        src={src}
        title={`${t.title.trailer}: ${title}`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        tabIndex={tv ? -1 : undefined}
        className={`aspect-video max-h-full w-full border-0 ${tv ? 'pointer-events-none' : ''}`}
      />
      <Button
        ref={closeButton}
        data-tv-focus
        variant="secondary"
        size={tv ? 'lg' : 'icon'}
        onClick={onClose}
        aria-label={t.title.close}
        className="absolute top-4 right-4 mr-[max(0px,calc(var(--window-controls-end,0px)-1rem))] sm:top-6 sm:right-6"
      >
        <CloseIcon />
        {tv && t.title.close}
      </Button>
    </div>,
    document.body,
  )
}
