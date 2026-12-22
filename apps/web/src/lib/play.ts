import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { toast } from '@zonsh/ui'
import { playLabel } from '@zontv/core'
import { useLocation, useNavigate } from 'react-router'
import { useT } from '../i18n'
import { describeProblem } from './errors'
import { resolvePlayable } from './queries'
import { watchPath } from './routes'
import { serverName } from './session'
import { useExclusive } from './useExclusive'

/** Starts a title where it was left: an episode or film at its position, a show at its next episode. */
export function usePlay(item: BaseItemDto) {
  const t = useT()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const label = playLabel(item, t)

  // One start at a time: a double click would otherwise open the player twice, and its Back
  // would land on the same player.
  const { run: play, pending: busy } = useExclusive(async () => {
    try {
      const target = await resolvePlayable(item)
      // Already there (started from the player itself): no second history entry to step back through.
      if (target?.Id) navigate(watchPath(target), { replace: pathname === watchPath(target) })
      // A show whose episodes haven't come in yet.
      else toast(t.title.noEpisodes)
    } catch (error) {
      // Said here as well: the connection notice only tells how the server stands. Offline, with
      // nothing cached, askNow fails without asking at all (core's OfflineError), which reads as
      // the device being offline rather than the server failing.
      toast.error(describeProblem(error, t, { server: serverName() }))
    }
  })

  return { play, busy, label }
}
