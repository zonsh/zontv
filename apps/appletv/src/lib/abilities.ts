import { USUAL_ABILITIES, type AvPlayerAbilities } from '@zontv/core'
import { requireOptionalNativeModule } from 'expo'

let known: AvPlayerAbilities | undefined

/** What this Apple TV decodes (modules/playback-abilities), asked once; a build without the module takes the usual. */
export const abilities = (): AvPlayerAbilities =>
  (known ??= requireOptionalNativeModule<{ get: () => AvPlayerAbilities }>('PlaybackAbilities')?.get() ?? USUAL_ABILITIES)
