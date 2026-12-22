import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useT } from '../i18n'
import { leave, listen, shownNow, stayed } from './exit'
import { focus, focusDefault } from './spatial'

/**
 * "Leave ZonTV?" in a TV app: Back on the first page, with the menu open, asks this rather than
 * going round between the menu and the page (LG and Amazon ask every app to offer leaving there).
 * Leaving closes the app (exit.ts); staying puts the focus back where it was.
 */
export function ExitPrompt() {
  const t = useT()
  const shown = useSyncExternalStore(listen, shownNow)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!shown) return
    const id = requestAnimationFrame(() => box.current && focusDefault(box.current))
    return () => cancelAnimationFrame(id)
  }, [shown])
  if (!shown) return null
  const stay = () => {
    const back = stayed()
    requestAnimationFrame(() => focus(back))
  }
  const button =
    'h-16 min-w-[220px] rounded-full px-10 text-24 font-medium text-foreground/80 outline-none bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] focus:bg-foreground focus:text-background'
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-md">
      <div
        ref={box}
        role="alertdialog"
        aria-modal
        aria-labelledby="tv-exit-title"
        data-tv-scope
        data-tv-group="row"
        // Inside a scope the remote's Back comes as Escape (spatial.ts): it stays.
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          stay()
        }}
        className="flex flex-col items-center gap-12 rounded-[40px] bg-[rgb(36_36_40/0.85)] px-20 py-16 shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_30px_80px_rgb(0_0_0/0.6)]"
      >
        <h2 id="tv-exit-title" className="font-heading text-[52px] leading-tight text-foreground">
          {t.nav.exitTitle}
        </h2>
        <div className="flex gap-6">
          <button type="button" data-tv-focus data-tv-grows onClick={leave} className={button}>
            {t.nav.exit}
          </button>
          <button type="button" data-tv-focus data-tv-grows data-tv-default onClick={stay} className={button}>
            {t.nav.stay}
          </button>
        </div>
      </div>
    </div>
  )
}
