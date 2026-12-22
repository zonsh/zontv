import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

/** Whether a screen reader is on: what moves by itself then stays, or it would move from under it. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn)
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setOn)
    return () => subscription.remove()
  }, [])
  return on
}
