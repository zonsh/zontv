import { useRef, useState } from 'react'

/**
 * An action that runs one at a time: a second Enter or a double click while it's on its way is let
 * go, not sent again (the same wrong password twice counts twice toward the server's lockout; a
 * title would open twice). A ref, so two in the same frame are caught; `pending` for the button.
 */
export function useExclusive<A extends unknown[]>(action: (...args: A) => Promise<void>) {
  const running = useRef(false)
  const [pending, setPending] = useState(false)
  const run = async (...args: A) => {
    if (running.current) return
    running.current = true
    setPending(true)
    try {
      await action(...args)
    } finally {
      running.current = false
      setPending(false)
    }
  }
  return { run, pending }
}
