import { Button } from '@zonsh/ui'
import { useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router'
import { MoonBackdrop } from '../components/MoonBackdrop'
import { HaloSpinner } from '../components/HaloSpinner'
import { useT } from '../i18n'
import { join, useParty, type PartyProblem } from '../lib/party'
import { quietly } from '../lib/errors'
import { useFocusHeadingOnLeave } from '../lib/useLoadFailure'

/** An invite link: joins the party, then the player opens on what it plays (PartyNavigator). */
export function JoinParty() {
  const t = useT()
  const { id } = useParams()
  const problem = useParty((s) => s.problem)
  const enter = (groupId: string) => void join(groupId).catch(quietly('joining the watch party'))
  useEffect(() => {
    if (id && useParty.getState().groupId !== id) enter(id)
  }, [id])

  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <MoonBackdrop />
      {problem ? (
        <JoinFailure problem={problem} onRetry={id ? () => enter(id) : undefined} />
      ) : (
        <>
          <HaloSpinner />
          <h1 className="text-17 text-foreground">{t.party.joining}</h1>
        </>
      )}
    </main>
  )
}

/** Why the join failed, with another go where one may help, and the way home. */
function JoinFailure({ problem, onRetry }: { problem: PartyProblem; onRetry?: () => void }) {
  const t = useT()
  // Retry takes this away with its button: focus goes to the joining heading that replaces it,
  // which a screen reader then reads, rather than dropping to the page.
  const root = useRef<HTMLDivElement>(null)
  useFocusHeadingOnLeave(root, () => document.querySelector<HTMLElement>('main h1'), { later: true })
  return (
    <div ref={root} role="alert" className="flex flex-col items-center gap-6">
      <h1 className="max-w-sm text-17 text-foreground">{t.party[problem]}</h1>
      <div className="flex flex-wrap justify-center gap-3">
        {/* Only a join that failed on the way is worth another go: an ended party stays ended. */}
        {problem === 'failed' && onRetry && <Button onClick={onRetry}>{t.errors.retry}</Button>}
        <Button variant={problem === 'failed' ? 'secondary' : undefined} nativeButton={false} render={<Link to="/" />}>
          {t.party.home}
        </Button>
      </div>
    </div>
  )
}
