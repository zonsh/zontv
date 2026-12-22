import { useEffect } from 'react'
import { AccessibilityInfo } from 'react-native'

/**
 * Says `text` to a screen reader once each time it appears or changes. For what replaces a
 * spinner in place (a failure, an empty list, a search's results): zon/ui native's Text, Alert
 * and Empty have no live region, so focus stays where it was and nothing would be heard.
 */
export function useAnnounce(text: string | undefined): void {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text)
  }, [text])
}
