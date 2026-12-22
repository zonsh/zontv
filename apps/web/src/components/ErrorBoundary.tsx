import { Button, Empty, EmptyActions, EmptyDescription, EmptyMedia, EmptyTitle } from '@zonsh/ui'
import { WarningIcon } from 'licht-icons/react'
import { Component, type ReactNode, useRef } from 'react'
import { useT } from '../i18n'
import { Link } from 'react-router'
import { codeNotLoaded, describeProblem } from '../lib/errors'
import { serverName } from '../lib/session'
import { useFailures, useFocusHeadingOnLeave } from '../lib/useLoadFailure'

interface State {
  error?: Error
  /** The resetKey the current error belongs to. */
  key?: string
}

/**
 * Shows what broke instead of leaving a blank screen. A new `resetKey` (the location, on any
 * navigation) clears the error without remounting what is inside, so the header and its state
 * survive; "Try again" clears it in place, and a page whose code didn't come offers a reload.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = {}

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  static getDerivedStateFromProps(props: { resetKey?: string }, state: State): State | null {
    return props.resetKey !== state.key ? { key: props.resetKey, error: undefined } : null
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const notLoaded = codeNotLoaded(error)
    return (
      // Words, never the library's own English or a TypeError's text: those only in development.
      <Problem
        title={(t) => t.errors.title}
        description={(t) => (notLoaded ? t.errors.pageNotLoaded : describeProblem(error, t, { server: serverName() }))}
        onRetry={notLoaded ? () => location.reload() : () => this.setState({ error: undefined })}
        retryLabel={notLoaded ? (t) => t.errors.reload : undefined}
      >
        {import.meta.env.DEV && (
          <pre className="mt-6 max-h-80 max-w-2xl overflow-auto text-left font-mono text-12 text-muted-foreground">
            {error.message}
            {'\n'}
            {error.stack}
          </pre>
        )}
      </Problem>
    )
  }
}

/**
 * A page whose own data didn't load: why, another try, and the way home. `retrying` (the query's
 * isFetching), as for LoadError: the try shows it's under way, a second failure is said again,
 * and one that works puts the focus on the page's own heading.
 */
export function QueryError({ error, onRetry, retrying }: { error: Error; onRetry?: () => void; retrying?: boolean }) {
  return (
    <Problem
      title={(t) => t.title.notLoaded}
      description={(t) => describeProblem(error, t, { server: serverName() })}
      onRetry={onRetry}
      retrying={retrying}
    />
  )
}

/**
 * In place of what didn't load: why, in words, and another try. It's an alert, as it often takes a
 * skeleton's place with nothing else said. A failed query stays failed while it's asked again
 * (TanStack keeps the error until an answer), so `retrying` (the query's isFetching) shows the try
 * is under way, and a second failure isn't mistaken for a button that did nothing.
 *
 * Both outcomes are heard, not only seen. A try that fails again puts its reason in anew, which a
 * screen reader says again (the same words left in place it wouldn't). One that works takes this
 * away with the Retry button that had the focus, so the focus goes to the heading above it rather
 * than to nowhere, and the heading says what's there now.
 */
export function LoadError({
  error,
  onRetry,
  retrying,
  className,
}: {
  error: unknown
  onRetry: () => void
  retrying?: boolean
  className?: string
}) {
  const t = useT()
  const root = useRef<HTMLDivElement>(null)
  const failures = useFailures(retrying)
  useFocusHeadingOnLeave(root, headingBefore)
  return (
    <Empty ref={root} role="alert" className={className ?? 'py-24'}>
      <EmptyMedia variant="icon">
        <WarningIcon />
      </EmptyMedia>
      <EmptyTitle>{t.errors.notLoaded}</EmptyTitle>
      <EmptyDescription key={failures}>{describeProblem(error, t, { server: serverName() })}</EmptyDescription>
      <EmptyActions>
        <Button variant="secondary" onClick={onRetry} loading={retrying} loadingLabel={t.errors.retry}>
          {t.errors.retry}
        </Button>
      </EmptyActions>
    </Empty>
  )
}

/** The last heading before `node` on the page: its section's (Episodes), or the page's own. */
function headingBefore(node: HTMLElement): HTMLElement | undefined {
  const headings = Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3'))
  return headings.filter((h) => node.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_PRECEDING).at(-1)
}

function Problem({
  title,
  description,
  onRetry,
  retrying,
  retryLabel,
  children,
}: {
  // Functions of the words: the boundary is a class and can't use hooks itself.
  title: (t: ReturnType<typeof useT>) => string
  description: (t: ReturnType<typeof useT>) => string
  onRetry?: () => void
  retrying?: boolean
  retryLabel?: (t: ReturnType<typeof useT>) => string
  children?: ReactNode
}) {
  const t = useT()
  const root = useRef<HTMLDivElement>(null)
  const failures = useFailures(retrying)
  // The whole page goes, so the heading is the page's own that comes in its place.
  useFocusHeadingOnLeave(root, () => document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('h1'), { later: true })
  return (
    <div ref={root} className="flex min-h-dvh items-center justify-center px-6 py-24">
      {/* A polite status, not an alert: the heading, focused on arrival, says it at first. A try
          that fails again puts the reason in anew, which is then said rather than left unchanged. */}
      <Empty role="status">
        <EmptyMedia variant="icon">
          <WarningIcon />
        </EmptyMedia>
        {/* The whole page: its heading, where focus lands after a navigation (App). */}
        <EmptyTitle render={<h1 />}>{title(t)}</EmptyTitle>
        <EmptyDescription key={failures}>{description(t)}</EmptyDescription>
        <EmptyActions>
          {onRetry && (
            <Button variant="primary" onClick={onRetry} loading={retrying} loadingLabel={retryLabel ? retryLabel(t) : t.errors.retry}>
              {retryLabel ? retryLabel(t) : t.errors.retry}
            </Button>
          )}
          {/* In the app, not a reload: the cache and the header stay, and the navigation clears a crash. */}
          <Button variant={onRetry ? 'secondary' : 'primary'} nativeButton={false} render={<Link to="/" />}>
            {t.errors.backHome}
          </Button>
        </EmptyActions>
        {children}
      </Empty>
    </div>
  )
}
