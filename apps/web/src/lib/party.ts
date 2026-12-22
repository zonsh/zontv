import type { GroupStateType, SendCommand } from '@jellyfin/sdk/lib/generated-client/models'
import { parseServerDate, REQUEST_TIMEOUT_MS, signedUrl } from '@zontv/core'
import { create } from 'zustand'
import { getApi, jellyfin } from './session'
import { quietly } from './errors'
import { forget, store, stored, tab } from './deviceStorage'

/*
 * A watch party is Jellyfin's SyncPlay: the server keeps the group, what it plays, and whether it
 * plays; every member's player follows its commands, each timed by the server's clock ("play from
 * 29:30 at 21:04:05.300"). So any Jellyfin app can watch along, not only ZonTV. The server hears
 * from each player over its socket, which belongs to the same device as the requests.
 */

/** How often the server hears this player's delay, and the clock is measured again (ms). */
const PING_MS = 10_000
const CLOCK_MS = 60_000
/**
 * A socket that closed while in a party opens again after these waits (ms), one after another: a
 * phone moving from Wi-Fi to mobile data can take a while. Offline, the waits don't count.
 */
const RECONNECT_MS = [2_000, 5_000, 10_000, 20_000]
/** This tab's party, to join again after a reload. */
const PARTY_KEY = 'zontv.party'

export interface PartyQueue {
  itemId: string
  playlistItemId: string
  /** Where the group starts it, in ticks. */
  startTicks: number
  /** Set anew with every update, so the same item queued again still counts as new. */
  version: number
}

/** Why there's no party: it ended, it plays what this profile can't see, it didn't start, or the way back to it ran out. */
export type PartyProblem = 'gone' | 'denied' | 'failed' | 'lost'

interface PartyState {
  groupId?: string
  name?: string
  members: string[]
  state?: GroupStateType
  queue?: PartyQueue
  /** Joining or starting: the socket opens, the group answers. */
  pending: boolean
  /** The group plays, but this browser waits for a tap before it plays with sound. */
  blocked?: boolean
  problem?: PartyProblem
}

export const useParty = create<PartyState>(() => ({ members: [], pending: false }))

// The server's clock, as this device's plus the offset, and the time a request takes there and back.
let offset = 0
let roundTrip = 0
/** Now, by the server's clock (ms). */
export const serverNow = () => Date.now() + offset
/** The server's times carry seven decimals, which not every browser reads (core's parseServerDate). */
export const serverTime = (iso: string) => parseServerDate(iso)

/**
 * One reading of the server's clock (NTP's sums): the time there and back less the server's own
 * part, and how far its clock is ahead of this device's, both in ms. `sent` and `received` are this
 * device's clock around the request; the times are the server's when it got it and when it answered.
 */
export function clockSample(sent: number, received: number, receptionIso: string, transmissionIso: string): { roundTrip: number; offset: number } {
  const reception = serverTime(receptionIso)
  const transmission = serverTime(transmissionIso)
  return { roundTrip: received - sent - (transmission - reception), offset: (reception - sent + (transmission - received)) / 2 }
}

async function measureClock() {
  const api = getApi()
  let best: { roundTrip: number; offset: number } | undefined
  for (let i = 0; i < 5; i++) {
    const sent = Date.now()
    // With the same deadline as every other request: a stalled server fails the start, not hangs it.
    const response = await fetch(`${api.basePath}/GetUtcTime`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    const received = Date.now()
    // A proxy's error page is no clock: that sample is skipped.
    if (!response.ok) continue
    const { RequestReceptionTime, ResponseTransmissionTime } = (await response.json().catch(() => ({}))) as Record<string, string | undefined>
    if (!RequestReceptionTime || !ResponseTransmissionTime) continue
    const sample = clockSample(sent, received, RequestReceptionTime, ResponseTransmissionTime)
    // The quickest answer was held up least on its way: its offset is the truest.
    if (!best || sample.roundTrip < best.roundTrip) best = sample
  }
  if (best) ({ offset, roundTrip } = best)
}

type CommandListener = (command: SendCommand) => void
const listeners = new Set<CommandListener>()
/** The server's play, pause and seek commands, for the player. Returns what stops listening. */
export function onPartyCommand(listener: CommandListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let socket: WebSocket | undefined
// The socket on its way: a second start or join meanwhile waits for it rather than racing it.
let opening: Promise<void> | undefined
// Getting back into the party after the socket dropped.
let rejoining = false
// Each socket's own intervals (keep-alive, ping, clock): an old socket that closes after a new one
// opened (a party left and started again quickly) stops only its own.
const timers = new Map<WebSocket, ReturnType<typeof setInterval>[]>()
function every(ws: WebSocket, run: () => void, ms: number) {
  timers.set(ws, [...(timers.get(ws) ?? []), setInterval(run, ms)])
}
// The join or start waiting for the group's answer, by its number: a deadline counts for its own only.
let entering = 0
let answerDeadline: ReturnType<typeof setTimeout> | undefined
let reconnect: ReturnType<typeof setTimeout> | undefined
let version = 0

function receive(ws: WebSocket, message: { MessageType: string; Data?: unknown }) {
  if (message.MessageType === 'ForceKeepAlive') {
    // The server drops a socket silent for longer than it says; half of it is safe.
    const seconds = Number(message.Data) || 60
    every(ws, () => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ MessageType: 'KeepAlive' })), (seconds * 1000) / 2)
    return
  }
  if (message.MessageType === 'SyncPlayCommand') {
    for (const listener of listeners) listener(message.Data as SendCommand)
    return
  }
  if (message.MessageType !== 'SyncPlayGroupUpdate') return
  const update = message.Data as { GroupId: string; Type: string; Data: unknown }
  const set = useParty.setState
  switch (update.Type) {
    case 'GroupJoined': {
      const group = update.Data as { GroupId: string; GroupName: string; Participants: string[]; State: GroupStateType }
      set({ groupId: group.GroupId, name: group.GroupName, members: group.Participants, state: group.State, pending: false, problem: undefined })
      remember(group.GroupId)
      break
    }
    case 'UserJoined':
      set((s) => ({ members: [...s.members.filter((m) => m !== update.Data), update.Data as string] }))
      break
    case 'UserLeft':
      set((s) => ({ members: s.members.filter((m) => m !== update.Data) }))
      break
    case 'StateUpdate':
      set({ state: (update.Data as { State: GroupStateType }).State })
      break
    case 'PlayQueue': {
      const queue = update.Data as { Playlist: { ItemId: string; PlaylistItemId: string }[]; PlayingItemIndex: number; StartPositionTicks: number }
      const playing = queue.Playlist[queue.PlayingItemIndex]
      if (playing)
        set({ queue: { itemId: playing.ItemId, playlistItemId: playing.PlaylistItemId, startTicks: queue.StartPositionTicks, version: ++version } })
      break
    }
    case 'GroupLeft':
    case 'NotInGroup':
      close()
      break
    case 'GroupDoesNotExist':
      close('gone')
      break
    case 'LibraryAccessDenied':
      close('denied')
      break
  }
}

function connect(): Promise<void> {
  if (socket?.readyState === WebSocket.OPEN) return Promise.resolve()
  if (socket?.readyState === WebSocket.CONNECTING && opening) return opening
  const api = getApi()
  const url = new URL(signedUrl(api, '/socket', { deviceId: jellyfin.deviceInfo.id }), location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(url)
  socket = ws
  ws.onmessage = (event) => {
    let message: { MessageType: string; Data?: unknown }
    try {
      message = JSON.parse(event.data as string)
    } catch {
      // Not a message the server sends: nothing to follow.
      return
    }
    receive(ws, message)
  }
  ws.onclose = () => {
    for (const timer of timers.get(ws) ?? []) clearInterval(timer)
    timers.delete(ws)
    if (socket !== ws) return
    socket = undefined
    // Still in a party: the socket comes back and the group is joined again, which sends its state.
    const { groupId } = useParty.getState()
    if (groupId && !rejoining) rejoin(groupId)
  }
  opening = new Promise<void>((resolve, reject) => {
    // A socket can sit connecting for minutes behind a stalled tunnel: past the deadline it's
    // closed and counts as failed, so joining says so and offers another try instead of spinning.
    const deadline = setTimeout(() => {
      reject(new Error('The party socket didn’t open in time'))
      ws.close()
    }, REQUEST_TIMEOUT_MS)
    ws.onopen = () => {
      clearTimeout(deadline)
      every(ws, () => void sync().then((api) => api.syncPlayPing({ pingRequestDto: { Ping: roundTrip } })).catch(() => undefined), PING_MS)
      every(ws, () => void measureClock().catch(() => undefined), CLOCK_MS)
      resolve()
    }
    ws.onerror = () => {
      clearTimeout(deadline)
      reject(new Error('The server refused the party socket'))
    }
  }).finally(() => {
    opening = undefined
  })
  return opening
}

/**
 * Back into the party after the socket dropped: the group is joined again, which sends its state.
 * Tried after each of RECONNECT_MS in turn; then it's lost. The group's own answer that it's gone
 * (GroupDoesNotExist) ends it sooner.
 */
function rejoin(groupId: string, attempt = 0) {
  const wait = RECONNECT_MS[attempt]
  if (wait === undefined) return close('lost')
  rejoining = true
  reconnect = setTimeout(async () => {
    if (useParty.getState().groupId !== groupId) return
    // No network at all: wait for it without using up a try.
    if (!navigator.onLine) return rejoin(groupId, attempt)
    try {
      await connect()
      await (await sync()).syncPlayJoinGroup({ joinGroupRequestDto: { GroupId: groupId } })
      // Left while the join was on its way: it may have landed after the leave, counting this
      // viewer in again with no socket for the others to wait on, so it's left once more. (Only
      // when in no party now: one joined meanwhile is left alone, as Jellyfin's join moved there.)
      if (useParty.getState().groupId !== groupId) {
        if (!useParty.getState().groupId)
          void sync()
            .then((api) => api.syncPlayLeaveGroup())
            .catch(quietly('leaving the watch party'))
        return
      }
      // The new socket closed again during the join (a flaky link, just when this runs): its close
      // saw a rejoin under way and left it to this one, so this one tries again.
      if (socket?.readyState !== WebSocket.OPEN && useParty.getState().groupId === groupId) return rejoin(groupId, attempt + 1)
      rejoining = false
    } catch {
      if (useParty.getState().groupId === groupId) rejoin(groupId, attempt + 1)
    }
  }, wait)
}

function close(problem?: PartyProblem) {
  clearTimeout(reconnect)
  rejoining = false
  const ws = socket
  socket = undefined
  ws?.close()
  forgetParty()
  useParty.setState({ groupId: undefined, name: undefined, members: [], state: undefined, queue: undefined, pending: false, blocked: false, problem })
}

// Kept for this tab only, so a reload rejoins; without storage it isn't, and nothing else changes.
const remember = (groupId: string) => store(PARTY_KEY, groupId, tab)
const forgetParty = () => forget(PARTY_KEY, tab)
/** The party this tab was in before a reload, if any. */
export const rememberedParty = (): string | undefined => stored(PARTY_KEY, tab)

/** SyncPlay's requests, loaded with the first party: most visits never start one. */
async function sync() {
  const { getSyncPlayApi } = await import('@jellyfin/sdk/lib/utils/api/sync-play-api')
  return getSyncPlayApi(getApi())
}

async function enter(request: () => Promise<unknown>) {
  const attempt = ++entering
  clearTimeout(answerDeadline)
  useParty.setState({ pending: true, problem: undefined })
  try {
    await connect()
    await measureClock()
    await request()
  } catch (error) {
    close('failed')
    throw error
  }
  // The group answers over the socket (GroupJoined). An answer that never comes (the socket closed
  // in between, or the server dropped it) is a join that failed, not a spinner for good.
  answerDeadline = setTimeout(() => {
    if (entering === attempt && useParty.getState().pending) close('failed')
  }, REQUEST_TIMEOUT_MS)
}

/** Starts a party with this title, from this position (ticks). The group's answer sets the state. */
export function startParty(name: string, itemId: string, startTicks: number) {
  return enter(async () => {
    const api = await sync()
    await api.syncPlayCreateGroup({ newGroupRequestDto: { GroupName: name } })
    await api.syncPlaySetNewQueue({ playRequestDto: { PlayingQueue: [itemId], PlayingItemPosition: 0, StartPositionTicks: Math.round(startTicks) } })
  })
}

export function join(groupId: string) {
  return enter(async () => (await sync()).syncPlayJoinGroup({ joinGroupRequestDto: { GroupId: groupId } }))
}

export async function leaveParty() {
  if (!useParty.getState().groupId) return
  await sync()
    .then((api) => api.syncPlayLeaveGroup())
    .catch(quietly('leaving the watch party'))
  close()
}

/** What the group plays next, from its start: everyone's player moves there. */
export async function partyPlay(itemId: string) {
  return (await sync()).syncPlaySetNewQueue({ playRequestDto: { PlayingQueue: [itemId], PlayingItemPosition: 0, StartPositionTicks: 0 } })
}

export const partyPause = async () => (await sync()).syncPlayPause()
export const partyUnpause = async () => (await sync()).syncPlayUnpause()
export const partySeek = async (ticks: number) => (await sync()).syncPlaySeek({ seekRequestDto: { PositionTicks: Math.round(ticks) } })

/** This player is ready to go on (loaded, seeked) or waits for its stream, where it is now. */
export async function partyReady(ready: boolean, ticks: number, playing: boolean) {
  const api = await sync()
  const playlistItemId = useParty.getState().queue?.playlistItemId
  const body = { When: new Date(serverNow()).toISOString(), PositionTicks: Math.round(ticks), IsPlaying: playing, PlaylistItemId: playlistItemId }
  return ready ? api.syncPlayReady({ readyRequestDto: body }) : api.syncPlayBuffering({ bufferRequestDto: body })
}
