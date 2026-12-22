import { useState, type ComponentProps, type ReactNode } from 'react'

interface PictureProps extends Omit<ComponentProps<'img'>, 'src' | 'alt' | 'onError'> {
  src: string | undefined
  /** In its place when there is none, or it doesn't load; nothing by default. */
  fallback?: ReactNode
}

/**
 * A picture the server lists but may not be able to send (moved since the scan, a disk in
 * trouble): the fallback, or nothing, rather than the browser's broken-image mark. Kept by
 * address, so a new one is tried. Every picture so far only decorates (the title is said beside
 * it), so its alt is empty.
 */
export function Picture({ src, fallback = null, ...props }: PictureProps) {
  const [failed, setFailed] = useState<string>()
  if (!src || failed === src) return fallback
  return <img {...props} src={src} alt="" onError={() => setFailed(src)} />
}
