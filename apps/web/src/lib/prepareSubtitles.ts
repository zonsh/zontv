import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { signedUrl } from '@zontv/core'
import { getApi } from './session'

const prepared = new Set<string>()

/**
 * Has the server take a title's subtitles out of its file ahead of time, so they show at once
 * when it plays. The first time any of a file's subtitles is asked for, the server reads the whole
 * file and takes all of them out in the same pass — a minute for an episode, more for a Blu-ray
 * rip — then keeps them, and carries on even if this request gives up.
 */
export function prepareSubtitles(item: BaseItemDto) {
  const source = item.MediaSources?.[0]
  // Any one will do; subtitles in files of their own beside the video need nothing, and a DVD's
  // can't be taken out (they're burnt into the picture, when chosen).
  const stream = source?.MediaStreams?.find((s) => s.Type === 'Subtitle' && !s.IsExternal && s.Codec?.toLowerCase() !== 'dvdsub')
  if (!item.Id || !source?.Id || stream?.Index == null || prepared.has(source.Id)) return
  prepared.add(source.Id)
  const api = getApi()
  const format = stream.IsTextSubtitleStream === false ? stream.Codec?.toLowerCase() : 'vtt'
  const url = signedUrl(api, `/Videos/${item.Id}/${source.Id}/Subtitles/${stream.Index}/0/Stream.${format}`)
  // The answer comes once they're ready, and is the subtitles themselves: only that it came matters.
  fetch(url)
    .then((response) => response.body?.cancel())
    .catch(() => undefined)
}
