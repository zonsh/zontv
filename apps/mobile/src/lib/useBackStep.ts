import { useEffect, useRef } from 'react'
import { BackHandler } from 'react-native'

/** Android's Back, taken for a step within the screen (a PIN left, a code) rather than off it. None: Back as ever. */
export function useBackStep(step: (() => void) | undefined): void {
  const latest = useRef(step)
  useEffect(() => {
    latest.current = step
  })
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!latest.current) return false
      latest.current()
      return true
    })
    return () => subscription.remove()
  }, [])
}
