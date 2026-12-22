import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { HostInstance } from 'react-native'
import { useIsFront } from './navigation'

/** A view as a ref holds it, and a ref as a function that takes one. */
export type Host = HostInstance
export type Attach = (view: Host | null) => void
/** A view the focus can be sent to: the TV fork adds this to every host view, without a type for it. */
type Focusable = Host & { requestTVFocus?: () => void }

/** Sends the focus to a view, if it's still there. */
export const sendFocus = (view: Host | null | undefined): void => (view as Focusable | null | undefined)?.requestTVFocus?.()

interface Memory {
  /** A control took the focus. */
  took: (view: Host | null) => void
  /** A control that wants it as it appears. */
  wants: (view: Host | null) => void
}
const Remembered = createContext<Memory>({ took: () => {}, wants: () => {} })
export const FocusMemory = Remembered.Provider

/** After this long a screen that asked for the focus and didn't get it asks once more. */
const ASK_AGAIN_MS = 400
/** A screen that comes back is on show within this. */
const BACK_MS = 60

/**
 * One screen's focus: where it was, and where it should start.
 *
 * Coming back, it goes to the card it was left on.
 *
 * Starting, tvOS takes a view's `hasTVPreferredFocus` as it appears, but not always while screens
 * change over: the first screen after a sign-in had no focus at all, and a press did nothing. So
 * whoever wanted it is sent it once more a moment later, unless something has it by then.
 */
export function useFocusMemory(): Memory {
  const last = useRef<Host>(null)
  const wanting = useRef<Host>(null)
  const away = useRef(false)
  const front = useIsFront()
  const ask = useCallback(() => {
    if (!last.current && !away.current) sendFocus(wanting.current)
  }, [])
  useEffect(() => {
    if (!front) {
      away.current = true
      return
    }
    if (!away.current) return
    away.current = false
    // Once the screen is on show again: what's hidden can't take it.
    const timer = setTimeout(() => sendFocus(last.current), BACK_MS)
    return () => clearTimeout(timer)
  }, [front])
  return useMemo(
    () => ({
      took: (view) => (last.current = view),
      wants: (view) => {
        wanting.current = view
        if (view) setTimeout(ask, ASK_AGAIN_MS)
      },
    }),
    [ask],
  )
}

/** For a control: `attach` is its ref (passed on to `outer`), `remember` is called as it takes the focus, `preferred` is its hasTVPreferredFocus, `self` the view. */
export function useRememberFocus({ outer, preferred = false }: { outer?: Attach; preferred?: boolean } = {}) {
  const { took, wants } = use(Remembered)
  const own = useRef<Host>(null)
  const attach = useCallback(
    (view: Host | null) => {
      own.current = view
      outer?.(view)
    },
    [outer],
  )
  useEffect(() => {
    if (preferred) wants(own.current)
  }, [preferred, wants])
  // Asked for once: a view that goes on preferring the focus takes it again whenever its place is
  // laid out anew (Home coming back under the menu, whose own focus it pulled away).
  const [had, setHad] = useState(false)
  const remember = useCallback(() => {
    took(own.current)
    setHad(true)
  }, [took])
  return { attach, remember, preferred: preferred && !had, self: useCallback(() => own.current, []) }
}
