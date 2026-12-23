import { onlineManager, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { FRESH_ITEM_MS, playProblem, type TrackChoice } from '@zontv/core'
import { getT, type Messages } from '../i18n'
import { TICKS_PER_SECOND } from './format'
import { useParty } from './party'
import { rememberedTracks } from './profile'
import { itemQuery } from './queries'
import { askNow } from './queryClient'
import { serverName } from './session'
import { keptQuality, setUpPlayback, type PlayerSetup, type QualityId } from './versions'

/** In a watch party everyone streams at once, often through the same home upload: this, to begin with. */
export const PARTY_QUALITY: QualityId = '1080p'

/** A title's setup, with whose it is: the player stays from one episode to the next. */
export interface Prepared {
  id: string
  setup: PlayerSetup
  /** Where it resumes, in seconds: the stream loads from there. */
  startAt: number
  /** Set up again while the viewer had it paused: it stays so. */
  paused?: boolean
}

/**
 * The title's setup once it's ready: how it plays first, its menus, and where it resumes. Playback
 * belongs to the title id, not to the title's data: the data is refetched (and replaced) after
 * every progress report, and restarting on each refetch would loop forever.
 */
export function usePlaybackSetup(
  itemId: string | undefined,
  /** Counts the viewer's tries: a new one asks the server again after a failure. */
  attempt: number,
  onReady: (prepared: Prepared) => void,
  onError: (message: string) => void,
  /** The tracks chosen in this title just now, for a setup asked for again in the middle of it. */
  chosen: () => TrackChoice = () => ({}),
) {
  const qc = useQueryClient()
  const callbacks = useRef({ onReady, onError, chosen })
  useEffect(() => {
    callbacks.current = { onReady, onError, chosen }
  })
  useEffect(() => {
    if (!itemId) return
    let cancelled = false
    // Fresh, not from the cache: the progress may have moved since (played elsewhere, or a minute
    // ago). The page has just asked for it when it opened on this title: that answer is fresh.
    // Asked now (askNow), as on the phone: offline the cached title, or a failure at once, and the
    // player says so with Try again instead of waiting for the network (it has no ConnectionNotice).
    askNow(qc, { ...itemQuery(itemId), staleTime: FRESH_ITEM_MS })
      // A show starts with what was last chosen in it, on any device.
      .then(async (current) => [current, await rememberedTracks(current.SeriesId)] as const)
      .then(([current, remembered]) => {
        // In the language at the start: the menus are built once.
        // In a watch party, the party's quality and where the group starts it; else the device's own.
        const party = useParty.getState()
        const together = !!party.groupId && party.queue?.itemId === itemId
        return setUpPlayback(current, document.createElement('video'), getT(), { ...remembered, ...callbacks.current.chosen() }, together ? PARTY_QUALITY : keptQuality()).then((setup) => {
          if (cancelled) return
          const startTicks = together ? (party.queue?.startTicks ?? 0) : (current.UserData?.PlaybackPositionTicks ?? 0)
          callbacks.current.onReady({ id: itemId, setup, startAt: startTicks / TICKS_PER_SECOND })
        })
      })
      .catch((err: unknown) => !cancelled && callbacks.current.onError(playbackProblem(err, getT())))
    return () => {
      cancelled = true
    }
  }, [itemId, attempt, qc])
}

/**
 * Why playback can't start, in words (core's playProblem, as on the phone): the server's own codes
 * (NoCompatibleStream) mean nothing to a viewer.
 */
function playbackProblem(error: unknown, t: Messages): string {
  return playProblem(error, t, { online: onlineManager.isOnline(), server: serverName() })
}
