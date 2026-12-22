import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { idOf, titlePage } from '@zontv/core'
import { createContext, use, useEffect, useRef } from 'react'
import { TVEventControl } from 'react-native'
import type { ScreenName, Screens, Target } from './stack'

/** Going from screen to screen, and the remote's Back; the stack itself is components/Navigator. */

export interface Go {
  navigate: (...target: Target) => void
  replace: (...target: Target) => void
  /** From the start again, at one screen. */
  reset: (...target: Target) => void
  goBack: () => void
  canGoBack: () => boolean
}
export const Navigation = createContext<Go | null>(null)
/** Whether the screen this is in is the one in front. */
export const Front = createContext(true)

export function useGo(): Go {
  const go = use(Navigation)
  if (!go) throw new Error('useGo outside the navigator')
  return go
}
export const useIsFront = () => use(Front)

/** A title's page: an episode's is its show's, open at its season (core's titlePage). */
export const titleParams = (item: BaseItemDto): Screens['Title'] => titlePage(item)
export const watchParams = (item: BaseItemDto, start?: number): Screens['Watch'] => ({ id: idOf(item), ...(start !== undefined && { start }) })

interface Step {
  /** One step back, if there is one here. */
  take: () => boolean
  leaves: boolean
}
/** Who answers Back, the last one first. */
const steps: Step[] = []

/** Back was pressed: whoever has a step takes it. */
export function answer(): boolean {
  return [...steps].reverse().some((s) => s.take())
}
/** Not listened to at all where Back leaves the app: tvOS must see the press itself (useBack). */
function listen() {
  if (steps.at(-1)?.leaves) TVEventControl.disableTVMenuKey()
  else TVEventControl.enableTVMenuKey()
}
export function join(step: Step) {
  steps.push(step)
  listen()
  return () => {
    steps.splice(steps.indexOf(step), 1)
    listen()
  }
}

/**
 * The remote's Back (Menu) on the screen in front. `step` takes one step and says whether it did;
 * where it didn't, the screen is left.
 *
 * With `leaves`, the press isn't taken at all, so tvOS sees it and goes to its home screen, as
 * Apple requires of an app's first screen. That is why it's said beforehand rather than answered.
 */
export function useBack(step: () => boolean, { leaves = false }: { leaves?: boolean } = {}): void {
  const front = useIsFront()
  const latest = useRef(step)
  useEffect(() => {
    latest.current = step
  })
  useEffect(() => (front ? join({ take: () => latest.current(), leaves }) : undefined), [front, leaves])
}

export type ScreenProps<N extends ScreenName> = { params: Screens[N] }
