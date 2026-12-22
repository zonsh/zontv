import { useEffect, useState } from 'react'

/** A value once it has stayed the same for `ms`; the first one at once. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    if (settled === undefined) {
      setSettled(value)
      return
    }
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
    // The settled value is read to let the first one through at once, not watched.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [value, ms])
  return settled
}
