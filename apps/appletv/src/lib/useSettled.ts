import { useEffect, useState } from 'react'

/** A value once it has stayed the same for `ms`; the first one at once (as the web's). */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    if (settled === undefined) {
      setSettled(value)
      return
    }
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the settled value lets the first one through, it isn't watched
  }, [value, ms])
  return settled
}
