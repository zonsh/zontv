import workerUrl from 'libpgs/dist/libpgs.worker.js?url'
import { fetchFilm } from './atHome'

/** Waits between attempts to fetch the subtitles, growing to this. */
const RETRY_MAX_MS = 20_000
/** How long picture subtitles have been on before what comes next is prepared as well. */
const PREPARE_NEXT_MS = 60_000

/**
 * The subtitle file. The first time a title's picture subtitles are asked for, the server reads
 * the whole video to pull them out — minutes for a 4K remux — and a connection can give up before
 * it's done. The server finishes regardless, so ask again until the file is there.
 */
export async function fetchSubtitles(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  for (let wait = 2_000; ; wait = Math.min(wait * 2, RETRY_MAX_MS)) {
    try {
      const response = await fetchFilm(url, { signal })
      if (response.ok) return await response.arrayBuffer()
      // Not there, or not allowed: asking again won't change that (a signed-out profile, a file gone).
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429)
        throw new Error(`Subtitles: ${response.status}`)
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.message.startsWith('Subtitles:'))) throw error
    }
    await new Promise((resolve) => setTimeout(resolve, wait))
    if (signal.aborted) throw signal.reason
  }
}

/**
 * Once the video has enough to play on. Fetched before then, a subtitle file (or an anime's fonts,
 * over 10 MB of them) competes with the video's first pieces for the connection, and the picture
 * waits; a track chosen while it plays starts at once.
 */
export function whenPlayable(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return resolve()
    const playable = () => {
      signal.removeEventListener('abort', gone)
      resolve()
    }
    const gone = () => {
      video.removeEventListener('canplay', playable)
      reject(signal.reason)
    }
    video.addEventListener('canplay', playable, { once: true })
    signal.addEventListener('abort', gone, { once: true })
  })
}

/**
 * Blu-ray subtitles (PGS) are pictures, which browsers can't show: libpgs draws them onto a
 * canvas in the player's subtitle layer, in step with the video. Loaded only once such a track is
 * chosen; until the file has come, a note says so where the subtitles will be, and if it never
 * comes, the note says that instead (`failed`), until another track is chosen. A minute after they
 * are there, `onShowing` runs: someone watching with them will want the next episode's too.
 */
export function drawPictureSubtitles(url: string, preparing: string, failed: string, onShowing?: () => void) {
  return (video: HTMLVideoElement, layer: HTMLElement) => {
    const stop = new AbortController()
    // Fitted like the video, so the pictures land where the frame is.
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none'
    // Shown with the controls only: the first time can take minutes, too long to sit on the picture.
    const note = document.createElement('p')
    note.className =
      'absolute inset-x-0 bottom-4 mx-auto w-fit max-w-[90%] rounded-item bg-background/80 px-2 py-0.5 text-center text-15 text-balance text-muted-foreground transition-opacity duration-(--duration) in-data-idle:opacity-0'
    note.textContent = preparing
    layer.append(canvas)
    const later = setTimeout(() => layer.append(note), 1500)
    let next: ReturnType<typeof setTimeout> | undefined
    const arrived = () => {
      clearTimeout(later)
      note.remove()
    }

    let renderer: { dispose: () => void } | undefined
    let stopFollowing = () => {}
    Promise.all([import('libpgs'), whenPlayable(video, stop.signal).then(() => fetchSubtitles(url, stop.signal))])
      .then(([{ PgsRenderer }, file]) => {
        arrived()
        if (stop.signal.aborted) return
        const pgs = new PgsRenderer({ video, canvas, workerUrl })
        renderer = pgs
        if (onShowing) next = setTimeout(onShowing, PREPARE_NEXT_MS)
        return pgs.loadFromBuffer(file).then(() => {
          if (!stop.signal.aborted) stopFollowing = followFrames(video, (time) => pgs.renderAtTimestamp(time))
        })
      })
      .catch(() => {
        arrived()
        // Gone from the server since the scan, a profile signed out, a worker that didn't start:
        // said where they'd be, so a track chosen isn't one that quietly never shows.
        if (stop.signal.aborted) return
        note.textContent = failed
        layer.append(note)
      })

    return () => {
      stop.abort()
      stopFollowing()
      clearTimeout(later)
      clearTimeout(next)
      renderer?.dispose()
      canvas.remove()
      note.remove()
    }
  }
}

/**
 * Calls `at` with the time of each frame the video shows. libpgs itself follows `timeupdate`,
 * which comes only every quarter second or so: each picture would come and go up to that much
 * after its line is spoken. Per frame (or per screen refresh where frames can't be followed), it
 * changes with the frame it belongs to; while paused, `timeupdate` after a seek still does.
 */
function followFrames(video: HTMLVideoElement, at: (time: number) => void): () => void {
  let handle = 0
  // Not in every browser yet (Firefox before 132), whatever the types say.
  if (typeof video.requestVideoFrameCallback === 'function') {
    const onFrame = (_now: number, frame: VideoFrameCallbackMetadata) => {
      at(frame.mediaTime)
      handle = video.requestVideoFrameCallback(onFrame)
    }
    handle = video.requestVideoFrameCallback(onFrame)
    return () => video.cancelVideoFrameCallback(handle)
  }
  const onRefresh = () => {
    if (!video.paused) at(video.currentTime)
    handle = requestAnimationFrame(onRefresh)
  }
  handle = requestAnimationFrame(onRefresh)
  return () => cancelAnimationFrame(handle)
}
