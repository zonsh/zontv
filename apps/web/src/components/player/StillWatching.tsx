import { Button, Heading } from '@zonsh/ui'
import { useT } from '../../i18n'

/** Several episodes in a row without anyone touching anything: is anyone still there? */
export function StillWatching({ next, onContinue, onStop }: { next: string; onContinue: () => void; onStop: () => void }) {
  const t = useT()
  return (
    <div role="dialog" aria-labelledby="still-watching" className="flex size-full items-center justify-center bg-black/85 px-6">
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <Heading level={2} id="still-watching">
          {t.player.stillWatching}
        </Heading>
        {next && <p className="text-15 text-foreground-soft">{t.player.nextTitle(next)}</p>}
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Button size="lg" autoFocus onClick={onContinue}>
            {t.player.keepWatching}
          </Button>
          <Button size="lg" variant="secondary" onClick={onStop}>
            {t.player.stopWatching}
          </Button>
        </div>
      </div>
    </div>
  )
}
