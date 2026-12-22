import { toast } from '@zonsh/ui'
import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { useT } from '../i18n'
import { loadOnce } from '../lib/loadOnce'
import { codeNotLoaded } from '../lib/errors'

/**
 * A part of a page whose code comes when first needed (a card's panel, the card menu, an admin's
 * dialog), asked for as a page's is (loadOnce: once more after a moment). If it still doesn't come,
 * it takes only itself away, not the page around it: a toast says so and `onFail` closes it. The
 * next opening asks again, on a fresh lazy component, as React keeps a failed one failed; a browser
 * that keeps a failed import for the tab fails it again, which is why the toast also says to reload.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>) {
  const preload = loadOnce(load)
  const make = () => lazy(() => preload().then((Part) => ({ default: Part })))
  let Lazy = make()
  function Part(props: P & { onFail: () => void }) {
    const t = useT()
    return (
      <PartBoundary
        onFail={() => {
          Lazy = make()
          toast.error(t.errors.partNotLoaded)
          props.onFail()
        }}
      >
        <Suspense fallback={null}>
          <Lazy {...props} />
        </Suspense>
      </PartBoundary>
    )
  }
  return { Part, preload }
}

/** Shows nothing for a part whose code didn't come; anything else it did wrong goes on up to the page's boundary. */
class PartBoundary extends Component<{ children: ReactNode; onFail: () => void }, { error?: unknown }> {
  state: { error?: unknown } = {}

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  componentDidCatch(error: unknown) {
    if (codeNotLoaded(error)) this.props.onFail()
  }

  render() {
    const { error } = this.state
    if (error === undefined) return this.props.children
    if (!codeNotLoaded(error)) throw error
    return null
  }
}
