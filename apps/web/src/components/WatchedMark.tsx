import { CheckIcon } from 'licht-icons/react'
import { useT } from '../i18n'

/** Seen: a tick in the picture's corner. */
export function WatchedMark() {
  const t = useT()
  return (
    <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-background/85 text-foreground">
      <CheckIcon className="size-3.5" aria-hidden />
      <span className="sr-only">{t.title.watched}</span>
    </span>
  )
}
