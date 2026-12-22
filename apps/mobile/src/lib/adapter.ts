import type { PlayerTrack } from '@zonsh/ui-native'
import type { TrackOption } from '@zontv/core'

/**
 * Core's shapes as zon/ui native's props: the app's one adapter. The web maps them to zon/ui
 * beside each feature instead (shapes.ts lists where).
 */

/**
 * A server stream as zon/ui native's player lists it: the stream's index as the id (usePlayback
 * maps it to the engine's own), core's name and place in the menu.
 */
export const playerTrack = (o: TrackOption): PlayerTrack => ({ id: o.id, name: o.label, label: o.label, order: o.order })
