import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useState, type ReactNode } from 'react'
import { logoImage } from '../lib/images'

/**
 * The logos the server listed but couldn't send, this visit: Home's hero comes back to its titles
 * every few seconds, and each time would show a gap until the logo failed again.
 */
const unsent = new Set<string>()

/**
 * A title's heading as its logo, where it has one that loads; else `fallback`, the heading with its
 * name. Shared by Home's hero and the title's page.
 */
export function TitleLogo({
  item,
  as: Tag,
  className,
  imgClassName,
  fallback,
}: {
  item: BaseItemDto
  /** The heading's level on its page. */
  as: 'h1' | 'h2'
  className?: string
  imgClassName?: string
  fallback: ReactNode
}) {
  const logo = logoImage(item)
  // Only to draw again once the logo fails: what failed is kept in `unsent`.
  const [, setFailed] = useState<string>()
  if (!logo || unsent.has(logo)) return fallback
  return (
    <Tag className={className}>
      <img
        src={logo}
        alt={item.Name ?? ''}
        onError={() => {
          unsent.add(logo)
          setFailed(logo)
        }}
        className={imgClassName}
      />
    </Tag>
  )
}
