import { useCallback, useEffect, useId, useState, useSyncExternalStore, type RefObject } from 'react'

/** The clips that would play now, the latest last: that one does, the others wait where they are. */
let wanting: string[] = []
const listeners = new Set<() => void>()
const change = (next: string[]) => {
  wanting = next
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Whether this clip is the one to play. One at a time on a page: a card pointed at takes over from
 * the large clip at the top, which goes on where it was once the pointer has left the card.
 */
export function useOnePreview(wants: boolean): boolean {
  const id = useId()
  useEffect(() => {
    if (!wants) return
    change([...wanting, id])
    return () => change(wanting.filter((other) => other !== id))
  }, [wants, id])
  return useSyncExternalStore(
    subscribe,
    useCallback(() => wants && wanting.at(-1) === id, [wants, id]),
    () => false,
  )
}

/** Whether enough of the element is on screen for its clip to be watched (a third). */
export function useInView(ref: RefObject<Element | null>, enabled: boolean): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    const watch = new IntersectionObserver(([entry]) => entry && setSeen(entry.intersectionRatio >= 0.33), { threshold: [0, 0.33] })
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref, enabled])
  return enabled && seen
}
