import { Button } from '@zonsh/ui'
import { useLayoutEffect, useRef, useState } from 'react'
import { useT } from '../i18n'

/** A description kept to two lines, with "Show more" when there is more than fits. */
export function Overview({ text }: { text?: string | null }) {
  const t = useT()
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)

  // Measured while clamped, and again whenever the width changes the line breaks.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || expanded) return
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [text, expanded])

  if (!text) return null
  return (
    <div className="mt-3">
      <p
        ref={ref}
        id="overview"
        // Synopses come with their paragraphs (AniList's do), which stay apart.
        className={`text-body whitespace-pre-line text-foreground-soft ${expanded ? '' : 'line-clamp-2'}`}
      >
        {text}
      </p>
      {(overflows || expanded) && (
        <Button
          variant="link"
          aria-expanded={expanded}
          aria-controls="overview"
          onClick={() => setExpanded((e) => !e)}
          className="mt-1 text-15 text-foreground"
        >
          {expanded ? t.title.showLess : t.title.showMore}
        </Button>
      )}
    </div>
  )
}
