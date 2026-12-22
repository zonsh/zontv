import { type RefObject, useLayoutEffect, useRef, useState } from 'react'

// What a failure shown in place of something (LoadError, a page's QueryError, a Home row's) needs
// so that another try is heard, not only seen.

/**
 * How many tries have failed while this stayed up: a try that ended (`retrying` going false) with
 * it still here failed. Its reason, keyed on this, is put in anew and said again.
 */
export function useFailures(retrying: boolean | undefined): number {
  const busy = !!retrying
  const [wasBusy, setWasBusy] = useState(busy)
  const [failures, setFailures] = useState(0)
  if (wasBusy !== busy) {
    setWasBusy(busy)
    if (!busy) setFailures((n) => n + 1)
  }
  return failures
}

/**
 * When what `root` holds leaves the page with the focus in it (its Retry worked), the focus goes
 * to a heading rather than to nowhere: `heading` picks it, with the page as it is then. Run before
 * it leaves (a layout effect's cleanup), while the focus can still be seen to be in it; `later`
 * waits for what takes its place, for a heading that comes with it.
 */
export function useFocusHeadingOnLeave(
  root: RefObject<HTMLElement | null>,
  heading: (node: HTMLElement) => HTMLElement | null | undefined,
  { later }: { later?: boolean } = {},
) {
  const pick = useRef(heading)
  useLayoutEffect(() => {
    pick.current = heading
  })
  useLayoutEffect(() => {
    const node = root.current
    return () => {
      if (!node?.contains(document.activeElement)) return
      const move = () => {
        const target = pick.current(node)
        if (!target) return
        target.tabIndex = -1
        target.focus({ preventScroll: true })
      }
      if (later) queueMicrotask(move)
      else move()
    }
  }, [root, later])
}
