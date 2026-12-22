import type { SendCommand } from '@jellyfin/sdk/lib/generated-client/models'
import { onPartyCommand, partyPause, partyReady, partySeek, partyUnpause, serverNow, serverTime, useParty } from './party'
import { TICKS_PER_SECOND } from './format'
import { quietly } from './errors'

/** An event this soon after the player did the same itself is its own, not the viewer's (ms). */
const OWN_MS = 1000
/** A play, pause or seek this soon after a touch, a click or a key is the viewer's (ms). */
const INTENT_MS = 1500
/** Behind or ahead by less than this, the player plays on as it is (s). */
const IN_STEP_S = 0.04
/**
 * By more, it jumps there; in between it plays a little faster or slower until it's caught up (s).
 * A jump in a converted stream can restart the server's conversion, so it's kept for real gaps, and
 * after one the speed alone has a while to settle the rest.
 */
const JUMP_S = 3
const JUMP_AGAIN_MS = 10_000
/** How quickly a gap closes: it takes this long, at most 10% faster or slower (s). */
const CATCH_UP_S = 2
const MAX_RATE_CHANGE = 0.1
const CHECK_MS = 500
/** A stall shorter than this isn't worth holding up everyone for: the speed catches up after (ms). */
const STALL_MS = 1500
/** A seek takes a moment to load: after its own, the player waits this long before calling it a stall (ms). */
const AFTER_SEEK_MS = 2500
/** Seeks the viewer makes in a row (arrow keys) are sent as one (ms). */
const SEEK_SETTLE_MS = 300
/** How long the player waits for the group to answer its seek before it keeps in step again (ms). */
const SEEK_ANSWER_MS = 5000
/**
 * Ready means this much picture loaded ahead (s), or the file's end: with less, the first second
 * of playing runs dry again and holds everyone up anew. A browser that loads nothing while paused
 * (an iPhone, which plays only after a tap) is ready anyway after a while: the group starts, and
 * the tap on "watch along" brings it in where the group is.
 */
const READY_AHEAD_S = 5
const READY_ANYWAY_MS = 8000
/** Fired on the video by the "watch along" button, inside the tap: playback the browser held back. */
const JOIN_EVENT = 'zontv:party-join'

/**
 * How to keep in step, this far behind the group (s; negative: ahead), so long after the last jump
 * (ms): jump there when far off (not again straight away), else a little faster or slower, else as is.
 */
export function stepFor(behindS: number, sinceJumpMs: number): { kind: 'jump' } | { kind: 'rate'; rate: number } {
  if (Math.abs(behindS) > JUMP_S && sinceJumpMs > JUMP_AGAIN_MS) return { kind: 'jump' }
  if (Math.abs(behindS) <= IN_STEP_S) return { kind: 'rate', rate: 1 }
  // In whole percents: the browser leaves a rate that hasn't changed alone.
  return { kind: 'rate', rate: 1 + Math.round(Math.max(-MAX_RATE_CHANGE, Math.min(MAX_RATE_CHANGE, behindS / CATCH_UP_S)) * 100) / 100 }
}

const ticks = (seconds: number) => seconds * TICKS_PER_SECOND
const seconds = (ticks: number) => ticks / TICKS_PER_SECOND

// The viewer's last touch, click or key, or a lock screen's play and pause: what they did themselves.
let lastIntent = -Infinity
/** For a play or pause that doesn't come from the page (the lock screen, media keys). */
export function partyIntent() {
  lastIntent = performance.now()
}
const meant = () => performance.now() - lastIntent < INTENT_MS

/** Starts the playback the browser held back for a tap: call it from the tap itself. */
export function joinPlayback(video: HTMLVideoElement) {
  video.dispatchEvent(new Event(JOIN_EVENT))
}

/**
 * Has the video follow the party: the viewer's play, pause and seek go to the server instead of
 * the video, and the server's commands, timed by its clock, come back to every player alike. While
 * playing, the player keeps to where the group is by its speed, or by a jump when far off. What the
 * browser or the player does by itself (a stall, a reload) stays with this player. Returns what
 * stops it.
 */
export function followParty(video: HTMLVideoElement): () => void {
  // The player loads only the title's details until it plays; here it waits paused until it has
  // enough to start with everyone, so it loads ahead (Safari and Firefox go by this, Chrome loads anyway).
  const preload = video.preload
  video.preload = 'auto'
  const own = { play: 0, pause: 0, seek: 0 }
  const mine = (kind: keyof typeof own) => performance.now() - own[kind] < OWN_MS
  const play = () => {
    if (!video.paused) return
    own.play = performance.now()
    void video.play().catch((error: DOMException) => {
      // Sound without a tap first: the browser waits for one ("watch along").
      if (error.name === 'NotAllowedError') useParty.setState({ blocked: true })
    })
  }
  const pause = () => {
    if (video.paused) return
    own.pause = performance.now()
    video.pause()
  }
  // Where the player itself last went: a seek elsewhere, however soon after, is the viewer's.
  let ownTarget = -1
  const seekTo = (time: number) => {
    if (Math.abs(video.currentTime - time) < IN_STEP_S) return
    own.seek = performance.now()
    ownTarget = Math.max(0, time)
    video.currentTime = ownTarget
  }
  const ownSeek = () => mine('seek') && Math.abs(video.currentTime - ownTarget) < 0.5
  // Where the viewer went (sent once the presses settle), until the group's answer comes: meanwhile the player is far from where the
  // group was, and keeping in step mustn't jump it back (nor send that place instead).
  let sought: { to: number; at: number } | undefined
  let pendingSeek = false
  // How much picture is loaded past where it is (s).
  const ahead = () => {
    const { buffered, currentTime } = video
    for (let i = 0; i < buffered.length; i++) {
      if (buffered.start(i) <= currentTime + 0.1 && currentTime < buffered.end(i)) return buffered.end(i) - currentTime
    }
    return 0
  }
  /** Calls `then` once the picture can play from where it is, and on for a while. */
  let waiting: (() => void) | undefined
  const whenReady = (then: () => void) => {
    waiting?.()
    const since = performance.now()
    const check = () => {
      const toEnd = (video.duration || Infinity) - video.currentTime
      const enough =
        !video.seeking &&
        video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
        (ahead() >= Math.min(READY_AHEAD_S, toEnd - 0.5) || video.readyState === HTMLMediaElement.HAVE_ENOUGH_DATA)
      // A paused seek the browser doesn't load for stays "seeking" without a picture: after a while
      // that's as ready as it gets until it plays.
      if (!enough && (performance.now() - since < READY_ANYWAY_MS || video.readyState < HTMLMediaElement.HAVE_METADATA)) return
      stop()
      then()
    }
    const events = ['canplay', 'canplaythrough', 'seeked', 'loadeddata', 'progress']
    const timer = setInterval(check, CHECK_MS)
    const stop = () => {
      clearInterval(timer)
      for (const name of events) video.removeEventListener(name, check)
      if (waiting === stop) waiting = undefined
    }
    for (const name of events) video.addEventListener(name, check)
    waiting = stop
    check()
  }

  // Where the group is while it plays: at `when` (server time, ms), at `position` (s).
  let anchor: { when: number; position: number } | undefined
  let starting: ReturnType<typeof setTimeout> | undefined
  const expected = () => (anchor ? anchor.position + (serverNow() - anchor.when) / 1000 : undefined)

  const onCommand = (command: SendCommand) => {
    const { groupId, queue } = useParty.getState()
    if (command.GroupId !== groupId || (command.PlaylistItemId && command.PlaylistItemId !== queue?.playlistItemId)) return
    const position = seconds(command.PositionTicks ?? 0)
    const when = serverTime(command.When ?? new Date(serverNow()).toISOString())
    clearTimeout(starting)
    clearTimeout(stall)
    starting = undefined
    if (!pendingSeek) sought = undefined
    switch (command.Command) {
      case 'Unpause': {
        anchor = { when, position }
        const wait = when - serverNow()
        if (wait > 0) {
          // Everyone starts at the same moment, from the same place: one still playing (back from a
          // stall) waits there too.
          pause()
          seekTo(position)
          starting = setTimeout(() => {
            starting = undefined
            play()
          }, wait)
        } else {
          // Already playing in step (another member just caught up): the speed keeps it there.
          if (video.paused || Math.abs(expected()! - video.currentTime) > JUMP_S) seekTo(expected()!)
          play()
        }
        break
      }
      case 'Pause':
        anchor = undefined
        pause()
        seekTo(position)
        break
      case 'Seek':
        anchor = undefined
        pause()
        // An answer to an earlier press while the viewer's next one is still on its way: that one
        // moves everyone on in a moment, so this player stays where the viewer took it.
        if (!pendingSeek) seekTo(position)
        whenReady(() => void partyReady(true, ticks(video.currentTime), false).catch(quietly('telling the party')))
        break
    }
  }

  // Until the title is there and ready, the player's own loading (its start, a resume) is no one's request.
  let arrived = false

  // The scrubber held by pointer or touch: the player pauses itself meanwhile and plays on when it's
  // let go, which is no one's pause or play. Only where it's let go counts, a seek.
  let scrubbing = false
  let scrubbedAt = -Infinity
  const scrubbed = () => scrubbing || performance.now() - scrubbedAt < OWN_MS
  const onPointerDown = (event: Event) => {
    partyIntent()
    if (event.target instanceof Element && event.target.closest('[data-slot="video-player-scrubber"]')) scrubbing = true
  }
  const onPointerUp = () => {
    partyIntent()
    if (!scrubbing) return
    scrubbing = false
    scrubbedAt = performance.now()
  }

  // Another audio track or quality: another stream, loading from where this one was. Its own play,
  // pause and seek are the switch's, not the viewer's; once it can play, it goes where the group is.
  let switching = false
  const onLoadStart = () => {
    if (arrived) switching = true
  }
  const onSwitched = () => {
    if (!switching) return
    switching = false
    clearTimeout(stall)
    const target = expected()
    if (target === undefined) return pause()
    seekTo(target)
    if (!starting) play()
  }

  // The viewer's own play, pause and seek: asked of the group, which answers everyone.
  let settling: ReturnType<typeof setTimeout> | undefined
  const onPlay = () => {
    if (mine('play') || switching) return
    // Let go of the scrubber: the seek it made holds the group, which starts everyone again.
    if (scrubbed()) {
      if (!anchor) pause()
      return
    }
    // The group plays already (this player was held back, or caught a stall): it just goes along.
    if (anchor) {
      if (meant()) seekTo(expected()!)
      return
    }
    // Otherwise it waits for the group to start, everyone at once. Played from a tap, the browser
    // lets the group's start through later.
    pause()
    if (arrived && meant()) void partyUnpause().catch(quietly('resuming the party'))
  }
  const onPause = () => {
    // The end pauses the video too; and a pause the browser made itself (a stall, a phone call)
    // stays here, where the speed or a jump catches up after.
    if (mine('pause') || switching || scrubbed() || video.ended || !arrived || !meant()) return
    void partyPause().catch(quietly('pausing the party'))
  }
  const onSeeking = () => {
    if (ownSeek() || switching || !arrived || !(meant() || scrubbing)) return
    sought = { to: video.currentTime, at: performance.now() }
    pendingSeek = true
    clearTimeout(settling)
    settling = setTimeout(() => {
      pendingSeek = false
      void partySeek(ticks(sought?.to ?? video.currentTime)).catch(quietly('telling the party'))
    }, SEEK_SETTLE_MS)
  }
  // "Watch along": the tap the browser waited for, to play where the group is.
  const onJoin = () => {
    useParty.setState({ blocked: false })
    const target = expected()
    if (target !== undefined) seekTo(target)
    play()
  }

  // A long stall holds the group up until this player has its stream again.
  let stall: ReturnType<typeof setTimeout> | undefined
  const onWaiting = () => {
    // A seek's own loading (the viewer's, or one the group asked for) is the seek's wait, not a stall.
    if (!anchor || switching || sought || performance.now() - own.seek < AFTER_SEEK_MS) return
    clearTimeout(stall)
    stall = setTimeout(() => {
      if (!anchor || video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return
      // The group waits for this player now: where it would have been meanwhile counts no more. It
      // waits too, until it has enough to play on, so that it doesn't run dry again at once.
      anchor = undefined
      pause()
      const at = video.currentTime
      void partyReady(false, ticks(at), true).catch(quietly('telling the party'))
      whenReady(() => {
        void partyReady(true, ticks(at), true).catch(quietly('telling the party'))
        // Ready "while playing": the server starts the others again from here, and this player
        // goes on by itself (no command comes back to it).
        anchor = { when: serverNow(), position: at }
        play()
      })
    }, STALL_MS)
  }
  const onPlaying = () => {
    clearTimeout(stall)
    if (useParty.getState().blocked) useParty.setState({ blocked: false })
    onSwitched()
  }

  // In step: a little faster when behind, slower when ahead; a jump when far off. Paused while the
  // group plays (by the browser, not the viewer), it plays on.
  let jumped = -Infinity
  const keepInStep = setInterval(() => {
    // The viewer's own seek is on its way to the group (a lost answer gives up after a while).
    if (sought && performance.now() - sought.at < SEEK_ANSWER_MS) return
    sought = undefined
    const target = expected()
    if (target === undefined) {
      if (video.playbackRate !== 1) video.playbackRate = 1
      return
    }
    if (video.paused) {
      if (arrived && !starting && !useParty.getState().blocked) play()
      return
    }
    if (video.seeking || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return
    const step = stepFor(target - video.currentTime, performance.now() - jumped)
    if (step.kind === 'jump') {
      jumped = performance.now()
      video.playbackRate = 1
      seekTo(target)
    } else if (video.playbackRate !== step.rate) {
      video.playbackRate = step.rate
    }
  }, CHECK_MS)

  // The title, queued (anew): from its start, and ready once it's there. The group starts when all are.
  const arrive = () => {
    const queue = useParty.getState().queue
    if (!queue) return
    anchor = undefined
    arrived = false
    clearTimeout(starting)
    starting = undefined
    pause()
    seekTo(seconds(queue.startTicks))
    whenReady(() => {
      arrived = true
      void partyReady(true, ticks(video.currentTime), false).catch(quietly('telling the party'))
    })
  }
  arrive()
  const unsubscribe = useParty.subscribe((state, before) => {
    if (state.queue && state.queue.version !== before.queue?.version && state.queue.itemId === before.queue?.itemId) arrive()
  })

  const intent = () => partyIntent()
  const gestures: [string, (event: Event) => void][] = [
    ['pointerdown', onPointerDown],
    ['pointerup', onPointerUp],
    ['pointercancel', onPointerUp],
    ['keydown', intent],
    ['touchend', intent],
  ]
  for (const [name, handler] of gestures) window.addEventListener(name, handler, true)
  const stopCommands = onPartyCommand(onCommand)
  const handlers: [string, () => void][] = [
    ['play', onPlay],
    ['pause', onPause],
    ['seeking', onSeeking],
    ['waiting', onWaiting],
    ['playing', onPlaying],
    ['loadstart', onLoadStart],
    ['canplay', onSwitched],
    [JOIN_EVENT, onJoin],
  ]
  for (const [name, handler] of handlers) video.addEventListener(name, handler)
  return () => {
    stopCommands()
    unsubscribe()
    waiting?.()
    clearInterval(keepInStep)
    clearTimeout(starting)
    clearTimeout(settling)
    clearTimeout(stall)
    for (const [name, handler] of gestures) window.removeEventListener(name, handler, true)
    for (const [name, handler] of handlers) video.removeEventListener(name, handler)
    video.playbackRate = 1
    video.preload = preload
    useParty.setState({ blocked: false })
  }
}
