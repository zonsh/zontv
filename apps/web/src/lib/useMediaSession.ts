import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useEffect, useRef } from 'react'
import { useT } from '../i18n'
import { displayTitle, episodeLabel, isolated } from './format'
import { partyIntent } from './partyPlayer'

/** How often the lock screen hears where playback is (ms). */
const POSITION_MS = 5000

/**
 * The lock screen, the Now Playing of a phone or a Mac, and media keys: what plays, its picture,
 * and play, pause, the jumps and the next episode from there.
 */
export function useMediaSession(
  video: React.RefObject<HTMLVideoElement | null>,
  /** The title whose sources the player has: the video is there once there is one. */
  playing: string | undefined,
  item: BaseItemDto | undefined,
  poster: string | undefined,
  playNext: (() => void) | undefined,
) {
  const t = useT()
  const next = useRef(playNext)
  useEffect(() => {
    next.current = playNext
  })
  const hasNext = !!playNext

  useEffect(() => {
    if (!('mediaSession' in navigator) || !item) return
    const episode = item.Type === 'Episode'
    navigator.mediaSession.metadata = new MediaMetadata({
      title: episode ? (item.Name ?? '') : displayTitle(item),
      artist: episode ? [item.SeriesName && isolated(item.SeriesName), episodeLabel(item, t)].filter(Boolean).join(' · ') : String(item.ProductionYear ?? ''),
      album: 'ZonTV',
      artwork: poster ? [{ src: new URL(poster, location.href).href }] : [],
    })
    return () => {
      navigator.mediaSession.metadata = null
    }
  }, [item, poster, t])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const session = navigator.mediaSession
    const el = () => video.current
    const seekBy = (seconds: number) => {
      partyIntent()
      const v = el()
      if (v) v.currentTime = Math.max(0, Math.min(v.duration || Infinity, v.currentTime + seconds))
    }
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      // In a watch party these are the viewer's own, as a tap would be.
      [
        'play',
        () => {
          partyIntent()
          // Refused (no gesture) or interrupted (a watch party pausing to wait for the group): expected.
          el()
            ?.play()
            .catch(() => undefined)
        },
      ],
      [
        'pause',
        () => {
          partyIntent()
          el()?.pause()
        },
      ],
      ['seekbackward', (d) => seekBy(-(d.seekOffset ?? 10))],
      ['seekforward', (d) => seekBy(d.seekOffset ?? 10)],
      [
        'seekto',
        (d) => {
          partyIntent()
          const v = el()
          if (v && d.seekTime != null) v.currentTime = d.seekTime
        },
      ],
      ['nexttrack', hasNext ? () => next.current?.() : null],
    ]
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler)
      } catch {
        // An action this browser doesn't know.
      }
    }
    // Where playback is, for the lock screen's timeline.
    let at = 0
    const position = () => {
      const v = el()
      if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return
      const now = performance.now()
      if (now - at < POSITION_MS && v.playbackRate === 1 && !v.seeking) return
      at = now
      try {
        session.setPositionState({ duration: v.duration, position: Math.min(v.currentTime, v.duration), playbackRate: v.playbackRate || 1 })
      } catch {
        // A position the browser won't take (a stream still opening).
      }
    }
    const v = el()
    const events = ['timeupdate', 'seeked', 'ratechange', 'loadedmetadata']
    for (const type of events) v?.addEventListener(type, position)
    return () => {
      for (const type of events) v?.removeEventListener(type, position)
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null)
        } catch {
          // As above.
        }
      }
    }
  }, [video, hasNext, playing])
}
